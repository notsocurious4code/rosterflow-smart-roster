# RosterFlow

RosterFlow is a workforce roster for a multi-brand operations desk. Generate roster builds a draft for one month. The published roster stays in place until Publish roster is confirmed. Dashboard, Monthly Roster, and Conflicts show the draft while it is under review, and can switch back to the published roster.

The demo clock is 1 December 2026. The sample month is December 2026.

## Install and run

Use Node.js `^22.12.0`, `^24`, or `>=26`. Vitest 5, which `npm test` runs, requires one of those versions. Node.js 20 can start Vite and still fail the test script.

```bash
npm install
```

Copy `.env.example` to `.env.local` and fill in the Supabase project URL and publishable (anon) key. Never put the database password or the service-role/secret key in `.env.local` or in frontend code.

```bash
npm run dev
```

Then open the local URL Vite prints. Sign in with a user created in the Supabase dashboard. If the database is empty, the app writes the sample catalog and a published December 2026 roster once.

```bash
npm test
npm run build
```

`npm test` runs the unit tests once (`vitest run`). `npm run build` typechecks the project (`tsc -b`) and writes the production bundle to `dist/` (`vite build`).

## Supabase project setup

1. Create a project at [supabase.com](https://supabase.com).
2. Open **Settings → API**. Copy **Project URL** into `VITE_SUPABASE_URL` and the **publishable / anon** key into `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Save `.env.local` in the project root (that filename is gitignored). Restart `npm run dev` after changing env vars.
4. Apply the schema (next section), then create the first user.

## Apply database migrations

The schema lives in `supabase/migrations/001_init.sql`. It creates the catalog, calendar, coverage, and roster tables and turns on row-level security.

In the Supabase dashboard, open **SQL Editor**, paste the contents of `001_init.sql`, and run it. Running it again is safe: it uses `if not exists` and recreates the authenticated-only policies.

If you use the Supabase CLI and the project is linked:

```bash
npx supabase db push
```

## Seed sample data

`supabase/seed.sql` upserts the existing sample: 30 employees, 10 brands, 13 processes, 5 pods with leads, allocations, working-day and coverage rules, weekly offs, Maya Chen’s leave, Luis Ortega’s comp-off, and Christmas Day 2026. Every statement uses `on conflict ... do update`, so it is safe to run more than once. It does not invent a different dataset.

Paste `supabase/seed.sql` into the SQL Editor after the migration, or skip that file: the first signed-in visit seeds the same catalog when `employees` is empty, then generates the published December roster. A later visit does not overwrite people you have edited.

To regenerate `supabase/seed.sql` from `src/data/mock.ts` after a sample-data change:

```bash
npx tsx scripts/write-seed.ts
```

## Create the first authorized user

The app has a sign-in form and no sign-up form.

1. Open **Authentication → Users → Add user**.
2. Enter an email and password. Confirm the user if the project requires email confirmation, or turn off **Confirm email** under **Authentication → Providers → Email** for a local assessment.
3. Under **Authentication → Providers → Email**, turn off **Allow new users to sign up** so only users you add can obtain a session and write data.
4. Sign in from RosterFlow with that email and password.

## Deployment

RosterFlow is not deployed by this repository. The production build is a static site. The host must inject the same two variables at build time, because Vite reads `VITE_` variables when it builds the bundle.

1. Apply `supabase/migrations/001_init.sql` and create the first user, as above, if that project is not already set up.
2. In the hosting provider’s build environment, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the same values as `.env.example`. Do not set the database password or the service-role key.
3. Build:

```bash
npm run build
```

4. Publish the generated `dist/` directory. `dist/index.html` and `dist/assets/` are the site. Do not publish `src/` or `node_modules/`.
5. Send unknown paths to `index.html`. The screens are chosen inside the app and do not have their own URLs. A refresh of a path such as `/employees` 404s on a static host unless that path serves `index.html`. This repo does not include a host config file.
   - Netlify: add a rewrite from `/*` to `/index.html` with status 200.
   - Cloudflare Pages, or a similar host: set the single-page application fallback to `/index.html`.
   - Any other static host: serve `index.html` for paths that are not real files.
6. If email confirmation is on, add the deployed site URL under **Authentication → URL Configuration** so confirmation links return to that site. Public sign-up stays off. Sign in with the user created in the Supabase dashboard.
7. Verify the deployed site: the sign-in page loads, an unknown path still loads the app, a successful sign-in shows the dashboard, and a change made there is still present after reload. A second browser signed in to the same project should match after reload.

`npm run preview` serves `dist/` locally after a build. It is not a deployment.

## Authentication

`src/lib/supabase.ts` builds a browser client from the publishable key. The session is stored by `@supabase/supabase-js`. Operational fetches run only after `getSession()` returns a user. Sign-out clears the session. An unauthenticated visitor sees the sign-in page and cannot load or edit employees, assignments, or rosters.

Every signed-in user shares one operations workspace. There is no per-user catalog. That is the simplest setup that still blocks anonymous writes. Do not create accounts for people who should not edit the roster.

## Database security and RLS

`001_init.sql` enables and forces row-level security on every table exposed through the API. It revokes table grants from `anon` and `public`. Each table has select/insert/update/delete policies for the `authenticated` role only. There are no anonymous write policies.

The frontend never receives the database password or the service-role key. If `.env.local` contains a service-role or `sb_secret_` key, the app refuses to start.

## Verify shared data across browsers

1. Sign in as the authorized user in one browser, change an employee or generate a draft, and wait for the success message.
2. Sign in as the same (or another authorized) user in a second browser or a private window.
3. Reload. The directory and the draft/published roster should match. Browser `localStorage` is not the source of truth.

If a save fails, the app shows the database error and does not write the catalog or roster to browser storage instead.

## Scheduling algorithm

`generateRoster` in `src/engine/schedule.ts` builds the selected month. It does not use randomness. The same input always produces the same roster.

For each calendar day the engine:

1. Skips a process when its calendar is closed. A closed public holiday, a day outside `openDays`, or a Saturday that is not open contributes no seats. An open Saturday uses `saturdayHeadcount`. Any other open day uses `requiredHeadcount`.
2. Orders the open processes by how few seats they have filled so far, then by process id.
3. Keeps employees who can take their preferred shift under the hard rules below.
4. Assigns the least-loaded eligible employees, breaking ties by employee id, up to the seats required that day.
5. Gives every other employee one non-working cell: leave, comp-off, unavailable, weekly off, holiday, or an open day with no seat.

An employee receives at most one cell per day. The preferred shift is a preference. The generator does not move someone onto a different shift to fill a seat. Workload is also a preference: it only orders people who already passed the hard rules.

Rest is the gap between the end of one shift and the start of the next calendar day's shift. The clocks are the shift windows stored with the roster. With the built-in windows, Morning is 08:00–16:00, Afternoon is 13:00–21:00, and Night is 22:00–07:00. A night followed by a morning is 1 hour of rest. A night followed by another night is 15 hours. An afternoon followed by a morning is 11 hours.

Revalidation checks the cells on the roster being edited and removes working shifts that break a hard rule. It does not refill the seat. Manual edits and the unavailability scenario both use revalidation. Generate roster builds a new draft from the current rules and leaves the published roster unchanged.

## Hard constraints

A working shift is rejected when any of these is true:

- The employee is on approved leave, has a comp-off, is marked unavailable, has a weekly off, or is not active.
- The process is closed that day, including a public holiday when the process closes for holidays, and a Saturday that is not open.
- The employee is not allocated to that process.
- The employee already has a working shift that day.
- The shift would leave less than the published minimum rest. The default is 11 hours.
- The shift would exceed the published consecutive-day limit. The default is 5 working days.

The previous month's roster is included when it is the month just replaced, so rest and consecutive days can cross the boundary. Leave and comp-off stay unavailable. A public holiday is a process calendar rule, so a process that stays open on holidays can still be staffed.

## Coverage and conflicts

A coverage gap is an open process seat with fewer working shifts than required. The conflict summary states the brand, process, date, and filled count. The detail names the rule the engine can actually see: approved leave, comp-off, unavailable, weekly off, inactive status, minimum rest, the consecutive-day limit, an employee already assigned elsewhere, or an employee already covering that process. If nobody is allocated, it says so. If the engine cannot determine a cause, it says that no blocking rule was recorded.

The Conflicts page shows the minimum rest, consecutive-day limit, and shift windows stored on the roster being viewed. A draft and the published roster can keep different rules. Saving settings does not change either roster until the next Generate.

## Manual editing

Click a cell on the roster being viewed, whether that is the draft or the published month. Choose Morning, Afternoon, Night, or Off. An employee allocated to more than one process can also choose the process. Save runs the same hard-rule check as revalidation.

An illegal edit is not written. The message names the employee, the date, and the rule. For example: "Maya Chen is on approved leave on 8 Dec 2026, so this shift was not saved."

A saved edit names the employee and date and says whether coverage on that day became short, improved, or stayed the same. Dashboard coverage and the conflicts list update from the saved roster.

## Employee availability

Open Employees and select a person. Weekly off is a weekday they are never scheduled. Planned leave and comp-off are individual dates. A date cannot be both. Save availability writes those three fields to the signed-in Supabase database and leaves the rest of the employee record as it is.

If a draft exists, that draft is revalidated with `revalidateRoster`. Working shifts that break the new availability are removed, and coverage gaps are recalculated. Revalidation does not fill a seat that has become available. The published roster is not changed. If no draft exists, the availability is kept for the next Generate. Publishing still requires Publish roster.

## Process working days and coverage

Open Brands & Processes and click Edit calendar on a process. Open days, public-holiday closure, weekday headcount, Saturday headcount, and working hours are saved on that process in the Supabase database. The rest of the process record is left as it is unless you edit the process details separately. There is no screen for adding or removing public-holiday dates. Christmas Day 2026 is the holiday loaded with the sample.

If a draft exists, that draft is revalidated. A closed day drops working shifts on that process. A higher headcount raises required seats and opens coverage gaps for seats the current people cannot fill. Revalidation does not fill newly required seats. Generate roster builds a new draft from the current calendars. The published roster is not changed until Publish roster is confirmed.

## Master data

Employees, brands, processes, pods, pod leads, and process allocations are edited on Employees and Brands & Processes. Required fields are validated before a save. Deleting a record that still has roster cells, allocations, or child records is refused, and those references are left in place.

A catalog save revalidates the current draft and removes working shifts that are no longer legal. It does not fill empty seats and does not change the published roster. Generate roster builds a new draft from the updated directory.

## Roster views

Monthly Roster starts as the company-wide grid. Brand, pod, process, and employee filters can be used alone or together. Reset filters returns to the company-wide view. Choosing one employee also lists that person’s actual daily assignment for each day of the month on screen.

## Persistence

The shared source of truth is Supabase PostgreSQL. After sign-in, RosterFlow loads employees, brands, processes, pods, pod leads, allocations, holidays, workspace settings, the draft, and the published roster from those tables. Add, edit, delete, generate, publish, and discard write back to the same database.

The screen keeps that load in a catalog object in memory. `src/lib/catalog.ts` checks a master-data change against that object. `src/lib/database.ts` turns the accepted catalog into rows and writes them. The scheduling engine reads those arrays. It does not open a database connection. Availability (weekly off, leave, comp-off) and process calendars (open days, holiday closure, headcounts, hours) are columns and child rows in that same save. They are not stored as the working copy in the browser.

Browser `localStorage` keys from earlier builds (`rosterflow.catalog.v1` and related keys) are optional leftovers used by unit tests. The running app does not treat them as the catalog or as a fallback when the database is down. The local roster parser used by those tests rejects a saved roster whose `dataVersion` is not 2. The running app loads roster rows from Supabase instead.

Generate roster still creates a draft only. Draft edits do not change the published roster row. Publish replaces the published row after confirmation. Discard deletes the draft row and leaves the published assignments in place.

## Unavailability scenario

**Mark Jordan Hale unavailable 15–17 Dec** applies only to a December draft. If no December draft exists, the action creates one through Generate and then removes Jordan's Sable Retention shifts on those three days. The published roster stays unchanged until that draft is published. The summary says the change is on the draft. Generate roster starts a fresh draft and clears the scenario. A draft for another month blocks the action until it is discarded.

## Dataset

The sample has 30 employees, 5 pods with named leads, 10 brands, and 13 processes. Eight brands have one dedicated employee who is allocated to every process of that brand. Northline is the multi-process example: Maya Chen covers CS Monday–Thursday and NDR on Saturdays. Northline CS is closed on Friday so Maya’s Saturday NDR shift stays inside the five consecutive working-day cap. Brightline Retail has two dedicated people (Chloe Martin on CS only, Noah Kim on CS and Always-on). Meridian Health has three (Amira Hassan and Theo Wright on Retention, Sofia Rossi on Retention and Operations). Seventeen shared staff are split into Always-on-only, Operations-only, and a three-person overlap group. Always-on and Meridian Operations each have 11 allocations, including Noah and Sofia.

Most processes are Monday to Friday and closed on public holidays. Saturday demand is zero unless Saturday is an open day. Northline NDR is Saturday only. The Always-on desk is open every day of the week, needs two people on weekdays and two on Saturday, and is closed on public holidays. Sunday Always-on uses weekday headcount. Christmas Day 2026 is a public holiday, so it is not a working shift and not a coverage gap. Meridian Operations needs two people on weekdays. Brightline CS stays at one weekday seat so Noah’s Always-on overlap cannot leave CS short.

December is generated with four intentional gaps: Northline Insurance CS on 8, 9, and 10 December while Maya Chen is on leave, and Harbor & Co CS on 16 December while Luis Ortega has a comp-off. Theo Wright is on parental leave for the month and is not scheduled.

## Approach

**Does generation use the selected month?** Yes. Generate roster builds a draft for the month on screen. January does not replay December leave or the Christmas holiday. Publishing that draft is a separate confirmation.

**Are 365-day processes scheduled on Sundays and public holidays?** A process is scheduled on a day only when that day is in `openDays` and the holiday rule allows it. The Always-on desk includes Sunday. Every sample process closes on public holidays, so Christmas is not staffed.

**Are Sunday-off and public-holiday-off rules respected?** A Sunday outside `openDays` has no demand. A process with `closedOnHolidays` has no demand on a public holiday. An employee's Sunday weekly off still blocks that person when a process is open.

**Are approved leave and comp-off unavailable?** Yes. Those days are not working shifts, and a manual edit back onto the seat is rejected.

**Can one person cover two brands on the same day?** No. One working shift per employee per day. A second same-day shift is dropped on revalidation.

**Are overlapping shifts prevented?** Yes. The same employee and date cannot hold two working shifts.

**Are employees limited to their allocation?** Yes. A shift onto a process outside the employee's allocation is rejected and removed on revalidation.

**Does minimum coverage work above one seat?** Yes. A process that needs two people is short when only one seat is filled. Saturday uses `saturdayHeadcount` only when Saturday is open.

**What is a hard rule, and what is a preference?** Leave, comp-off, unavailability, weekly off, inactive status, the process calendar, allocation, one shift a day, minimum rest, and the consecutive-day cap are hard rules. Shift preference and workload only choose among people who already pass those rules.

**Does a manual edit revalidate the roster?** Yes. The edit is saved only when the resulting cells still satisfy the hard rules. Coverage and conflicts are recalculated from that roster.

**Does the unavailability scenario keep the roster and report the gap?** Yes. It updates the draft only. Jordan Hale's other days stay assigned, and the three Sable Retention seats are reported as gaps. The published roster is not changed.

**Does Generate reset the scenario?** Yes. Generate starts a new draft from the employee records and clears the unavailability summary. Discard draft leaves the published roster, including any scenario already published, as it was.

## Section 8

### 1. Data modelling and relationships

The tables are in `supabase/migrations/001_init.sql`.

- A pod (`pods`) has one lead (`pod_leads.pod_id`). The lead is a name, not an employee row.
- A brand belongs to one pod (`brands.pod_id`) and has an account lead.
- A process belongs to one brand (`processes.brand_id`). Its code is CS, ACC, NDR, Retention, or Operations. `shared` marks a desk that shared staff may cover. Weekday seats are `required_headcount`. Saturday seats are `saturday_headcount`. Open weekdays are rows in `process_open_days`. `closed_on_holidays` closes that process on dates in `public_holidays`.
- An employee belongs to one pod (`employees.pod_id`). `dedicated` means the person belongs to one brand (`brand_id` is required). A shared employee has no brand. `process_id` is the home process. Status is active, on-leave, or training. Shift preference is Morning, Afternoon, or Night.
- `process_allocations` is the many-to-many the scheduler uses. A person can be allocated to more than one process. A dedicated person’s extra processes must belong to their brand. A shared person is allocated only to shared processes.
- Skills, weekly offs, leave dates, and comp-off dates are child rows of the employee. They are not separate brands or pods.

### 2. Roster generation and constraint validation

`generateRoster` in `src/engine/schedule.ts` builds the month on screen. It does not use randomness. The longer steps are under **Scheduling algorithm** and **Hard constraints** above.

For each open process-day it keeps people who pass the hard rules on their preferred shift, then assigns the least-loaded of those people, up to that day’s headcount. Everyone else gets one non-working cell. One person gets one cell per day.

Validation uses the same hard rules. Generate applies them while building a draft. Revalidation removes a saved working shift that no longer passes and does not fill the seat. A manual edit is refused when the resulting cells would break a rule. The message names the person, the date, and the rule.

### 3. Single-resource and multi-employee brands

Eight of the ten sample brands have one dedicated employee and one weekday seat. That person is allocated to every process of the brand. Northline is the multi-process case: Maya Chen covers CS Monday–Thursday and NDR on Saturday. Northline CS is closed on Friday so that Saturday shift stays inside the five-day cap.

Brightline has two dedicated people. Chloe Martin is CS only. Noah Kim is on CS and Always-on. Brightline CS stays at one weekday seat. Always-on needs two people on weekdays and two on Saturday.

Meridian has three dedicated people. Amira Hassan and Theo Wright are Retention only. Sofia Rossi is on Retention and Operations. Retention stays at one weekday seat. Meridian Operations needs two on weekdays.

Seventeen shared employees are not on a brand. Seven are Always-on only, seven are Operations only, and three are on both. Always-on and Meridian Operations each have 11 allocations, including Noah and Sofia. A seat is filled only from people allocated to that process. Headcount above one is filled by taking that many eligible people. If fewer pass the hard rules, the missing seats are coverage gaps.

### 4. When a dedicated employee is unavailable

Approved leave, a comp-off, a weekly off, an unavailable date, or a status other than active blocks a working shift. The generator does not assign that person. If a roster already has the shift, revalidation removes it and leaves the seat empty.

A single-resource brand has no second person allocated to that process, so the seat stays short. December shows this for Maya Chen’s leave on Northline CS (8–10 December) and Luis Ortega’s comp-off on Harbor & Co CS (16 December). Theo Wright’s on-leave status keeps him off Meridian Retention for the month. Amira Hassan is still allocated, so Retention is not left short by Theo alone.

A manual edit back onto a blocked day is rejected. **Mark Jordan Hale unavailable 15–17 Dec** removes only those draft shifts on Sable Retention and records the gaps. The published roster stays until that draft is published. Another person is used only when they are already allocated to that process and pass the hard rules. The engine does not borrow someone from another brand to cover the absence.

### 5. Conflicts and insufficient staffing

A coverage gap is an open process-day with fewer working shifts than the calendar requires. The Conflicts page lists the brand, process, date, filled count, and the rule the engine can see: leave, comp-off, unavailable, weekly off, inactive status, rest, the consecutive-day cap, already assigned elsewhere, already on that process, or nobody allocated. If it cannot name a rule, it says so.

Marking a conflict acknowledged or resolved stores that status. It does not fill the seat. Publishing a draft that still has gaps is allowed. The confirm step states how many gaps and open seats will be published. Generate roster is the action that fills seats from the current directory. Revalidation does not.

### 6. Automated versus human-controlled decisions

The engine decides who can legally take a seat, which eligible person is least loaded, and which gaps to record. It also removes a shift that has become illegal after an availability, calendar, or allocation change.

A person decides the directory, allocations, weekly offs, leave, comp-offs, process calendars, and headcount. A person runs Generate, edits a cell, publishes, discards, and marks the Jordan Hale scenario. The engine will not change someone’s preferred shift to fill a seat, and it will not refill a seat that revalidation has cleared. Those remain human choices, made by generating again or by a legal manual edit.

### 7. If the team and brand count doubled

No schema change is required. Brands, employees, processes, and allocations are rows, and the generator has no cap at 30 people or 10 brands.

The work stays in the browser. Generation walks each day, each open process, and each employee. The roster grid and the directory load in full. A catalog save rewrites the child tables for open days, skills, allocations, weekly offs, leave, and comp-offs, then upserts the parent rows. Doubling to about 60 employees and 20 brands would still be the same design: a longer generate, a wider month grid, and larger saves. The first practical limits are the full-grid render and those full child-table writes, not a missing table. Two people saving the catalog at the same time can still overwrite each other’s child rows, and that risk grows as edits become more frequent.

### 8. What one more week would improve

These are gaps in the current build, not features already present:

- Role-based admin and viewer access. Today every signed-in user can change the whole workspace.
- A screen to add and remove public-holiday dates. Processes can already close on the dates that exist.
- One database transaction for a catalog save, so a dropped connection cannot leave child rows half-written.
- Live updates between browsers. Today a second browser matches after reload.
- Filling a seat when revalidation removes a shift or when headcount rises, instead of leaving the gap until the next Generate.

## Known limitations

- Rest and consecutive days look at the immediately previous month only.
- The generator will not switch an employee off their preferred shift to fill a seat, even when another shift would be legal.
- Skills and pods are recorded for the directory. They are not scheduling constraints.
- The editor cannot create leave or a comp-off. Those come from the employee record. Off clears a working shift.
- Conflicts are coverage gaps. There is no separate list for skills or overlapping shifts, because overlaps are prevented before a roster is saved.
- A draft with coverage gaps can still be published. The warning names the open gaps and open seats, and publishing is not blocked.
- Notification toggles are stored with the workspace settings. They do not send alerts.
- Settings apply to the next Generate. Until then, the published roster keeps the rest rule, consecutive-day limit, and shift windows it was built with.
- The dashboard strip is the first seven days of the roster month on screen.
- There is no screen to add or remove public-holiday dates. Processes can close on the dates already stored. Christmas Day 2026 is the sample holiday.
- A second signed-in browser does not update live. It matches the shared database after reload.
- The local roster parser used by unit tests rejects a browser-saved roster whose data version is not 2. The running app reads roster rows from Supabase.
- Process working hours are stored and shown. They do not change rest or which shift the generator assigns.
- Raising process headcount opens coverage gaps on the current draft. Generate roster builds a new draft to fill the extra seats.
- Adding an employee or raising demand does not place that person onto an existing draft. Generate roster fills the new seats.
- Catalog and roster writes are sequential table upserts, not one database transaction. A network drop mid-save can leave a partial write; retry the save after the error banner.
- Every authenticated user can read and write the whole workspace. Role-based admin versus viewer is not implemented.
- Revalidation does not fill a seat. A removed shift or a higher headcount stays short until Generate roster or a legal manual edit.
- The first empty-database seed generates the published December roster in the app. `supabase/seed.sql` loads master data and settings only; generate or rely on that first visit for roster cells.
