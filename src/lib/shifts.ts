import type { Settings, ShiftCode } from '../types.ts'

export const SHIFT_CLASS: Record<ShiftCode, string> = {
  M: 'bg-sky-100 text-sky-950',
  A: 'bg-amber-100 text-amber-950',
  N: 'bg-indigo-100 text-indigo-950',
  O: 'bg-slate-50 text-slate-400',
  L: 'bg-rose-50 text-rose-800',
}

export function isWorkingShift(shift: ShiftCode): shift is 'M' | 'A' | 'N' {
  return shift === 'M' || shift === 'A' || shift === 'N'
}

export function shiftLabel(code: ShiftCode, settings: Settings): string {
  if (code === 'O') return 'Off'
  if (code === 'L') return 'Leave'
  return settings.shifts[code].label
}

export function shiftHours(code: ShiftCode, settings: Settings): string | null {
  if (code === 'O' || code === 'L') return null
  const window = settings.shifts[code]
  return `${window.start}–${window.end}`
}
