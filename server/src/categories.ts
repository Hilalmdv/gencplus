/**
 * Activity categories live in the database so admins can add and remove them.
 * The six starting ones are inserted once, into an empty table.
 */
import { query } from "./db.js";

export type CategoryRow = {
  key: string;
  label: string;
  short: string;
  hint: string;
  color: string;
  color_dark: string;
  icon: string;
  sort: number;
};

const DEFAULTS: Omit<CategoryRow, "sort">[] = [
  { key: "board", label: "Stolüstü oyunlar", short: "Stolüstü", hint: "Domino, Mafia, nərd", color: "#c0562f", color_dark: "#e58a5f", icon: "dices" },
  { key: "sport", label: "İdman", short: "İdman", hint: "Futbol, voleybol, qaçış", color: "#2f7d4f", color_dark: "#6cc58f", icon: "dumbbell" },
  { key: "gaming", label: "Rəqəmsal oyunlar", short: "Oyunlar", hint: "PC, PlayStation", color: "#2f5fa7", color_dark: "#79a3e8", icon: "gamepad" },
  { key: "intellect", label: "İntellektual", short: "İntellekt", hint: "Brain Ring, şahmat, viktorina", color: "#a07000", color_dark: "#e0b04a", icon: "brain" },
  { key: "travel", label: "Səyahət və kəşf", short: "Səyahət", hint: "Gəzinti, tur, yürüş", color: "#17767a", color_dark: "#5cc3c4", icon: "mountain" },
  { key: "other", label: "Yeni təcrübələr", short: "Yeni", hint: "Master-klas, mədəniyyət", color: "#9c3d68", color_dark: "#e07aa6", icon: "palette" },
];

export async function ensureCategories() {
  const [{ n }] = await query("SELECT count(*)::int AS n FROM categories");
  if (n > 0) return;
  for (const [i, c] of DEFAULTS.entries()) {
    await query(
      "INSERT INTO categories (key, label, short, hint, color, color_dark, icon, sort) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
      [c.key, c.label, c.short, c.hint, c.color, c.color_dark, c.icon, i],
    );
  }
}

export function listCategories() {
  return query<CategoryRow>("SELECT * FROM categories ORDER BY sort, created_at");
}

export async function categoryExists(key: string) {
  return (await query("SELECT 1 FROM categories WHERE key = $1", [key])).length > 0;
}

export const toCategory = (c: CategoryRow) => ({
  key: c.key,
  label: c.label,
  short: c.short,
  hint: c.hint,
  color: c.color,
  colorDark: c.color_dark,
  icon: c.icon,
});

const LATIN: Record<string, string> = { ə: "e", ı: "i", ö: "o", ü: "u", ş: "s", ç: "c", ğ: "g", i̇: "i" };

/** "Musiqi və konsert" → "musiqi-ve-konsert": a key that is safe in URLs and CSS class names. */
export async function makeKey(label: string) {
  const base =
    label
      .toLocaleLowerCase("az")
      .replace(/[əıöüşçğ]|i̇/g, (ch) => LATIN[ch] ?? ch)
      .normalize("NFKD")
      .replace(/\p{M}+/gu, "") // é → e, not "e-"
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 30)
      .replace(/-+$/, "") || "kateqoriya";
  const safe = /^[a-z]/.test(base) ? base : `k-${base}`;
  let key = safe;
  for (let i = 2; await categoryExists(key); i++) key = `${safe}-${i}`;
  return key;
}
