import { Router, type Request } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { likePattern, query } from "../db.js";
import { HttpError, requireAdmin } from "../auth.js";
import { letters, mailConfigured, sendLater, sendMail, teamAddress } from "../mail.js";
import { makeKey, toCategory, type CategoryRow } from "../categories.js";

/** Moderation API. Everything here needs an admin account. */
export const adminRouter = Router();
adminRouter.use("/admin", requireAdmin);

const idParam = z.coerce.number().int().positive();
const reasonSchema = z.object({
  reason: z.string().trim().min(5, "Səbəbi ən azı 5 simvolla yazın").max(500),
});
const optionalReason = z.object({ reason: z.string().trim().max(500).default("") });

async function log(req: Request, action: string, targetType: string, targetId: number, label: string, reason = "") {
  const [admin] = await query("SELECT name FROM users WHERE id = $1", [req.userId]);
  await query(
    `INSERT INTO moderation_log (admin_id, admin_name, action, target_type, target_id, target_label, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [req.userId, admin?.name ?? "Admin", action, targetType, targetId, label, reason],
  );
}

/* ---------- Overview ---------- */

adminRouter.get("/admin/stats", async (_req, res) => {
  const [s] = await query(`
    SELECT
      (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM users WHERE created_at >= now() - interval '7 days') AS users_week,
      (SELECT count(*)::int FROM users WHERE blocked_at IS NOT NULL) AS users_blocked,
      (SELECT count(*)::int FROM activities) AS activities,
      (SELECT count(*)::int FROM activities WHERE status = 'open' AND hidden_at IS NULL AND starts_at >= now()) AS activities_live,
      (SELECT count(*)::int FROM activities WHERE hidden_at IS NOT NULL) AS activities_hidden,
      (SELECT count(*)::int FROM reports WHERE resolved_at IS NULL) AS reports_open,
      (SELECT count(*)::int FROM contact_messages WHERE status = 'new') AS messages_new,
      (SELECT count(*)::int FROM categories) AS categories,
      (SELECT count(*)::int FROM emails WHERE status = 'sent') AS emails_sent,
      (SELECT count(*)::int FROM emails WHERE status <> 'sent') AS emails_unsent
  `);
  const log = await query("SELECT * FROM moderation_log ORDER BY created_at DESC LIMIT 8");
  const reports = await query(
    `SELECT r.id, r.reason, r.created_at, a.id AS activity_id, a.title
     FROM reports r JOIN activities a ON a.id = r.activity_id
     WHERE r.resolved_at IS NULL ORDER BY r.created_at DESC LIMIT 6`,
  );
  res.json({ ...s, mailConfigured: mailConfigured(), log, reports });
});

/* ---------- Users ---------- */

adminRouter.get("/admin/users", async (req, res) => {
  const f = z
    .object({ q: z.string().trim().max(80).optional(), status: z.enum(["all", "active", "blocked", "admin"]).default("all") })
    .parse(req.query);
  const params: unknown[] = [];
  const where: string[] = [];
  if (f.q) {
    params.push(likePattern(f.q));
    where.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
  }
  if (f.status === "active") where.push("u.blocked_at IS NULL");
  if (f.status === "blocked") where.push("u.blocked_at IS NOT NULL");
  if (f.status === "admin") where.push("u.role = 'admin'");
  const rows = await query(
    `SELECT u.id, u.name, u.email, u.city, u.role, u.blocked_at, u.block_reason, u.created_at,
       (SELECT count(*)::int FROM activities a WHERE a.owner_id = u.id) AS activities,
       (SELECT count(*)::int FROM participations p WHERE p.user_id = u.id) AS joined,
       (SELECT count(*)::int FROM reports r JOIN activities a ON a.id = r.activity_id
          WHERE a.owner_id = u.id AND r.resolved_at IS NULL) AS reports
     FROM users u ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY u.created_at DESC LIMIT 500`,
    params,
  );
  res.json(
    rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      city: u.city,
      role: u.role,
      blockedAt: u.blocked_at,
      blockReason: u.block_reason,
      createdAt: u.created_at,
      activities: u.activities,
      joined: u.joined,
      reports: u.reports,
    })),
  );
});

/** Loads a member an admin may act on (not yourself, not another admin). */
async function targetUser(req: Request) {
  const id = idParam.parse(req.params.id);
  const [u] = await query("SELECT * FROM users WHERE id = $1", [id]);
  if (!u) throw new HttpError(404, "İstifadəçi tapılmadı");
  if (u.id === req.userId) throw new HttpError(400, "Öz hesabınıza bu əməliyyatı tətbiq edə bilməzsiniz");
  if (u.role === "admin") throw new HttpError(400, "Admin hesabına bu əməliyyatı tətbiq etmək olmaz");
  return u;
}

adminRouter.post("/admin/users/:id/block", async (req, res) => {
  const { reason } = reasonSchema.parse(req.body);
  const u = await targetUser(req);
  if (u.blocked_at) throw new HttpError(400, "Hesab artıq bloklanıb");
  await query("UPDATE users SET blocked_at = now(), block_reason = $2 WHERE id = $1", [u.id, reason]);
  const mail = await sendMail(u.email, letters.userBlocked(u.name, u.email, reason));
  await log(req, "block", "user", u.id, `${u.name} <${u.email}>`, reason);
  res.json({ ok: true, mail });
});

adminRouter.post("/admin/users/:id/unblock", async (req, res) => {
  const u = await targetUser(req);
  if (!u.blocked_at) throw new HttpError(400, "Hesab bloklanmayıb");
  await query("UPDATE users SET blocked_at = NULL, block_reason = '' WHERE id = $1", [u.id]);
  const mail = await sendMail(u.email, letters.userUnblocked(u.name));
  await log(req, "unblock", "user", u.id, `${u.name} <${u.email}>`);
  res.json({ ok: true, mail });
});

adminRouter.delete("/admin/users/:id", async (req, res) => {
  const { reason } = reasonSchema.parse(req.body);
  const u = await targetUser(req);
  // Write first, while the address is still known; then remove everything.
  const mail = await sendMail(u.email, letters.userDeleted(u.name, reason));
  await query("DELETE FROM users WHERE id = $1", [u.id]);
  await log(req, "delete_user", "user", u.id, `${u.name} <${u.email}>`, reason);
  res.json({ ok: true, mail });
});

/* ---------- Activities ---------- */

adminRouter.get("/admin/activities", async (req, res) => {
  const f = z
    .object({
      q: z.string().trim().max(80).optional(),
      status: z.enum(["all", "live", "official", "hidden", "reported", "cancelled", "past"]).default("all"),
    })
    .parse(req.query);
  const params: unknown[] = [];
  const where: string[] = [];
  if (f.q) {
    params.push(likePattern(f.q));
    where.push(`(a.title ILIKE $${params.length} OR u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
  }
  if (f.status === "live") where.push("a.status = 'open' AND a.hidden_at IS NULL AND a.starts_at >= now()");
  if (f.status === "official") where.push("u.role = 'admin'");
  if (f.status === "hidden") where.push("a.hidden_at IS NOT NULL");
  if (f.status === "cancelled") where.push("a.status = 'cancelled'");
  if (f.status === "past") where.push("a.starts_at < now()");
  if (f.status === "reported") where.push("EXISTS (SELECT 1 FROM reports r WHERE r.activity_id = a.id AND r.resolved_at IS NULL)");
  const rows = await query(
    `SELECT a.id, a.title, a.category, a.starts_at, a.district, a.status, a.hidden_at, a.hidden_reason, a.created_at,
       a.group_size, a.spots, u.id AS owner_id, u.name AS owner_name, u.role AS owner_role, u.email AS owner_email, u.blocked_at AS owner_blocked_at,
       (SELECT count(*)::int FROM participations p WHERE p.activity_id = a.id) AS joined,
       (SELECT count(*)::int FROM reports r WHERE r.activity_id = a.id AND r.resolved_at IS NULL) AS reports
     FROM activities a JOIN users u ON u.id = a.owner_id
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY a.created_at DESC LIMIT 500`,
    params,
  );
  res.json(
    rows.map((a) => ({
      id: a.id,
      title: a.title,
      category: a.category,
      startsAt: a.starts_at,
      district: a.district,
      status: a.status,
      hiddenAt: a.hidden_at,
      hiddenReason: a.hidden_reason,
      createdAt: a.created_at,
      filled: a.group_size + a.joined,
      total: a.group_size + a.spots,
      owner: { id: a.owner_id, name: a.owner_name, email: a.owner_email, blocked: Boolean(a.owner_blocked_at), official: a.owner_role === "admin" },
      reports: a.reports,
    })),
  );
});

/** Members with an open report on this post, to tell them how it ended. */
const openReporters = (activityId: number) =>
  query(
    `SELECT u.name, u.email FROM reports r JOIN users u ON u.id = r.user_id
     WHERE r.activity_id = $1 AND r.resolved_at IS NULL AND u.blocked_at IS NULL`,
    [activityId],
  );

async function targetActivity(req: Request) {
  const id = idParam.parse(req.params.id);
  const [a] = await query(
    `SELECT a.*, u.name AS owner_name, u.email AS owner_email, u.role AS owner_role FROM activities a JOIN users u ON u.id = a.owner_id WHERE a.id = $1`,
    [id],
  );
  if (!a) throw new HttpError(404, "Elan tapılmadı");
  return a;
}

adminRouter.post("/admin/activities/:id/hide", async (req, res) => {
  const { reason } = optionalReason.parse(req.body);
  const a = await targetActivity(req);
  if (a.hidden_at) throw new HttpError(400, "Elan artıq gizlədilib");
  const reporters = await openReporters(a.id);
  await query("UPDATE activities SET hidden_at = now(), hidden_reason = $2 WHERE id = $1", [a.id, reason]);
  await query("UPDATE reports SET resolved_at = now() WHERE activity_id = $1 AND resolved_at IS NULL", [a.id]);
  let mail: string | null = null;
  // Official posts belong to the team itself: nobody to write to.
  if (reason && a.owner_role !== "admin") {
    mail = await sendMail(a.owner_email, letters.activityHidden(a.owner_name, a.title, a.id, reason));
  }
  reporters.forEach((r) => sendLater(r.email, letters.reportActioned(r.name, a.title, "hidden")));
  await log(req, "hide", "activity", a.id, a.title, reason);
  res.json({ ok: true, mail });
});

adminRouter.post("/admin/activities/:id/unhide", async (req, res) => {
  const a = await targetActivity(req);
  if (!a.hidden_at) throw new HttpError(400, "Elan gizli deyil");
  await query("UPDATE activities SET hidden_at = NULL, hidden_reason = '' WHERE id = $1", [a.id]);
  let mail: string | null = null;
  // Only the owner who was told why it was hidden hears that it is back.
  if (a.hidden_reason && a.owner_role !== "admin") {
    mail = await sendMail(a.owner_email, letters.activityRestored(a.owner_name, a.title, a.id));
  }
  await log(req, "unhide", "activity", a.id, a.title);
  res.json({ ok: true, mail });
});

adminRouter.delete("/admin/activities/:id", async (req, res) => {
  const a = await targetActivity(req);
  const official = a.owner_role === "admin";
  // A member's post needs a reason, which goes to them by mail; an official post does not.
  const { reason } = official ? optionalReason.parse(req.body ?? {}) : reasonSchema.parse(req.body);
  let mail: string | null = null;
  if (!official) mail = await sendMail(a.owner_email, letters.activityDeleted(a.owner_name, a.title, reason));
  // Tell the people who reported it before the reports go away with the post.
  const reporters = await openReporters(a.id);
  await query("DELETE FROM activities WHERE id = $1", [a.id]);
  reporters.forEach((r) => sendLater(r.email, letters.reportActioned(r.name, a.title, "deleted")));
  await log(req, "delete_activity", "activity", a.id, a.title, reason);
  res.json({ ok: true, mail });
});

/* ---------- Reports ---------- */

adminRouter.get("/admin/reports", async (req, res) => {
  const { status } = z.object({ status: z.enum(["open", "resolved", "all"]).default("open") }).parse(req.query);
  const where = status === "open" ? "WHERE r.resolved_at IS NULL" : status === "resolved" ? "WHERE r.resolved_at IS NOT NULL" : "";
  const rows = await query(
    `SELECT r.id, r.reason, r.note, r.created_at, r.resolved_at,
       a.id AS activity_id, a.title, a.category, a.hidden_at,
       u.id AS reporter_id, u.name AS reporter_name,
       o.id AS owner_id, o.name AS owner_name, o.email AS owner_email
     FROM reports r
     JOIN activities a ON a.id = r.activity_id
     JOIN users u ON u.id = r.user_id
     JOIN users o ON o.id = a.owner_id
     ${where} ORDER BY r.created_at DESC LIMIT 300`,
  );
  res.json(
    rows.map((r) => ({
      id: r.id,
      reason: r.reason,
      note: r.note,
      createdAt: r.created_at,
      resolvedAt: r.resolved_at,
      activity: { id: r.activity_id, title: r.title, category: r.category, hidden: Boolean(r.hidden_at) },
      reporter: { id: r.reporter_id, name: r.reporter_name },
      owner: { id: r.owner_id, name: r.owner_name, email: r.owner_email },
    })),
  );
});

adminRouter.post("/admin/reports/:id/resolve", async (req, res) => {
  const id = idParam.parse(req.params.id);
  const [r] = await query(
    "UPDATE reports SET resolved_at = now() WHERE id = $1 AND resolved_at IS NULL RETURNING activity_id, user_id",
    [id],
  );
  if (!r) throw new HttpError(404, "Şikayət tapılmadı və ya artıq baxılıb");
  const [a] = await query("SELECT title FROM activities WHERE id = $1", [r.activity_id]);
  // Closed without action: the post stays, and the reporter hears that it was looked at.
  const [who] = await query("SELECT name, email FROM users WHERE id = $1", [r.user_id]);
  if (who && a) sendLater(who.email, letters.reportDismissed(who.name, a.title));
  await log(req, "resolve_report", "report", id, a?.title ?? `#${r.activity_id}`);
  res.json({ ok: true, mail: null });
});

/* ---------- Mail and history ---------- */

adminRouter.get("/admin/emails", async (_req, res) => {
  const rows = await query("SELECT * FROM emails ORDER BY created_at DESC LIMIT 300");
  res.json({
    configured: mailConfigured(),
    items: rows.map((e) => ({
      id: e.id,
      to: e.to_email,
      subject: e.subject,
      body: e.body,
      html: e.html,
      status: e.status,
      error: e.error,
      createdAt: e.created_at,
    })),
  });
});

/** Sends a sample letter, to check the SMTP settings. */
adminRouter.post("/admin/emails/test", async (req, res) => {
  const { to } = z.object({ to: z.string().trim().toLowerCase().email("Email düzgün deyil").optional() }).parse(req.body ?? {});
  const [admin] = await query("SELECT name, email FROM users WHERE id = $1", [req.userId]);
  const target = to || teamAddress() || admin.email;
  const mail = await sendMail(target, letters.test(`${admin.name} <${admin.email}>`));
  res.json({ ok: true, mail, to: target });
});

adminRouter.get("/admin/log", async (_req, res) => {
  const rows = await query("SELECT * FROM moderation_log ORDER BY created_at DESC LIMIT 300");
  res.json(rows);
});

/**
 * Makes sure the admin account from ADMIN_EMAIL / ADMIN_PASSWORD exists.
 * An existing account with that email is promoted; its password is left alone.
 */
/* ---------- Categories ---------- */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Rəng düzgün deyil");
const categorySchema = z.object({
  label: z.string().trim().min(2, "Ad ən azı 2 simvol olmalıdır").max(40),
  short: z.string().trim().max(16).optional(),
  hint: z.string().trim().max(60).default(""),
  color: hex,
  colorDark: hex,
  icon: z.string().regex(/^[a-z-]{2,30}$/),
});

adminRouter.get("/admin/categories", async (_req, res) => {
  const rows = await query(
    `SELECT c.*,
       (SELECT count(*)::int FROM activities a WHERE a.category = c.key) AS activities,
       (SELECT count(*)::int FROM activities a WHERE a.category = c.key AND a.status = 'open' AND a.hidden_at IS NULL AND a.starts_at >= now()) AS live,
       (SELECT count(*)::int FROM users u WHERE c.key = ANY(u.interests)) AS fans
     FROM categories c ORDER BY c.sort, c.created_at`,
  );
  res.json(rows.map((c) => ({ ...toCategory(c as CategoryRow), activities: c.activities, live: c.live, fans: c.fans })));
});

adminRouter.post("/admin/categories", async (req, res) => {
  const d = categorySchema.parse(req.body);
  const dup = await query("SELECT 1 FROM categories WHERE lower(label) = lower($1)", [d.label]);
  if (dup.length) throw new HttpError(409, "Bu adda kateqoriya artıq var");
  const key = await makeKey(d.label);
  const [{ next }] = await query("SELECT COALESCE(max(sort), -1)::int + 1 AS next FROM categories");
  const [row] = await query(
    `INSERT INTO categories (key, label, short, hint, color, color_dark, icon, sort)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [key, d.label, d.short || d.label.split(" ")[0], d.hint, d.color, d.colorDark, d.icon, next],
  );
  await log(req, "create_category", "category", 0, d.label);
  res.status(201).json(toCategory(row as CategoryRow));
});

adminRouter.put("/admin/categories/:key", async (req, res) => {
  const d = categorySchema.parse(req.body);
  const key = String(req.params.key);
  const dup = await query("SELECT 1 FROM categories WHERE lower(label) = lower($1) AND key <> $2", [d.label, key]);
  if (dup.length) throw new HttpError(409, "Bu adda kateqoriya artıq var");
  const [row] = await query(
    `UPDATE categories SET label = $2, short = $3, hint = $4, color = $5, color_dark = $6, icon = $7
     WHERE key = $1 RETURNING *`,
    [key, d.label, d.short || d.label.split(" ")[0], d.hint, d.color, d.colorDark, d.icon],
  );
  if (!row) throw new HttpError(404, "Kateqoriya tapılmadı");
  await log(req, "update_category", "category", 0, d.label);
  res.json(toCategory(row as CategoryRow));
});

adminRouter.delete("/admin/categories/:key", async (req, res) => {
  const key = String(req.params.key);
  const { moveTo } = z.object({ moveTo: z.string().max(40).optional() }).parse(req.body ?? {});
  const [cat] = await query("SELECT * FROM categories WHERE key = $1", [key]);
  if (!cat) throw new HttpError(404, "Kateqoriya tapılmadı");
  const [{ n }] = await query("SELECT count(*)::int AS n FROM categories");
  if (n <= 1) throw new HttpError(400, "Ən azı bir kateqoriya qalmalıdır");
  const [{ used }] = await query("SELECT count(*)::int AS used FROM activities WHERE category = $1", [key]);
  let target: CategoryRow | undefined;
  if (used > 0) {
    if (!moveTo || moveTo === key) throw new HttpError(400, `Bu kateqoriyada ${used} elan var. Onları köçürmək üçün başqa kateqoriya seçin`);
    [target] = await query<CategoryRow>("SELECT * FROM categories WHERE key = $1", [moveTo]);
    if (!target) throw new HttpError(400, "Köçürüləcək kateqoriya tapılmadı");
    await query("UPDATE activities SET category = $2 WHERE category = $1", [key, moveTo]);
  }
  await query("UPDATE users SET interests = array_remove(interests, $1) WHERE $1 = ANY(interests)", [key]);
  await query("DELETE FROM categories WHERE key = $1", [key]);
  await log(req, "delete_category", "category", 0, cat.label, target ? `${used} elan “${target.label}” kateqoriyasına köçürüldü` : "");
  res.json({ ok: true, moved: used });
});

/* ---------- Contact messages ---------- */

const toMessage = (m: any) => ({
  id: m.id,
  name: m.name,
  email: m.email,
  topic: m.topic,
  message: m.message,
  status: m.status,
  reply: m.reply,
  repliedBy: m.replied_by,
  repliedAt: m.replied_at,
  createdAt: m.created_at,
  userId: m.user_id,
});

adminRouter.get("/admin/messages", async (req, res) => {
  const { status } = z.object({ status: z.enum(["new", "answered", "archived", "all"]).default("new") }).parse(req.query);
  const rows = await query(
    `SELECT * FROM contact_messages ${status === "all" ? "" : "WHERE status = $1"} ORDER BY created_at DESC LIMIT 300`,
    status === "all" ? [] : [status],
  );
  res.json(rows.map(toMessage));
});

async function targetMessage(req: Request) {
  const [m] = await query("SELECT * FROM contact_messages WHERE id = $1", [idParam.parse(req.params.id)]);
  if (!m) throw new HttpError(404, "Müraciət tapılmadı");
  return m;
}

adminRouter.post("/admin/messages/:id/reply", async (req, res) => {
  const { text } = z.object({ text: z.string().trim().min(5, "Cavab ən azı 5 simvol olmalıdır").max(4000) }).parse(req.body);
  const m = await targetMessage(req);
  const mail = await sendMail(m.email, letters.contactReply({ id: m.id, name: m.name, topic: m.topic, message: m.message, reply: text }));
  const [admin] = await query("SELECT name FROM users WHERE id = $1", [req.userId]);
  await query(
    "UPDATE contact_messages SET status = 'answered', reply = $2, replied_by = $3, replied_at = now() WHERE id = $1",
    [m.id, text, admin?.name ?? "Admin"],
  );
  await log(req, "reply_message", "message", m.id, `${m.name} <${m.email}>`, m.topic);
  res.json({ ok: true, mail });
});

adminRouter.post("/admin/messages/:id/archive", async (req, res) => {
  const m = await targetMessage(req);
  await query("UPDATE contact_messages SET status = 'archived' WHERE id = $1", [m.id]);
  res.json({ ok: true, mail: null });
});

adminRouter.post("/admin/messages/:id/restore", async (req, res) => {
  const m = await targetMessage(req);
  await query("UPDATE contact_messages SET status = CASE WHEN reply <> '' THEN 'answered' ELSE 'new' END WHERE id = $1", [m.id]);
  res.json({ ok: true, mail: null });
});

export async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email) return;
  const [existing] = await query("SELECT id, role FROM users WHERE email = $1", [email]);
  if (existing) {
    if (existing.role !== "admin") await query("UPDATE users SET role = 'admin', blocked_at = NULL WHERE id = $1", [existing.id]);
    return;
  }
  if (!password) {
    console.warn("[admin] ADMIN_EMAIL is set but ADMIN_PASSWORD is empty, admin not created");
    return;
  }
  await query("INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')", [
    process.env.ADMIN_NAME || "Gənc+ Admin",
    email,
    await bcrypt.hash(password, 10),
  ]);
  console.log(`[admin] admin account created: ${email}`);
}
