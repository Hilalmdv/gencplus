import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query } from "../db.js";
import { HttpError, requireAuth, signToken } from "../auth.js";
import { listCategories } from "../categories.js";
import { letters, sendLater, siteUrl } from "../mail.js";

export const authRouter = Router();

export function toUser(row: any) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    city: row.city,
    bio: row.bio,
    interests: row.interests ?? [],
    role: row.role ?? "user",
    createdAt: row.created_at,
  };
}

const registerSchema = z.object({
  name: z.string().trim().min(2, "Ad ən azı 2 simvol olmalıdır").max(40),
  email: z.string().trim().toLowerCase().email("Email düzgün deyil"),
  password: z.string().min(6, "Şifrə ən azı 6 simvol olmalıdır").max(100),
});

authRouter.post("/auth/register", async (req, res) => {
  const data = registerSchema.parse(req.body);
  const exists = await query("SELECT 1 FROM users WHERE email = $1", [data.email]);
  if (exists.length) throw new HttpError(409, "Bu email artıq qeydiyyatdan keçib");
  const hash = await bcrypt.hash(data.password, 10);
  const [user] = await query(
    "INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING *",
    [data.name, data.email, hash],
  );
  sendLater(user.email, letters.welcome(user.name, user.email));
  res.status(201).json({ token: signToken(user.id), user: toUser(user) });
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string(),
});

// Failed sign-ins per IP + email; too many in the window locks that pair out for a while.
const FAIL_WINDOW = 15 * 60 * 1000;
const FAIL_LIMIT = 8;
const failures = new Map<string, { n: number; since: number }>();

authRouter.post("/auth/login", async (req, res) => {
  const data = loginSchema.parse(req.body);
  const key = `${req.ip}|${data.email}`;
  const now = Date.now();
  const f = failures.get(key);
  if (f && now - f.since > FAIL_WINDOW) failures.delete(key);
  else if (f && f.n >= FAIL_LIMIT) {
    const min = Math.ceil((FAIL_WINDOW - (now - f.since)) / 60000);
    throw new HttpError(429, `Çox sayda uğursuz cəhd. ${min} dəqiqə sonra yenidən yoxlayın.`);
  }

  const [user] = await query("SELECT * FROM users WHERE email = $1", [data.email]);
  if (!user || !(await bcrypt.compare(data.password, user.password_hash))) {
    const cur = failures.get(key);
    failures.set(key, { n: (cur?.n ?? 0) + 1, since: cur?.since ?? now });
    if (failures.size > 10000) failures.clear();
    throw new HttpError(401, "Email və ya şifrə yanlışdır");
  }
  failures.delete(key);
  if (user.blocked_at) {
    throw new HttpError(403, `Hesabınız bloklanıb.${user.block_reason ? ` Səbəb: ${user.block_reason}` : ""}`);
  }
  res.json({ token: signToken(user.id, user.token_version), user: toUser(user) });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const [user] = await query("SELECT * FROM users WHERE id = $1", [req.userId]);
  if (!user) throw new HttpError(401, "İstifadəçi tapılmadı");
  res.json(toUser(user));
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(40).optional(),
  bio: z.string().trim().max(300).optional(),
  interests: z.array(z.string().max(40)).max(50).optional(),
});

authRouter.patch("/me", requireAuth, async (req, res) => {
  const data = profileSchema.parse(req.body);
  if (data.interests) {
    // Keep only categories that still exist.
    const keys = new Set((await listCategories()).map((c) => c.key));
    data.interests = [...new Set(data.interests)].filter((k) => keys.has(k));
  }
  const [user] = await query(
    `UPDATE users SET
       name = COALESCE($2, name),
       bio = COALESCE($3, bio),
       interests = COALESCE($4, interests)
     WHERE id = $1 RETURNING *`,
    [req.userId, data.name ?? null, data.bio ?? null, data.interests ?? null],
  );
  res.json(toUser(user));
});

const passwordSchema = z.object({
  current: z.string(),
  next: z.string().min(6, "Yeni şifrə ən azı 6 simvol olmalıdır").max(100),
});

authRouter.post("/me/password", requireAuth, async (req, res) => {
  const data = passwordSchema.parse(req.body);
  const [user] = await query("SELECT name, email, password_hash FROM users WHERE id = $1", [req.userId]);
  if (!user || !(await bcrypt.compare(data.current, user.password_hash))) {
    throw new HttpError(400, "Hazırkı şifrə yanlışdır");
  }
  const [{ token_version }] = await query(
    "UPDATE users SET password_hash = $2, password_changed_at = now(), token_version = token_version + 1 WHERE id = $1 RETURNING token_version",
    [req.userId, await bcrypt.hash(data.next, 10)],
  );
  sendLater(user.email, letters.passwordChanged(user.name, user.email));
  // Other devices are signed out; this one gets a fresh session.
  res.json({ token: signToken(req.userId!, token_version) });
});

authRouter.delete("/me", requireAuth, async (req, res) => {
  const { password } = z.object({ password: z.string() }).parse(req.body);
  const [user] = await query("SELECT name, email, password_hash, role FROM users WHERE id = $1", [req.userId]);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new HttpError(400, "Şifrə yanlışdır");
  }
  if (user.role === "admin") throw new HttpError(400, "Admin hesabını buradan silmək olmaz");
  await query("DELETE FROM users WHERE id = $1", [req.userId]);
  sendLater(user.email, letters.accountClosed(user.name));
  res.status(204).end();
});

/* ---------- Forgot password ---------- */

const RESET_MINUTES = 30;
const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");

/** Requests per key inside a window; true once the key went over the limit. */
const hits = new Map<string, number[]>();
function overLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10000) hits.clear();
  return recent.length > max;
}

/** "elvin@gmail.com" → "el•••@gmail.com", to show whose password is being reset without revealing it. */
const maskEmail = (email: string) => {
  const [name, domain] = email.split("@");
  return `${name.slice(0, Math.min(2, name.length))}•••@${domain}`;
};

/**
 * Sends a one-time link. The answer is the same whether or not the address has an account,
 * so the form cannot be used to find out who is registered.
 */
authRouter.post("/auth/forgot", async (req, res) => {
  const { email } = z.object({ email: z.string().trim().toLowerCase().email("Email düzgün deyil").max(120) }).parse(req.body);
  if (overLimit(`ip|${req.ip}`, 10, 60 * 60 * 1000)) {
    throw new HttpError(429, "Çox sayda sorğu göndərildi. Bir az sonra yenidən yoxlayın.");
  }
  // At most 3 letters per address in 15 minutes; extra requests quietly get the same answer.
  if (!overLimit(`email|${email}`, 3, 15 * 60 * 1000)) {
    const [u] = await query("SELECT id, name, email, blocked_at FROM users WHERE email = $1", [email]);
    if (u && !u.blocked_at) {
      // Only the newest link works.
      await query("UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [u.id]);
      const token = crypto.randomBytes(32).toString("base64url");
      await query(
        `INSERT INTO password_resets (user_id, token_hash, expires_at, ip) VALUES ($1, $2, now() + make_interval(mins => $3::int), $4)`,
        [u.id, hashToken(token), RESET_MINUTES, req.ip ?? ""],
      );
      const url = `${siteUrl()}/sifre-yenile?token=${token}`;
      sendLater(u.email, letters.passwordReset(u.name, u.email, url, RESET_MINUTES), { secret: token });
      // Local development only: the link in the console, so the flow can be tried without opening the mailbox.
      if (process.env.NODE_ENV !== "production") console.log(`[dev] password reset link for ${u.email}: ${url}`);
    }
  }
  res.json({ ok: true, minutes: RESET_MINUTES });
});

/** The reset row behind a token, or a clear reason why the link no longer works. */
async function resetFor(token: string) {
  const [r] = await query(
    `SELECT r.id, r.user_id, r.expires_at, r.used_at, u.email, u.name, u.blocked_at, u.password_hash
     FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash = $1`,
    [hashToken(token)],
  );
  if (!r || r.blocked_at) throw new HttpError(400, "Bu link etibarsızdır. Yeni link istəyin.");
  if (r.used_at) throw new HttpError(410, "Bu link artıq istifadə olunub və ya yenisi ilə əvəz edilib. Yeni link istəyin.");
  if (new Date(r.expires_at).getTime() < Date.now()) throw new HttpError(410, "Linkin vaxtı bitib. Yeni link istəyin.");
  return r;
}

const tokenSchema = z.string().trim().min(20).max(200);

authRouter.get("/auth/reset/:token", async (req, res) => {
  const r = await resetFor(tokenSchema.parse(req.params.token));
  res.json({ email: maskEmail(r.email), expiresAt: r.expires_at });
});

authRouter.post("/auth/reset", async (req, res) => {
  const d = z
    .object({ token: tokenSchema, password: z.string().min(6, "Şifrə ən azı 6 simvol olmalıdır").max(100) })
    .parse(req.body);
  const r = await resetFor(d.token);
  if (await bcrypt.compare(d.password, r.password_hash)) {
    throw new HttpError(400, "Yeni şifrə köhnəsi ilə eyni olmamalıdır");
  }
  await query(
    "UPDATE users SET password_hash = $2, password_changed_at = now(), token_version = token_version + 1 WHERE id = $1",
    [r.user_id, await bcrypt.hash(d.password, 10)],
  );
  await query("UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [r.user_id]);
  // A fresh start for sign-in attempts on this address.
  for (const key of failures.keys()) if (key.endsWith(`|${r.email}`)) failures.delete(key);
  sendLater(r.email, letters.passwordChanged(r.name, r.email));
  const [user] = await query("SELECT * FROM users WHERE id = $1", [r.user_id]);
  res.json({ token: signToken(user.id, user.token_version), user: toUser(user) });
});
