// Categories are in the database (see categories.ts). Keep districts in sync with client/src/constants.ts.
export const DISTRICTS = [
  "Binəqədi",
  "Xətai",
  "Xəzər",
  "Qaradağ",
  "Nərimanov",
  "Nəsimi",
  "Nizami",
  "Pirallahı",
  "Sabunçu",
  "Səbail",
  "Suraxanı",
  "Yasamal",
  "Bakıdan kənar",
] as const;

/** Baku is UTC+4 all year (no DST). */
export const BAKU_OFFSET_MS = 4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC instant of 00:00 Baku time, `dayOffset` days from today. */
export function bakuDayStart(dayOffset = 0, now = Date.now()): Date {
  const localMidnight = Math.floor((now + BAKU_OFFSET_MS) / DAY_MS) * DAY_MS;
  return new Date(localMidnight - BAKU_OFFSET_MS + dayOffset * DAY_MS);
}
