-- Idempotent sample seed. Safe to run more than once: inserts use ON CONFLICT DO UPDATE.

-- Generated from src/data/mock.ts via catalogToRows. Do not invent a different dataset.

begin;

insert into public.pods (id, name)
values
  ('aster', 'Pod Aster'),
  ('banyan', 'Pod Banyan'),
  ('cedar', 'Pod Cedar'),
  ('delta', 'Pod Delta'),
  ('ember', 'Pod Ember')
on conflict (id) do update set name = excluded.name;

insert into public.pod_leads (pod_id, name)
values
  ('aster', 'Rebecca Stone'),
  ('banyan', 'Fatima Rahman'),
  ('cedar', 'Helen Zhou'),
  ('delta', 'Anita Desai'),
  ('ember', 'Meera Shah')
on conflict (pod_id) do update set name = excluded.name;

insert into public.brands (id, name, industry, account_lead, pod_id, status)
values
  ('northline', 'Northline Insurance', 'Insurance', 'Rebecca Stone', 'aster', 'active'),
  ('harbor', 'Harbor & Co', 'Retail', 'Daniel Cho', 'aster', 'active'),
  ('lumen', 'Lumen Health', 'Healthcare', 'Fatima Rahman', 'banyan', 'active'),
  ('vivid', 'Vivid Telecom', 'Telecom', 'Chris Lang', 'banyan', 'active'),
  ('atlas', 'Atlas Logistics', 'Logistics', 'Helen Zhou', 'cedar', 'active'),
  ('pinnacle', 'Pinnacle Bank', 'Banking', 'Martin Blake', 'cedar', 'active'),
  ('kepler', 'Kepler Travel', 'Travel', 'Anita Desai', 'delta', 'active'),
  ('sable', 'Sable Energy', 'Energy', 'Victor Alam', 'delta', 'active'),
  ('brightline', 'Brightline Retail', 'Retail', 'Meera Shah', 'ember', 'active'),
  ('meridian', 'Meridian Health', 'Healthcare', 'Paul Iyer', 'ember', 'active')
on conflict (id) do update set name = excluded.name, industry = excluded.industry, account_lead = excluded.account_lead, pod_id = excluded.pod_id, status = excluded.status;

insert into public.processes (id, brand_id, name, code, channel, shared, required_headcount, saturday_headcount, hours, closed_on_holidays)
values
  ('northline-cs', 'northline', 'CS', 'CS', 'Voice', false, 1, 0, '09:00–18:00', true),
  ('northline-ndr', 'northline', 'NDR', 'NDR', 'Back office', false, 1, 1, '09:00–18:00', true),
  ('harbor-cs', 'harbor', 'CS', 'CS', 'Voice', false, 1, 0, '09:00–18:00', true),
  ('lumen-acc', 'lumen', 'ACC', 'ACC', 'Email', false, 1, 0, '09:00–18:00', true),
  ('vivid-acc', 'vivid', 'ACC', 'ACC', 'Email', false, 1, 0, '09:00–18:00', true),
  ('atlas-ndr', 'atlas', 'NDR', 'NDR', 'Back office', false, 1, 0, '09:00–18:00', true),
  ('pinnacle-ndr', 'pinnacle', 'NDR', 'NDR', 'Back office', false, 1, 0, '09:00–18:00', true),
  ('kepler-ret', 'kepler', 'Retention', 'Retention', 'Voice', false, 1, 0, '09:00–18:00', true),
  ('sable-ret', 'sable', 'Retention', 'Retention', 'Voice', false, 1, 0, '09:00–18:00', true),
  ('brightline-cs', 'brightline', 'CS', 'CS', 'Voice', false, 1, 0, '09:00–18:00', true),
  ('meridian-ret', 'meridian', 'Retention', 'Retention', 'Voice', false, 1, 0, '09:00–18:00', true),
  ('meridian-ops', 'meridian', 'Operations', 'Operations', 'Back office', true, 2, 0, '09:00–18:00', true),
  ('brightline-always', 'brightline', 'Always-on', 'Operations', 'Back office', true, 2, 2, '09:00–18:00', true)
on conflict (id) do update set brand_id = excluded.brand_id, name = excluded.name, code = excluded.code, channel = excluded.channel, shared = excluded.shared, required_headcount = excluded.required_headcount, saturday_headcount = excluded.saturday_headcount, hours = excluded.hours, closed_on_holidays = excluded.closed_on_holidays;

delete from public.process_open_days;

insert into public.process_open_days (process_id, weekday)
values
  ('northline-cs', 1),
  ('northline-cs', 2),
  ('northline-cs', 3),
  ('northline-cs', 4),
  ('northline-ndr', 6),
  ('harbor-cs', 1),
  ('harbor-cs', 2),
  ('harbor-cs', 3),
  ('harbor-cs', 4),
  ('harbor-cs', 5),
  ('lumen-acc', 1),
  ('lumen-acc', 2),
  ('lumen-acc', 3),
  ('lumen-acc', 4),
  ('lumen-acc', 5),
  ('vivid-acc', 1),
  ('vivid-acc', 2),
  ('vivid-acc', 3),
  ('vivid-acc', 4),
  ('vivid-acc', 5),
  ('atlas-ndr', 1),
  ('atlas-ndr', 2),
  ('atlas-ndr', 3),
  ('atlas-ndr', 4),
  ('atlas-ndr', 5),
  ('pinnacle-ndr', 1),
  ('pinnacle-ndr', 2),
  ('pinnacle-ndr', 3),
  ('pinnacle-ndr', 4),
  ('pinnacle-ndr', 5),
  ('kepler-ret', 1),
  ('kepler-ret', 2),
  ('kepler-ret', 3),
  ('kepler-ret', 4),
  ('kepler-ret', 5),
  ('sable-ret', 1),
  ('sable-ret', 2),
  ('sable-ret', 3),
  ('sable-ret', 4),
  ('sable-ret', 5),
  ('brightline-cs', 1),
  ('brightline-cs', 2),
  ('brightline-cs', 3),
  ('brightline-cs', 4),
  ('brightline-cs', 5),
  ('meridian-ret', 1),
  ('meridian-ret', 2),
  ('meridian-ret', 3),
  ('meridian-ret', 4),
  ('meridian-ret', 5),
  ('meridian-ops', 1),
  ('meridian-ops', 2),
  ('meridian-ops', 3),
  ('meridian-ops', 4),
  ('meridian-ops', 5),
  ('brightline-always', 0),
  ('brightline-always', 1),
  ('brightline-always', 2),
  ('brightline-always', 3),
  ('brightline-always', 4),
  ('brightline-always', 5),
  ('brightline-always', 6)
on conflict (process_id, weekday) do nothing;

insert into public.employees (id, name, role, email, brand_id, process_id, pod_id, dedicated, status, shift_preference, hired_on, note)
values
  ('E-1001', 'Maya Chen', 'Senior Agent', 'maya.chen@datastraw.example', 'northline', 'northline-cs', 'aster', true, 'active', 'M', '2022-04-11', 'Covers Northline CS Monday–Thursday and NDR Saturdays. Friday is closed so Saturday NDR stays inside the five-day consecutive cap. Approved leave 8–10 December 2026.'),
  ('E-1002', 'Luis Ortega', 'Agent', 'luis.ortega@datastraw.example', 'harbor', 'harbor-cs', 'aster', true, 'active', 'A', '2024-01-15', 'Comp-off on 16 December 2026.'),
  ('E-1003', 'Priya Nair', 'Agent', 'priya.nair@datastraw.example', 'lumen', 'lumen-acc', 'banyan', true, 'active', 'M', '2023-08-01', null),
  ('E-1004', 'Owen Blake', 'Agent', 'owen.blake@datastraw.example', 'vivid', 'vivid-acc', 'banyan', true, 'active', 'A', '2024-06-03', null),
  ('E-1005', 'Hannah Ivers', 'Agent', 'hannah.ivers@datastraw.example', 'atlas', 'atlas-ndr', 'cedar', true, 'active', 'M', '2025-02-17', null),
  ('E-1006', 'Samuel Adeyemi', 'Agent', 'samuel.adeyemi@datastraw.example', 'pinnacle', 'pinnacle-ndr', 'cedar', true, 'active', 'A', '2023-11-20', null),
  ('E-1007', 'Elena Vasquez', 'Senior Agent', 'elena.vasquez@datastraw.example', 'kepler', 'kepler-ret', 'delta', true, 'active', 'M', '2021-09-06', null),
  ('E-1008', 'Jordan Hale', 'Agent', 'jordan.hale@datastraw.example', 'sable', 'sable-ret', 'delta', true, 'active', 'M', '2024-03-12', 'Sole dedicated cover for Sable Retention.'),
  ('E-1009', 'Chloe Martin', 'Agent', 'chloe.martin@datastraw.example', 'brightline', 'brightline-cs', 'ember', true, 'active', 'M', '2025-07-21', null),
  ('E-1010', 'Noah Kim', 'Agent', 'noah.kim@datastraw.example', 'brightline', 'brightline-cs', 'ember', true, 'active', 'A', '2022-12-05', 'Allocated to Brightline CS and Always-on. Weekly off on Wednesday and Sunday. One working shift per day.'),
  ('E-1011', 'Amira Hassan', 'Agent', 'amira.hassan@datastraw.example', 'meridian', 'meridian-ret', 'ember', true, 'active', 'M', '2023-05-29', null),
  ('E-1012', 'Theo Wright', 'Processor', 'theo.wright@datastraw.example', 'meridian', 'meridian-ret', 'ember', true, 'on-leave', 'M', '2024-10-14', 'Parental leave through December 2026.'),
  ('E-1013', 'Sofia Rossi', 'Agent', 'sofia.rossi@datastraw.example', 'meridian', 'meridian-ret', 'ember', true, 'active', 'A', '2025-01-08', 'Allocated to Meridian Retention and Operations. One working shift per day.'),
  ('E-1014', 'Ben Carter', 'Trainee', 'ben.carter@datastraw.example', null, 'meridian-ops', 'aster', false, 'training', 'M', '2023-01-15', 'Floor certification in progress. Not available to schedule.'),
  ('E-1015', 'Grace Okonkwo', 'Agent', 'grace.okonkwo@datastraw.example', null, 'brightline-always', 'banyan', false, 'active', 'A', '2024-02-15', 'Saturday weekly off, so the always-on desk still has Sunday cover.'),
  ('E-1016', 'Leo Park', 'Agent', 'leo.park@datastraw.example', null, 'brightline-always', 'cedar', false, 'active', 'N', '2025-03-15', 'Saturday weekly off, so the always-on desk still has Sunday cover.'),
  ('E-1017', 'Nina Petrov', 'Agent', 'nina.petrov@datastraw.example', null, 'brightline-always', 'delta', false, 'active', 'M', '2023-04-15', null),
  ('E-1018', 'Caleb Brooks', 'Agent', 'caleb.brooks@datastraw.example', null, 'brightline-always', 'ember', false, 'active', 'A', '2024-05-15', null),
  ('E-1019', 'Aisha Rahman', 'Agent', 'aisha.rahman@datastraw.example', null, 'brightline-always', 'aster', false, 'active', 'N', '2025-06-15', null),
  ('E-1020', 'Diego Morales', 'Agent', 'diego.morales@datastraw.example', null, 'brightline-always', 'banyan', false, 'active', 'M', '2023-07-15', null),
  ('E-1021', 'Freya Nielsen', 'Agent', 'freya.nielsen@datastraw.example', null, 'brightline-always', 'cedar', false, 'active', 'A', '2024-08-15', null),
  ('E-1022', 'Hiro Tanaka', 'Agent', 'hiro.tanaka@datastraw.example', null, 'meridian-ops', 'delta', false, 'active', 'N', '2025-01-15', null),
  ('E-1023', 'Isla Fraser', 'Agent', 'isla.fraser@datastraw.example', null, 'meridian-ops', 'ember', false, 'active', 'M', '2023-02-15', null),
  ('E-1024', 'Jamal Wright', 'Agent', 'jamal.wright@datastraw.example', null, 'meridian-ops', 'aster', false, 'active', 'A', '2024-03-15', null),
  ('E-1025', 'Keiko Sato', 'Agent', 'keiko.sato@datastraw.example', null, 'meridian-ops', 'banyan', false, 'active', 'N', '2025-04-15', null),
  ('E-1026', 'Lena Berg', 'Agent', 'lena.berg@datastraw.example', null, 'meridian-ops', 'cedar', false, 'active', 'M', '2023-05-15', null),
  ('E-1027', 'Mateo Silva', 'Agent', 'mateo.silva@datastraw.example', null, 'meridian-ops', 'delta', false, 'active', 'A', '2024-06-15', null),
  ('E-1028', 'Nora Quinn', 'Agent', 'nora.quinn@datastraw.example', null, 'brightline-always', 'ember', false, 'active', 'N', '2025-07-15', null),
  ('E-1029', 'Omar Farouk', 'Agent', 'omar.farouk@datastraw.example', null, 'brightline-always', 'aster', false, 'active', 'M', '2023-08-15', null),
  ('E-1030', 'Ruth Adler', 'Agent', 'ruth.adler@datastraw.example', null, 'brightline-always', 'banyan', false, 'active', 'A', '2024-01-15', null)
on conflict (id) do update set name = excluded.name, role = excluded.role, email = excluded.email, brand_id = excluded.brand_id, process_id = excluded.process_id, pod_id = excluded.pod_id, dedicated = excluded.dedicated, status = excluded.status, shift_preference = excluded.shift_preference, hired_on = excluded.hired_on, note = excluded.note;

delete from public.employee_skills;

insert into public.employee_skills (employee_id, skill)
values
  ('E-1001', 'CS'),
  ('E-1001', 'Escalations'),
  ('E-1001', 'NDR'),
  ('E-1002', 'CS'),
  ('E-1002', 'Orders'),
  ('E-1003', 'ACC'),
  ('E-1003', 'Reconciliations'),
  ('E-1004', 'ACC'),
  ('E-1004', 'Billing'),
  ('E-1005', 'NDR'),
  ('E-1005', 'Tracking'),
  ('E-1006', 'NDR'),
  ('E-1006', 'Disputes'),
  ('E-1007', 'Retention'),
  ('E-1007', 'Spanish'),
  ('E-1008', 'Retention'),
  ('E-1008', 'Saves'),
  ('E-1009', 'CS'),
  ('E-1009', 'Refunds'),
  ('E-1010', 'CS'),
  ('E-1010', 'Chat'),
  ('E-1010', 'Operations'),
  ('E-1011', 'Retention'),
  ('E-1011', 'Arabic'),
  ('E-1012', 'Retention'),
  ('E-1012', 'HIPAA'),
  ('E-1013', 'Retention'),
  ('E-1013', 'Saves'),
  ('E-1013', 'Operations'),
  ('E-1014', 'Operations'),
  ('E-1015', 'Operations'),
  ('E-1016', 'Operations'),
  ('E-1017', 'Operations'),
  ('E-1018', 'Operations'),
  ('E-1019', 'Operations'),
  ('E-1020', 'Operations'),
  ('E-1021', 'Operations'),
  ('E-1022', 'Operations'),
  ('E-1023', 'Operations'),
  ('E-1024', 'Operations'),
  ('E-1025', 'Operations'),
  ('E-1026', 'Operations'),
  ('E-1027', 'Operations'),
  ('E-1028', 'Operations'),
  ('E-1029', 'Operations'),
  ('E-1030', 'Operations')
on conflict (employee_id, skill) do nothing;

delete from public.process_allocations;

insert into public.process_allocations (employee_id, process_id)
values
  ('E-1001', 'northline-cs'),
  ('E-1001', 'northline-ndr'),
  ('E-1002', 'harbor-cs'),
  ('E-1003', 'lumen-acc'),
  ('E-1004', 'vivid-acc'),
  ('E-1005', 'atlas-ndr'),
  ('E-1006', 'pinnacle-ndr'),
  ('E-1007', 'kepler-ret'),
  ('E-1008', 'sable-ret'),
  ('E-1009', 'brightline-cs'),
  ('E-1010', 'brightline-cs'),
  ('E-1010', 'brightline-always'),
  ('E-1011', 'meridian-ret'),
  ('E-1012', 'meridian-ret'),
  ('E-1013', 'meridian-ret'),
  ('E-1013', 'meridian-ops'),
  ('E-1014', 'meridian-ops'),
  ('E-1015', 'brightline-always'),
  ('E-1016', 'brightline-always'),
  ('E-1017', 'brightline-always'),
  ('E-1018', 'brightline-always'),
  ('E-1019', 'brightline-always'),
  ('E-1020', 'brightline-always'),
  ('E-1021', 'brightline-always'),
  ('E-1022', 'meridian-ops'),
  ('E-1023', 'meridian-ops'),
  ('E-1024', 'meridian-ops'),
  ('E-1025', 'meridian-ops'),
  ('E-1026', 'meridian-ops'),
  ('E-1027', 'meridian-ops'),
  ('E-1028', 'meridian-ops'),
  ('E-1028', 'brightline-always'),
  ('E-1029', 'meridian-ops'),
  ('E-1029', 'brightline-always'),
  ('E-1030', 'meridian-ops'),
  ('E-1030', 'brightline-always')
on conflict (employee_id, process_id) do nothing;

delete from public.employee_weekly_offs;

insert into public.employee_weekly_offs (employee_id, weekday)
values
  ('E-1001', 0),
  ('E-1002', 0),
  ('E-1003', 0),
  ('E-1004', 0),
  ('E-1005', 0),
  ('E-1006', 0),
  ('E-1007', 0),
  ('E-1008', 0),
  ('E-1009', 0),
  ('E-1010', 0),
  ('E-1010', 3),
  ('E-1011', 0),
  ('E-1012', 0),
  ('E-1013', 0),
  ('E-1014', 0),
  ('E-1015', 6),
  ('E-1016', 6),
  ('E-1017', 0),
  ('E-1018', 0),
  ('E-1019', 0),
  ('E-1020', 0),
  ('E-1021', 0),
  ('E-1022', 0),
  ('E-1023', 0),
  ('E-1024', 0),
  ('E-1025', 0),
  ('E-1026', 0),
  ('E-1027', 0),
  ('E-1028', 0),
  ('E-1029', 0),
  ('E-1030', 0)
on conflict (employee_id, weekday) do nothing;

delete from public.employee_leave_dates;

insert into public.employee_leave_dates (employee_id, leave_date)
values
  ('E-1001', '2026-12-08'),
  ('E-1001', '2026-12-09'),
  ('E-1001', '2026-12-10')
on conflict (employee_id, leave_date) do nothing;

delete from public.employee_comp_off_dates;

insert into public.employee_comp_off_dates (employee_id, comp_off_date)
values
  ('E-1002', '2026-12-16')
on conflict (employee_id, comp_off_date) do nothing;

insert into public.public_holidays (holiday_date, name)
values
  ('2026-12-25', 'Christmas Day')
on conflict (holiday_date) do update set name = excluded.name;

insert into public.workspace_settings (id, organisation, site, timezone, min_rest_hours, max_consecutive_days, shifts, notify_conflicts, notify_coverage)
values
  ('default', 'DataStraw Operations', 'Bengaluru', 'Asia/Kolkata', 11, 5, '{"M":{"label":"Morning","start":"08:00","end":"16:00"},"A":{"label":"Afternoon","start":"13:00","end":"21:00"},"N":{"label":"Night","start":"22:00","end":"07:00"}}', true, true)
on conflict (id) do update set organisation = excluded.organisation, site = excluded.site, timezone = excluded.timezone, min_rest_hours = excluded.min_rest_hours, max_consecutive_days = excluded.max_consecutive_days, shifts = excluded.shifts, notify_conflicts = excluded.notify_conflicts, notify_coverage = excluded.notify_coverage;

commit;
