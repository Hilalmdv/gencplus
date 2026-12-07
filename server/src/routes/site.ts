import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { HttpError, optionalAuth } from "../auth.js";
import { listCategories, toCategory } from "../categories.js";
import { letters, sendLater, teamAddress } from "../mail.js";

/** Public pieces of the site that are not activities: categories, numbers, contact form. */
export const siteRouter = Router();

siteRouter.get("/categories", async (_req, res) => {
  res.json((await listCategories()).map(toCategory));
});

siteRouter.get("/stats", async (_req, res) => {
  const [s] = await query(`
    SELECT
      (SELECT count(*)::int FROM users WHERE blocked_at IS NULL) AS members,
      (SELECT count(*)::int FROM activities WHERE status = 'open' AND hidden_at IS NULL) AS activities,
      (SELECT count(*)::int FROM participations) AS joins,
      (SELECT count(*)::int FROM categories) AS categories
  `);
  // Open, visible, upcoming activities per category (what a visitor can join right now).
  const rows = await query(
    `SELECT a.category, count(*)::int AS n FROM activities a JOIN users u ON u.id = a.owner_id
     WHERE a.status = 'open' AND a.hidden_at IS NULL AND u.blocked_at IS NULL AND a.starts_at >= now() - interval '1 hour'
     GROUP BY a.category`,
  );
  const byCategory = Object.fromEntries(rows.map((r) => [r.category, r.n]));
  res.json({ ...s, byCategory, contactEmail: publicAddress() });
});

/** Address shown on the contact page: CONTACT_EMAIL, else the address in MAIL_FROM. */
const publicAddress = () =>
  process.env.CONTACT_EMAIL || /<([^>]+)>/.exec(process.env.MAIL_FROM ?? "")?.[1] || process.env.MAIL_FROM || "";

export const CONTACT_TOPICS = ["Ümumi sual", "Texniki problem", "Təklif və rəy", "Əməkdaşlıq", "Şikayət"] as const;

const contactSchema = z.object({
  name: z.string().trim().min(2, "Adınızı yazın").max(60),
  email: z.string().trim().toLowerCase().email("Email düzgün deyil").max(120),
  topic: z.enum(CONTACT_TOPICS),
  message: z.string().trim().min(10, "Mesaj ən azı 10 simvol olmalıdır").max(2000),
  // Hidden field that people never fill in; bots usually do.
  website: z.string().max(200).optional(),
});

// At most 5 messages an hour from one address.
const sent = new Map<string, number[]>();
const HOUR = 60 * 60 * 1000;

siteRouter.post("/contact", optionalAuth, async (req, res) => {
  const d = contactSchema.parse(req.body);
  if (d.website) return res.status(201).json({ ok: true });

  const now = Date.now();
  const recent = (sent.get(req.ip ?? "") ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= 5) throw new HttpError(429, "Çox mesaj göndərdiniz. Bir saat sonra yenidən yoxlayın.");
  sent.set(req.ip ?? "", [...recent, now]);
  if (sent.size > 10000) sent.clear();

  const [row] = await query(
    "INSERT INTO contact_messages (user_id, name, email, topic, message) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    [req.userId ?? null, d.name, d.email, d.topic, d.message],
  );

  // Both letters go out in the background, so the visitor is not kept waiting on SMTP.
  const m = { id: row.id, name: d.name, email: d.email, topic: d.topic, message: d.message, member: Boolean(req.userId) };
  sendLater(teamAddress(), letters.contactToTeam(m), { replyTo: d.email });
  sendLater(d.email, letters.contactReceived(m));

  res.status(201).json({ ok: true });
});
