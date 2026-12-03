import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../data/mock.ts'
import { acceptStoredRoster, ROSTER_DATA_VERSION } from './storage.ts'

const current = {
  month: '2026-12',
  dataVersion: ROSTER_DATA_VERSION,
  generated: true,
  unavailableApplied: false,
  assignments: [],
  conflicts: [],
  rules: {
    minRestHours: defaultSettings.minRestHours,
    maxConsecutiveDays: defaultSettings.maxConsecutiveDays,
    shifts: defaultSettings.shifts,
  },
}

describe('acceptStoredRoster', () => {
  it('keeps a roster saved from the current sample', () => {
    expect(acceptStoredRoster(current)?.month).toBe('2026-12')
  })

  it('rejects a roster saved from an older sample or without its rules', () => {
    expect(acceptStoredRoster({ ...current, dataVersion: ROSTER_DATA_VERSION - 1 })).toBeNull()
    expect(acceptStoredRoster({ ...current, dataVersion: undefined })).toBeNull()
    expect(acceptStoredRoster({ ...current, rules: undefined })).toBeNull()
  })
})
