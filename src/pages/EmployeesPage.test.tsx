/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { employeeInputFrom, seedCatalog, upsertEmployee } from '../lib/catalog.ts'
import type { EmployeeInput, SaveResult } from '../lib/catalog.ts'
import { createMemoryStore } from '../lib/dataStore.ts'
import { loadWorkspace, saveCatalog } from '../lib/database.ts'
import { EmployeeForm } from './EmployeesPage.tsx'

afterEach(() => {
  cleanup()
})

function idsOf(input: EmployeeInput): string[] {
  return [...new Set(input.allocationIds)].sort()
}

describe('employee form process allocations', () => {
  it('shows every process of Maya Chen’s brand, with CS kept as the home process and NDR already selected', () => {
    const catalog = seedCatalog()
    const maya = catalog.employees.find(employee => employee.id === 'E-1001')
    expect(maya).toBeTruthy()
    if (!maya) return
    render(<EmployeeForm catalog={catalog} employee={maya} onSave={async () => ({ saved: true, message: 'Saved' })} onCancel={() => undefined} />)

    expect(screen.getByRole('group', { name: 'Process allocations' })).toBeTruthy()
    const cs = screen.getByRole('checkbox', { name: /Northline Insurance CS/ })
    const ndr = screen.getByRole('checkbox', { name: /Northline Insurance NDR/ })
    expect((cs as HTMLInputElement).checked).toBe(true)
    expect((cs as HTMLInputElement).disabled).toBe(true)
    expect(cs.closest('label')?.textContent).toContain('Home process')
    expect((ndr as HTMLInputElement).checked).toBe(true)
    expect((ndr as HTMLInputElement).disabled).toBe(false)
  })

  it('keeps Maya’s extra allocation when an unrelated detail is saved and persisted', async () => {
    const catalog = seedCatalog()
    const maya = catalog.employees.find(employee => employee.id === 'E-1001')
    expect(maya).toBeTruthy()
    if (!maya) return
    const user = userEvent.setup()
    let saved: EmployeeInput | null = null
    render(
      <EmployeeForm
        catalog={catalog}
        employee={maya}
        onSave={async input => {
          saved = input
          return { saved: true, message: 'Saved Maya Chen.' }
        }}
        onCancel={() => undefined}
      />,
    )

    const role = screen.getByRole('textbox', { name: 'Role' })
    await user.clear(role)
    await user.type(role, 'Team Lead')
    await user.click(screen.getByRole('button', { name: 'Save employee' }))

    expect(saved).toBeTruthy()
    if (!saved) return
    expect(saved.role).toBe('Team Lead')
    expect(saved.processId).toBe('northline-cs')
    expect(idsOf(saved)).toEqual(['northline-cs', 'northline-ndr'])

    const updated = upsertEmployee(catalog, saved)
    expect(updated.ok).toBe(true)
    if (!updated.ok) return
    const store = createMemoryStore()
    await saveCatalog(store, updated.catalog)
    const loaded = await loadWorkspace(store)
    expect(loaded.catalog.employees.find(employee => employee.id === 'E-1001')?.role).toBe('Team Lead')
    expect(loaded.catalog.allocations.filter(item => item.employeeId === 'E-1001').map(item => item.processId).sort()).toEqual([
      'northline-cs',
      'northline-ndr',
    ])
  })

  it('adds and removes a dedicated extra allocation from the process checkboxes', async () => {
    const catalog = seedCatalog()
    const chloe = catalog.employees.find(employee => employee.id === 'E-1009')
    const noah = catalog.employees.find(employee => employee.id === 'E-1010')
    expect(chloe && noah).toBeTruthy()
    if (!chloe || !noah) return
    const user = userEvent.setup()

    let chloeInput: EmployeeInput | null = null
    const chloeView = render(
      <EmployeeForm
        catalog={catalog}
        employee={chloe}
        onSave={async input => {
          chloeInput = input
          return { saved: true, message: 'Saved Chloe Martin.' }
        }}
        onCancel={() => undefined}
      />,
    )
    const alwaysOn = screen.getByRole('checkbox', { name: /Brightline Retail Always-on/ })
    expect((alwaysOn as HTMLInputElement).checked).toBe(false)
    await user.click(alwaysOn)
    await user.click(screen.getByRole('button', { name: 'Save employee' }))
    expect(chloeInput).toBeTruthy()
    if (!chloeInput) return
    expect(idsOf(chloeInput)).toEqual(['brightline-always', 'brightline-cs'])
    chloeView.unmount()

    const noahCatalog = upsertEmployee(catalog, employeeInputFrom(catalog, noah))
    expect(noahCatalog.ok).toBe(true)
    if (!noahCatalog.ok) return
    let noahInput: EmployeeInput | null = null
    render(
      <EmployeeForm
        catalog={noahCatalog.catalog}
        employee={noah}
        onSave={async input => {
          noahInput = input
          return { saved: true, message: 'Saved Noah Kim.' } satisfies SaveResult
        }}
        onCancel={() => undefined}
      />,
    )
    await user.click(screen.getByRole('checkbox', { name: /Brightline Retail Always-on/ }))
    await user.click(screen.getByRole('button', { name: 'Save employee' }))
    expect(noahInput).toBeTruthy()
    if (!noahInput) return
    expect(noahInput.processId).toBe('brightline-cs')
    expect(idsOf(noahInput)).toEqual(['brightline-cs'])

    const removed = upsertEmployee(noahCatalog.catalog, noahInput)
    expect(removed.ok).toBe(true)
    if (!removed.ok) return
    const store = createMemoryStore()
    await saveCatalog(store, removed.catalog)
    const loaded = await loadWorkspace(store)
    expect(loaded.catalog.allocations.filter(item => item.employeeId === 'E-1010').map(item => item.processId)).toEqual(['brightline-cs'])
    expect(loaded.catalog.allocations.filter(item => item.employeeId === 'E-1001').map(item => item.processId).sort()).toEqual([
      'northline-cs',
      'northline-ndr',
    ])
  })
})
