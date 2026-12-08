import { Router } from "express";
import { z } from "zod";
import { likePattern, query } from "../db.js";
import { HttpError, optionalAuth, requireAuth } from "../auth.js";
import { bakuDayStart, DISTRICTS } from "../constants.js";
import { categoryExists } from "../categories.js";
import { letters, REPORT_REASONS, sendLater, teamAddress } from "../mail.js";

export const activitiesRouter = Router();

/** Shared SELECT: activity + organizer name + joined count + whether the viewer joined ($1 = viewer id or 0). */
const BASE_SELECT = `
  SELECT a.*, u.name AS owner_name, u.role AS owner_role, u.blocked_at AS owner_blocked_at,
    (SELECT count(*)::int FROM participations p WHERE p.activity_id = a.id) AS joined,
    EXISTS (SELECT 1 FROM participations p WHERE p.activity_id = a.id AND p.user_id = $1) AS is_joined
  FROM activities a
  JOIN users u ON u.id = a.owner_id
`;

function toActivity(row: any, viewerId?: number) {
  const joined = Number(row.joined);
  return {
    id: row.id,
    category: row.category,
    title: row.title,
    description: row.description,
    startsAt: row.starts_at,
    city: row.city,
    district: row.district,
    place: row.place,
    groupSize: row.group_size,
    spots: row.spots,
    joined,
    // "3/4" style counter: people present / total people wanted
    filled: row.group_size + joined,
    total: row.group_size + row.spots,
    isFull: joined >= row.spots,
    costAzn: row.cost_azn,
    status: row.status,
    // official: posted by the Gənc+ team (an admin account)
    owner: { id: row.owner_id, name: row.owner_name, official: row.owner_role === "admin" },
    isOwner: viewerId === row.owner_id,
    isJoined: Boolean(row.is_joined),
    hidden: Boolean(row.hidden_at),
    // Only the organizer is told why their activity was hidden.
    hiddenReason: viewerId === row.owner_id ? row.hidden_reason : "",
    createdAt: row.created_at,
  };
}

/** The full page of one activity. The organizer's phone is for signed-in members only; guests learn there is one. */
function toDetail(row: any, viewerId: number | undefined, participants: unknown[]) {
  return {
    ...toActivity(row, viewerId),
    phone: viewerId ? row.phone : "",
    hasPhone: Boolean(row.phone),
    participants,
  };
}

/**
 * Azerbaijani numbers in any common spelling ("050 123 45 67", "+994501234567", "(050) 123-45-67")
 * become "+994 50 123 45 67". Anything else is refused, so a post never shows a number nobody can call.
 */
export function normalizePhone(input: string) {
  const digits = input.replace(/\D/g, "");
  const national = digits.startsWith("994") && digits.length === 12 ? digits.slice(3) : digits.startsWith("0") && digits.length === 10 ? digits.slice(1) : digits.length === 9 ? digits : "";
  if (!/^[1-9]\d{8}$/.test(national)) return null;
  return `+994 ${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5, 7)} ${national.slice(7)}`;
}

const phoneSchema = z
  .string()
  .trim()
  .max(30)
  .default("")
  .transform((v, ctx) => {
    if (!v) return "";
    const phone = normalizePhone(v);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "Telefon nömrəsi düzgün deyil. Nümunə: 050 123 45 67" });
      return z.NEVER;
    }
    return phone;
  });

const listSchema = z.object({
  category: z.string().trim().max(40).optional(),
  when: z.enum(["today", "tomorrow", "week", "all"]).default("all"),
  district: z.string().optional(),
  free: z.enum(["1", "0"]).optional(),
  q: z.string().trim().max(60).optional(),
});

activitiesRouter.get("/activities", optionalAuth, async (req, res) => {
  const f = listSchema.parse(req.query);
  const params: unknown[] = [req.userId ?? 0];
  const where = ["a.status = 'open'", "a.starts_at >= now() - interval '1 hour'", "a.hidden_at IS NULL", "u.blocked_at IS NULL"];
  const add = (cond: string, value: unknown) => {
    params.push(value);
    where.push(cond.replaceAll("?", `$${params.length}`));
  };

  if (f.category) add("a.category = ?", f.category);
  if (f.district) add("a.district = ?", f.district);
  if (f.free === "1") where.push("a.cost_azn = 0");
  if (f.q) add("(a.title ILIKE ? OR a.description ILIKE ?)", likePattern(f.q));
  if (f.when === "today") {
    add("a.starts_at < ?", bakuDayStart(1));
  } else if (f.when === "tomorrow") {
    add("a.starts_at >= ?", bakuDayStart(1));
    add("a.starts_at < ?", bakuDayStart(2));
  } else if (f.when === "week") {
    add("a.starts_at < ?", bakuDayStart(7));
  }

  const rows = await query(
    `${BASE_SELECT} WHERE ${where.join(" AND ")} ORDER BY a.starts_at ASC LIMIT 100`,
    params,
  );
  res.json(rows.map((r) => toActivity(r, req.userId)));
});

async function isAdmin(userId?: number) {
  if (!userId) return false;
  const [u] = await query("SELECT role FROM users WHERE id = $1", [userId]);
  return u?.role === "admin";
}

async function loadActivity(id: number, viewerId?: number) {
  const [row] = await query(`${BASE_SELECT} WHERE a.id = $2`, [viewerId ?? 0, id]);
  if (!row) throw new HttpError(404, "Fəaliyyət tapılmadı");
  return row;
}

async function loadParticipants(id: number) {
  return query(
    `SELECT u.id, u.name, p.joined_at AS "joinedAt"
     FROM participations p JOIN users u ON u.id = p.user_id
     WHERE p.activity_id = $1 ORDER BY p.joined_at`,
    [id],
  );
}

const idParam = z.coerce.number().int().positive();

activitiesRouter.get("/activities/:id", optionalAuth, async (req, res) => {
  const id = idParam.parse(req.params.id);
  const row = await loadActivity(id, req.userId);
  // Hidden activities and those of blocked members are visible only to the organizer and admins.
  if ((row.hidden_at || row.owner_blocked_at) && row.owner_id !== req.userId && !(await isAdmin(req.userId))) {
    throw new HttpError(404, "Fəaliyyət tapılmadı");
  }
  res.json(toDetail(row, req.userId, await loadParticipants(id)));
});

const createSchema = z.object({
  category: z.string().trim().min(1, "Kateqoriya seçin").max(40),
  title: z.string().trim().min(4, "Başlıq ən azı 4 simvol olmalıdır").max(80),
  description: z.string().trim().max(1000).default(""),
  startsAt: z.coerce.date(),
  district: z.enum(DISTRICTS),
  place: z.string().trim().max(120).default(""),
  groupSize: z.coerce.number().int().min(1).max(500).default(1),
  spots: z.coerce.number().int().min(1, "Ən azı 1 nəfər lazım olmalıdır").max(500),
  costAzn: z.coerce.number().int().min(0).max(1000).default(0),
  phone: phoneSchema,
});

/** Members post small meetups (up to 50 people); the Gənc+ team may announce bigger events. */
async function checkCategory(key: string) {
  if (!(await categoryExists(key))) throw new HttpError(400, "Belə kateqoriya yoxdur, səhifəni yeniləyin");
}

function checkSize(d: { groupSize: number; spots: number }, role?: string) {
  if (role === "admin") return;
  if (d.groupSize > 50) throw new HttpError(400, "Qrup ən çox 50 nəfər ola bilər");
  if (d.spots > 50) throw new HttpError(400, "Ən çox 50 nəfər axtarmaq olar");
}

/** Members must leave a number people can call; the team's official posts may go without. */
function checkPhone(d: { phone: string }, role?: string) {
  if (!d.phone && role !== "admin") throw new HttpError(400, "Əlaqə nömrəsini yazın");
}

activitiesRouter.post("/activities", requireAuth, async (req, res) => {
  const d = createSchema.parse(req.body);
  checkSize(d, req.userRole);
  checkPhone(d, req.userRole);
  await checkCategory(d.category);
  const now = Date.now();
  if (d.startsAt.getTime() < now - 5 * 60_000) throw new HttpError(400, "Vaxt keçmişdə ola bilməz");
  if (d.startsAt.getTime() > now + 90 * 24 * 3600_000) throw new HttpError(400, "Ən çox 90 gün əvvəldən planlaşdırmaq olar");

  const [row] = await query(
    `INSERT INTO activities (owner_id, category, title, description, starts_at, district, place, group_size, spots, cost_azn, phone)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [req.userId, d.category, d.title, d.description, d.startsAt, d.district, d.place, d.groupSize, d.spots, d.costAzn, d.phone],
  );
  const created = await loadActivity(row.id, req.userId);
  res.status(201).json(toDetail(created, req.userId, []));
});

activitiesRouter.delete("/activities/:id", requireAuth, async (req, res) => {
  const id = idParam.parse(req.params.id);
  const row = await loadActivity(id, req.userId);
  if (row.owner_id !== req.userId) throw new HttpError(403, "Yalnız təşkilatçı ləğv edə bilər");
  await query("UPDATE activities SET status = 'cancelled' WHERE id = $1", [id]);
  res.status(204).end();
});

activitiesRouter.post("/activities/:id/join", requireAuth, async (req, res) => {
  const id = idParam.parse(req.params.id);
  const row = await loadActivity(id, req.userId);
  if (row.status !== "open") throw new HttpError(400, "Bu fəaliyyət ləğv edilib");
  if (row.hidden_at || row.owner_blocked_at) throw new HttpError(404, "Fəaliyyət tapılmadı");
  if (row.owner_id === req.userId) throw new HttpError(400, "Öz fəaliyyətinizə artıq daxilsiniz");
  if (new Date(row.starts_at).getTime() < Date.now()) throw new HttpError(400, "Bu fəaliyyət artıq başlayıb");
  if (!row.is_joined) {
    // Insert only while there is still a free spot (guards against two people taking the last spot).
    const inserted = await query(
      `INSERT INTO participations (activity_id, user_id)
       SELECT $1, $2
       WHERE (SELECT count(*) FROM participations WHERE activity_id = $1) < (SELECT spots FROM activities WHERE id = $1)
       ON CONFLICT DO NOTHING
       RETURNING activity_id`,
      [id, req.userId],
    );
    if (!inserted.length) throw new HttpError(409, "Təəssüf, yerlər artıq doludur");
  }
  const updated = await loadActivity(id, req.userId);
  res.json(toDetail(updated, req.userId, await loadParticipants(id)));
});

activitiesRouter.delete("/activities/:id/join", requireAuth, async (req, res) => {
  const id = idParam.parse(req.params.id);
  await query("DELETE FROM participations WHERE activity_id = $1 AND user_id = $2", [id, req.userId]);
  const updated = await loadActivity(id, req.userId);
  res.json(toDetail(updated, req.userId, await loadParticipants(id)));
});

/** Activities the current user organizes or joined (upcoming first, then recent past). */
activitiesRouter.get("/me/activities", requireAuth, async (req, res) => {
  const recent = "a.starts_at >= now() - interval '7 days'";
  const organized = await query(
    `${BASE_SELECT} WHERE a.owner_id = $1 AND ${recent} ORDER BY a.starts_at ASC`,
    [req.userId],
  );
  const joined = await query(
    `${BASE_SELECT} WHERE ${recent} AND EXISTS (SELECT 1 FROM participations p WHERE p.activity_id = a.id AND p.user_id = $1)
     ORDER BY a.starts_at ASC`,
    [req.userId],
  );
  res.json({
    organized: organized.map((r) => toActivity(r, req.userId)),
    joined: joined.map((r) => toActivity(r, req.userId)),
  });
});

activitiesRouter.put("/activities/:id", requireAuth, async (req, res) => {
  const id = idParam.parse(req.params.id);
  const d = createSchema.parse(req.body);
  checkSize(d, req.userRole);
  checkPhone(d, req.userRole);
  await checkCategory(d.category);
  const row = await loadActivity(id, req.userId);
  if (row.owner_id !== req.userId) throw new HttpError(403, "Yalnız təşkilatçı redaktə edə bilər");
  if (row.status !== "open") throw new HttpError(400, "Ləğv edilmiş fəaliyyəti redaktə etmək olmaz");
  if (new Date(row.starts_at).getTime() < Date.now()) throw new HttpError(400, "Başlamış fəaliyyəti redaktə etmək olmaz");
  if (d.startsAt.getTime() < Date.now() - 5 * 60_000) throw new HttpError(400, "Vaxt keçmişdə ola bilməz");
  if (d.startsAt.getTime() > Date.now() + 90 * 24 * 3600_000) throw new HttpError(400, "Ən çox 90 gün əvvəldən planlaşdırmaq olar");
  const joined = Number(row.joined);
  if (d.spots < joined) throw new HttpError(400, `Artıq ${joined} nəfər qoşulub, yer sayı bundan az ola bilməz`);

  await query(
    `UPDATE activities SET category = $2, title = $3, description = $4, starts_at = $5, district = $6, place = $7,
       group_size = $8, spots = $9, cost_azn = $10, phone = $11
     WHERE id = $1`,
    [id, d.category, d.title, d.description, d.startsAt, d.district, d.place, d.groupSize, d.spots, d.costAzn, d.phone],
  );
  const updated = await loadActivity(id, req.userId);
  res.json(toDetail(updated, req.userId, await loadParticipants(id)));
});

/** Public profile: what others can see about a member. */
activitiesRouter.get("/users/:id", optionalAuth, async (req, res) => {
  const id = idParam.parse(req.params.id);
  const [user] = await query("SELECT id, name, city, bio, interests, role, created_at, blocked_at FROM users WHERE id = $1", [id]);
  if (!user || (user.blocked_at && !(await isAdmin(req.userId)))) throw new HttpError(404, "İstifadəçi tapılmadı");
  const upcoming = await query(
    `${BASE_SELECT} WHERE a.owner_id = $2 AND a.status = 'open' AND a.hidden_at IS NULL AND a.starts_at >= now() - interval '1 hour' ORDER BY a.starts_at ASC`,
    [req.userId ?? 0, id],
  );
  const [counts] = await query(
    `SELECT
       (SELECT count(*)::int FROM activities WHERE owner_id = $1 AND status = 'open') AS organized,
       (SELECT count(*)::int FROM participations WHERE user_id = $1) AS joined`,
    [id],
  );
  res.json({
    id: user.id,
    name: user.name,
    official: user.role === "admin",
    city: user.city,
    bio: user.bio,
    interests: user.interests ?? [],
    createdAt: user.created_at,
    organizedCount: counts.organized,
    joinedCount: counts.joined,
    upcoming: upcoming.map((r) => toActivity(r, req.userId)),
  });
});

const reportSchema = z.object({
  reason: z.enum(["spam", "fake", "unsafe", "offensive", "other"]),
  note: z.string().trim().max(500).default(""),
});

/** A member flags an activity for review. One report per person per activity. */
activitiesRouter.post("/activities/:id/report", requireAuth, async (req, res) => {
  const id = idParam.parse(req.params.id);
  const d = reportSchema.parse(req.body);
  const row = await loadActivity(id, req.userId);
  if (row.owner_id === req.userId) throw new HttpError(400, "Öz elanınızdan şikayət edə bilməzsiniz");
  await query(
    `INSERT INTO reports (activity_id, user_id, reason, note) VALUES ($1, $2, $3, $4)
     ON CONFLICT (activity_id, user_id) DO UPDATE SET reason = EXCLUDED.reason, note = EXCLUDED.note, created_at = now(), resolved_at = NULL`,
    [id, req.userId, d.reason, d.note],
  );

  // Confirm to the reporter, and alert the team.
  const reason = REPORT_REASONS[d.reason];
  const [me] = await query("SELECT name, email FROM users WHERE id = $1", [req.userId]);
  const [{ n }] = await query("SELECT count(*)::int AS n FROM reports WHERE activity_id = $1 AND resolved_at IS NULL", [id]);
  const [owner] = await query("SELECT email FROM users WHERE id = $1", [row.owner_id]);
  if (me) sendLater(me.email, letters.reportReceived(me.name, row.title, reason));
  sendLater(
    teamAddress(),
    letters.reportToTeam({
      activityId: id,
      title: row.title,
      reason,
      note: d.note,
      reporter: me ? `${me.name} <${me.email}>` : `#${req.userId}`,
      owner: `${row.owner_name} <${owner?.email ?? "–"}>`,
      open: n,
    }),
  );
  res.status(204).end();
});
