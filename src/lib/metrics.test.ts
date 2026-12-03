import { describe, expect, it } from 'vitest'
import { requiredSeatsForDate } from './metrics.ts'
import type { Process } from '../types.ts'

function processRow(partial: Partial<Process>): Process {
  return {
    id: 'process-a',
    brandId: 'brand-a',
    name: 'CS',
    code: 'CS',
    channel: 'Voice',
    shared: false,
    requiredHeadcount: 1,
    saturdayHeadcount: 0,
    hours: '09:00–18:00',
    openDays: [1, 2, 3, 4, 5],
    closedOnHolidays: true,
    ...partial,
  }
}

describe('requiredSeatsForDate', () => {
  const saturday = new Date(2026, 11, 5)
  const wednesday = new Date(2026, 11, 2)

  it('ignores Saturday headcount when Saturday is closed', () => {
    const seats = requiredSeatsForDate(saturday, [processRow({ saturdayHeadcount: 4 })], [])
    expect(seats).toBe(0)
  })

  it('uses Saturday headcount when Saturday is open, and weekday headcount on other days', () => {
    const row = processRow({ openDays: [1, 2, 3, 4, 5, 6], requiredHeadcount: 1, saturdayHeadcount: 2 })
    expect(requiredSeatsForDate(saturday, [row], [])).toBe(2)
    expect(requiredSeatsForDate(wednesday, [row], [])).toBe(1)
  })
})
