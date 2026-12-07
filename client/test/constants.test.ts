import { beforeEach, describe, expect, it, vi } from 'vitest'
import { countdown, dateParts, dayHeading, dayKey, formatCost, formatMonthYear, formatWhen, spotsLeftText } from '../src/constants'

// "Now" is Monday 7 December 2026, 12:00 in Baku (08:00 UTC). The tests run in New York time.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T08:00:00Z'))
})

describe('dates are shown in Baku time', () => {
  it('runs in another time zone, so leaks would show', () => {
    expect(new Date().getTimezoneOffset()).not.toBe(-240)
  })

  it('formatWhen: today, tomorrow, later', () => {
    expect(formatWhen('2026-12-07T15:30:00Z')).toBe('Bu gün, 19:30')
    // 20:30 UTC on the 7th is already 00:30 on the 8th in Baku.
    expect(formatWhen('2026-12-07T20:30:00Z')).toBe('Sabah, 00:30')
    expect(formatWhen('2026-12-07T19:59:00Z')).toBe('Bu gün, 23:59')
    expect(formatWhen('2026-12-12T12:00:00Z')).toBe('Ş. 12 dek, 16:00')
    expect(formatWhen('2026-12-09T05:05:00Z')).toBe('Ç. 9 dek, 09:05')
    expect(formatWhen('2027-01-03T08:00:00Z')).toBe('B. 3 yan, 12:00')
  })

  it('formatWhen: yesterday is not "today" or "tomorrow"', () => {
    expect(formatWhen('2026-12-06T10:00:00Z')).toBe('B. 6 dek, 14:00')
  })

  it('dateParts', () => {
    expect(dateParts('2026-12-12T12:00:00Z')).toEqual({ day: '12', month: 'dek', time: '16:00', rel: null, long: '12 dekabr, şənbə' })
    expect(dateParts('2026-12-07T15:30:00Z')).toEqual({
      day: '07',
      month: 'dek',
      time: '19:30',
      rel: 'Bu gün',
      long: 'Bu gün, 7 dekabr, bazar ertəsi',
    })
    expect(dateParts('2026-12-08T04:00:00Z').long).toBe('Sabah, 8 dekabr, çərşənbə axşamı')
  })

  it('dayKey groups by the Baku calendar day', () => {
    expect(dayKey('2026-12-07T19:59:00Z')).toBe(dayKey('2026-12-07T00:00:00Z'))
    expect(dayKey('2026-12-07T20:00:00Z')).not.toBe(dayKey('2026-12-07T19:59:00Z'))
    expect(dayKey('2026-12-07T20:00:00Z')).toBe(dayKey('2026-12-08T10:00:00Z'))
  })

  it('dayHeading', () => {
    expect(dayHeading('2026-12-07T10:00:00Z')).toEqual({ title: 'Bu gün', sub: '7 dekabr' })
    expect(dayHeading('2026-12-08T10:00:00Z')).toEqual({ title: 'Sabah', sub: '8 dekabr' })
    expect(dayHeading('2026-12-09T10:00:00Z')).toEqual({ title: 'Çərşənbə', sub: '9 dekabr' })
    expect(dayHeading('2026-12-11T10:00:00Z')).toEqual({ title: 'Cümə', sub: '11 dekabr' })
    expect(dayHeading('2026-12-14T10:00:00Z')).toEqual({ title: 'Bazar ertəsi', sub: '14 dekabr' })
  })

  it('formatMonthYear uses the Baku year, also on New Year’s night', () => {
    expect(formatMonthYear('2026-05-01T12:00:00Z')).toBe('may 2026')
    // 21:00 UTC on 31 December is 01:00 on 1 January 2027 in Baku.
    expect(formatMonthYear('2026-12-31T21:00:00Z')).toBe('yanvar 2027')
    expect(formatMonthYear('2026-12-31T19:00:00Z')).toBe('dekabr 2026')
  })
})

describe('countdown', () => {
  const now = Date.parse('2026-12-07T08:00:00Z')
  const after = (ms: number) => new Date(now + ms).toISOString()

  it.each([
    [-1, null],
    [0, null],
    [30_000, 'Bir azdan'],
    [60_000, '1 dəq sonra'],
    [59 * 60_000, '59 dəq sonra'],
    [60 * 60_000, '1 saat sonra'],
    [135 * 60_000, '2 saat 15 dəq sonra'],
    [23 * 3600_000 + 59 * 60_000, '23 saat 59 dəq sonra'],
    [24 * 3600_000, '1 gün sonra'],
    [3 * 24 * 3600_000 + 3600_000, '3 gün sonra'],
  ])('%i ms → %s', (ms, text) => expect(countdown(after(ms), now)).toBe(text))

  it('defaults to now', () => expect(countdown('2026-12-07T08:10:00Z')).toBe('10 dəq sonra'))
})

describe('money and places', () => {
  it('formatCost', () => {
    expect(formatCost(0)).toBe('Pulsuz')
    expect(formatCost(15)).toBe('15 AZN')
  })

  it.each([
    [3, 0, '3 yer qalıb'],
    [3, 2, 'Son 1 yer'],
    [3, 3, 'Yerlər doludur'],
    [3, 5, 'Yerlər doludur'],
    [10, 1, '9 yer qalıb'],
  ])('spotsLeftText(%i, %i) → %s', (spots, joined, text) => expect(spotsLeftText(spots, joined)).toBe(text))
})
