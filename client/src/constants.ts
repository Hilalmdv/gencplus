// Keep in sync with server/src/constants.ts
// Categories come from the server: see categories.tsx.

export const DISTRICTS = [
  'Binəqədi',
  'Xətai',
  'Xəzər',
  'Qaradağ',
  'Nərimanov',
  'Nəsimi',
  'Nizami',
  'Pirallahı',
  'Sabunçu',
  'Səbail',
  'Suraxanı',
  'Yasamal',
  'Bakıdan kənar',
] as const

// Azerbaijani names are spelled out here: browsers' built-in "az" locale data is
// incomplete (Chrome renders short months as "M12").
const TZ = 'Asia/Baku'
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr']
const MONTHS_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek']
const WEEKDAYS = ['bazar', 'bazar ertəsi', 'çərşənbə axşamı', 'çərşənbə', 'cümə axşamı', 'cümə', 'şənbə']
const WEEKDAYS_SHORT = ['B.', 'B.e.', 'Ç.a.', 'Ç.', 'C.a.', 'C.', 'Ş.']

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Calendar fields of a moment in Baku time. */
function baku(d: Date) {
  const p: Record<string, string> = {}
  for (const { type, value } of partsFmt.formatToParts(d)) p[type] = value
  return {
    key: `${p.year}-${p.month}-${p.day}`,
    year: Number(p.year),
    day: Number(p.day),
    month: Number(p.month) - 1,
    weekday: WD.indexOf(p.weekday),
    time: `${p.hour}:${p.minute}`,
  }
}

function relativeDay(d: Date) {
  const k = baku(d).key
  if (k === baku(new Date()).key) return 'Bu gün'
  if (k === baku(new Date(Date.now() + 86_400_000)).key) return 'Sabah'
  return null
}

/** "Bu gün, 19:30" / "Sabah, 07:30" / "Ş. 12 dek, 16:00" (Baku time). */
export function formatWhen(iso: string) {
  const d = new Date(iso)
  const b = baku(d)
  return `${relativeDay(d) ?? `${WEEKDAYS_SHORT[b.weekday]} ${b.day} ${MONTHS_SHORT[b.month]}`}, ${b.time}`
}

/** Pieces for the calendar tile and the detail sidebar. */
export function dateParts(iso: string) {
  const d = new Date(iso)
  const b = baku(d)
  const rel = relativeDay(d)
  const long = `${b.day} ${MONTHS[b.month]}, ${WEEKDAYS[b.weekday]}`
  return {
    day: String(b.day).padStart(2, '0'),
    month: MONTHS_SHORT[b.month],
    time: b.time,
    rel,
    long: rel ? `${rel}, ${long}` : long[0].toUpperCase() + long.slice(1),
  }
}

/** Baku calendar day of a moment, for grouping. */
export const dayKey = (iso: string) => baku(new Date(iso)).key

/** Group heading: { title: "Bu gün" | "Cümə", sub: "6 dekabr" }. */
export function dayHeading(iso: string) {
  const d = new Date(iso)
  const b = baku(d)
  const wd = WEEKDAYS[b.weekday]
  return { title: relativeDay(d) ?? wd[0].toUpperCase() + wd.slice(1), sub: `${b.day} ${MONTHS[b.month]}` }
}

/** "2 saat 15 dəq sonra" / "3 gün sonra" / null once started. */
export function countdown(iso: string, now = Date.now()) {
  const ms = new Date(iso).getTime() - now
  if (ms <= 0) return null
  const min = Math.floor(ms / 60_000)
  if (min < 1) return 'Bir azdan'
  if (min < 60) return `${min} dəq sonra`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} saat${min % 60 ? ` ${min % 60} dəq` : ''} sonra`
  const days = Math.round(h / 24)
  return `${days} gün sonra`
}

export function formatMonthYear(iso: string) {
  const d = new Date(iso)
  const b = baku(d)
  return `${MONTHS[b.month]} ${b.year}`
}

export function formatCost(azn: number) {
  return azn === 0 ? 'Pulsuz' : `${azn} AZN`
}

export function spotsLeftText(spots: number, joined: number) {
  const left = spots - joined
  if (left <= 0) return 'Yerlər doludur'
  return left === 1 ? 'Son 1 yer' : `${left} yer qalıb`
}
