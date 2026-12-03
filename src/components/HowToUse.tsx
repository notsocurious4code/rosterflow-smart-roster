export function HowToUse() {
  return (
    <details className="rounded-xl border border-line bg-white px-5 py-3 shadow-sm">
      <summary className="cursor-pointer text-sm font-medium text-ink">How to use RosterFlow</summary>
      <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-muted">
        <li>Open Monthly Roster. The published month shows the grid. Any other month says it has not been generated.</li>
        <li>Generate roster builds a draft from allocations, weekly offs, leave, comp-offs, and each process calendar. The published roster stays in place.</li>
        <li>Review the draft’s coverage and conflicts. Click a cell to edit the draft. Publish roster replaces the published roster after you confirm. Discard draft leaves the published roster as it is.</li>
        <li>Conflicts lists each coverage gap with the date, brand, and the reason recorded for that seat. A draft with gaps can still be published.</li>
        <li>Mark Jordan Hale unavailable 15–17 Dec updates a December draft and leaves the published roster unchanged. Generate roster starts a fresh draft and clears that scenario.</li>
        <li>On Employees, save weekly off, planned leave, or comp-off. A draft is revalidated and illegal shifts are removed. The published roster stays unchanged, and empty seats are not filled automatically.</li>
        <li>On Brands & Processes, edit a process calendar. Saving revalidates the draft. Generate roster fills seats for new demand. The published roster stays unchanged.</li>
        <li>Employees and Brands & Processes also add, edit, and remove people, pods, pod leads, brands, processes, and allocations. A record that is still used on a roster or by another record is left in place until those references are cleared.</li>
        <li>Monthly Roster can show the company-wide grid, or filter by brand, pod, process, and employee. Combine filters when you need a narrower cut. Reset filters restores the company-wide view. The employee filter lists that person’s daily assignments for the month on screen.</li>
        <li>Sign in with a user created in the Supabase dashboard. Catalog and roster saves go to the shared database, so another signed-in browser sees the same data after a reload.</li>
      </ol>
    </details>
  )
}
