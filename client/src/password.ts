/** 0–4: length and variety of characters. */
export function strength(pw: string) {
  let s = 0
  if (pw.length >= 8) s++
  if (pw.length >= 12) s++
  if (/[a-zəğıöşüç]/.test(pw) && /[A-ZƏĞIİÖŞÜÇ]/.test(pw)) s++
  if (/\d/.test(pw) && /[^\p{L}\d]/u.test(pw)) s++
  else if (/\d/.test(pw) || /[^\p{L}\d]/u.test(pw)) s += 0.5
  return Math.min(4, Math.floor(s))
}

/** Label for each strength level. */
export const LEVELS = ['Çox zəif', 'Zəif', 'Orta', 'Yaxşı', 'Güclü']
