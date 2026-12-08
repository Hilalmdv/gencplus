/**
 * Outgoing email, by one of two routes:
 * - MAIL_RELAY_URL + MAIL_RELAY_SECRET: a Google Apps Script web app (mail-relay/Code.gs) that sends
 *   from the Gmail account over HTTPS. For hosts that block SMTP ports, such as Render's free plan.
 * - SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (an app password): plain SMTP, e.g. locally.
 * MAIL_FROM is optional with both. Without either route nothing is sent: the message is only
 * written to the `emails` table with status "not_configured", so admins can still see what
 * would have gone out.
 *
 * Every letter is described once as a `Letter` (headline, details, reason, button …)
 * and rendered twice: as a branded HTML email and as plain text; both go out in one message.
 * MAIL_FORMAT=text sends members only the plain text (see plainMail below).
 */
import nodemailer from "nodemailer";
import { query } from "./db.js";

export type MailStatus = "sent" | "failed" | "not_configured";

type Outgoing = { from: string; to: string; replyTo?: string; subject: string; text: string; html: string };
type Transport = { label: string; send: (m: Outgoing) => Promise<void> };

/** "Gənc+ <team@x.az>" → "Gənc+". */
const senderName = (from: string) => /^\s*"?([^"<]*?)"?\s*</.exec(from)?.[1]?.trim() || "Gənc+";

/** POSTs the letter to the Apps Script web app, which answers {ok:true} or {ok:false, error}. */
function relayTransport(url: string, secret: string): Transport {
  return {
    label: "Google Apps Script (HTTPS)",
    async send(m) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret, to: m.to, replyTo: m.replyTo, name: senderName(m.from), subject: m.subject, text: m.text, html: m.html }),
        // Apps Script answers with a redirect to the result.
        redirect: "follow",
        signal: AbortSignal.timeout(30_000),
      });
      const raw = await res.text();
      let data: { ok?: boolean; error?: string };
      try {
        data = JSON.parse(raw);
      } catch {
        // A Google sign-in page instead of JSON: the web app is not deployed for "Anyone".
        throw new Error(`Mail relay did not answer with JSON (HTTP ${res.status})`);
      }
      if (!data.ok) throw new Error(`Mail relay: ${data.error || `HTTP ${res.status}`}`);
    },
  };
}

function smtpTransport(host: string, user: string, pass: string): Transport {
  const port = Number(process.env.SMTP_PORT) || 465;
  const t = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass: pass.replace(/\s+/g, "") } });
  return {
    label: `${host}:${port}`,
    async send(m) {
      // No HTML part at all for plain-text letters, not an empty one.
      await t.sendMail({ ...m, html: m.html || undefined });
    },
  };
}

let transport: Transport | null | undefined;

function getTransport() {
  if (transport !== undefined) return transport;
  const { MAIL_RELAY_URL, MAIL_RELAY_SECRET, SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  if (MAIL_RELAY_URL && MAIL_RELAY_SECRET) transport = relayTransport(MAIL_RELAY_URL.trim(), MAIL_RELAY_SECRET.trim());
  else if (SMTP_HOST && SMTP_USER && SMTP_PASS) transport = smtpTransport(SMTP_HOST, SMTP_USER, SMTP_PASS);
  else transport = null;
  return transport;
}

export const mailConfigured = () => Boolean(getTransport());
/** How letters leave the server, for the admin's test letter. */
export const mailRoute = () => getTransport()?.label ?? "–";

/** Public address of the site, for links inside letters. */
export const siteUrl = () =>
  (process.env.SITE_URL || (process.env.CLIENT_ORIGIN || "").split(",")[0] || "http://localhost:5173").trim().replace(/\/+$/, "");

/** The team's inbox: contact messages, complaints and replies to letters go here. */
export const teamAddress = () => process.env.CONTACT_TO || process.env.SMTP_USER || process.env.ADMIN_EMAIL || "";

/* ---------- Letter model ---------- */

type Tone = "brand" | "ok" | "warn" | "bad" | "info";

export type Letter = {
  subject: string;
  tone: Tone;
  /** Small label above the headline, e.g. "Müraciət #12". */
  label: string;
  title: string;
  intro?: string[];
  steps?: { title: string; text: string }[];
  rows?: [string, string][];
  reason?: { label?: string; text: string };
  quote?: { label: string; text: string };
  after?: string[];
  /**
   * `required`: the letter is useless without the link. Plain-text mode keeps it, and the HTML
   * version prints the address under the button for mail apps that do not open it.
   */
  cta?: { label: string; url: string; required?: boolean };
  note?: string;
  /** Who signs: the whole team or the moderators. */
  from?: "team" | "moderation";
  /** Letters for the team get a different footer. */
  audience?: "member" | "team";
};

const COLORS = {
  ink: "#1a1814",
  ink2: "#3d3931",
  muted: "#6f695e",
  line: "#e2dccf",
  bg: "#f4f1ea",
  card: "#fffdf8",
  soft: "#f6f2ea",
  quoteLine: "#cbc3b2",
};
const TONES: Record<Tone, [string, string]> = {
  brand: ["#e2432a", "#fdebe6"],
  ok: ["#2f7d4f", "#e6f2ea"],
  warn: ["#946200", "#f7eed6"],
  bad: ["#b3261e", "#f9e4e1"],
  info: ["#2f5fa7", "#e6edf8"],
};
// One font for every letter of the email. Arial has all Azerbaijani letters (Ə ə Ğ ı İ Ş Ç Ö Ü) and looks the same
// in every mail app; mixing a web font with fallbacks made letters like "Ə" come from a different font.
const FONT = "Arial,Helvetica,sans-serif";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const lines = (s: string) => esc(s).replace(/\n/g, "<br>");

function renderHtml(l: Letter) {
  const [tone, tint] = TONES[l.tone];
  const site = siteUrl();
  const p = (t: string) => `<p style="margin:0 0 16px;font:16px/1.65 ${FONT};color:${COLORS.ink2}">${lines(t)}</p>`;

  const blocks: string[] = [];
  l.intro?.forEach((t) => blocks.push(p(t)));

  if (l.steps?.length) {
    blocks.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px">${l.steps
        .map(
          (s, i) => `<tr>
  <td width="44" valign="top" style="padding:0 0 18px">
    <div style="width:32px;height:32px;border-radius:50%;background:${tone};color:#ffffff;font:700 14px/32px ${FONT};text-align:center">${i + 1}</div>
  </td>
  <td valign="top" style="padding:3px 0 18px">
    <div style="font:700 16px/1.4 ${FONT};color:${COLORS.ink}">${esc(s.title)}</div>
    <div style="margin-top:3px;font:15px/1.6 ${FONT};color:${COLORS.muted}">${lines(s.text)}</div>
  </td>
</tr>`,
        )
        .join("")}</table>`,
    );
  }

  if (l.rows?.length) {
    blocks.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px;border-top:1px solid ${COLORS.line}">${l.rows
        .map(
          ([k, v]) => `<tr>
  <td width="38%" valign="top" style="padding:12px 12px 12px 0;border-bottom:1px solid ${COLORS.line};font:13px/1.5 ${FONT};color:${COLORS.muted}">${esc(k)}</td>
  <td valign="top" style="padding:12px 0;border-bottom:1px solid ${COLORS.line};font:600 15px/1.5 ${FONT};color:${COLORS.ink};word-break:break-word">${lines(v)}</td>
</tr>`,
        )
        .join("")}</table>`,
    );
  }

  if (l.reason) {
    blocks.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px"><tr>
  <td style="background:${tint};border-left:4px solid ${tone};border-radius:0 12px 12px 0;padding:16px 20px">
    <div style="font:700 11px/1.4 ${FONT};letter-spacing:0.12em;text-transform:uppercase;color:${tone}">${esc(l.reason.label ?? "Səbəb")}</div>
    <div style="margin-top:6px;font:16px/1.6 ${FONT};color:${COLORS.ink}">${lines(l.reason.text)}</div>
  </td>
</tr></table>`);
  }

  if (l.quote) {
    blocks.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px"><tr>
  <td style="background:${COLORS.soft};border-left:3px solid ${COLORS.quoteLine};border-radius:0 12px 12px 0;padding:16px 20px">
    <div style="font:700 11px/1.4 ${FONT};letter-spacing:0.12em;text-transform:uppercase;color:${COLORS.muted}">${esc(l.quote.label)}</div>
    <div style="margin-top:6px;font:15px/1.65 ${FONT};color:${COLORS.ink2}">${lines(l.quote.text)}</div>
  </td>
</tr></table>`);
  }

  l.after?.forEach((t) => blocks.push(p(t)));

  if (l.cta) {
    blocks.push(`<table role="presentation" cellpadding="0" cellspacing="0" style="margin:10px 0 6px"><tr>
  <td style="border-radius:999px;background:${COLORS.ink}">
    <a href="${esc(l.cta.url)}" target="_blank" style="display:inline-block;padding:14px 28px;border-radius:999px;font:700 15px/1.2 ${FONT};color:#ffffff;text-decoration:none">${esc(l.cta.label)} &rarr;</a>
  </td>
</tr></table>`);
  }
  if (l.cta?.required) {
    blocks.push(`<p style="margin:12px 0 0;font:13px/1.6 ${FONT};color:${COLORS.muted}">Düymə işləmirsə, bu linki brauzerə köçürün:<br><a href="${esc(l.cta.url)}" target="_blank" style="color:${COLORS.ink2};word-break:break-all">${esc(l.cta.url)}</a></p>`);
  }
  if (l.note) blocks.push(`<p style="margin:12px 0 0;font:13px/1.6 ${FONT};color:${COLORS.muted}">${lines(l.note)}</p>`);

  const signer = l.from === "moderation" ? "Gənc+ moderasiya komandası" : "Gənc+ komandası";
  const footer =
    l.audience === "team"
      ? `Bu, Gənc+ saytının avtomatik bildirişidir.<br><a href="${site}/admin" style="color:${COLORS.muted}">İdarəetmə paneli</a>`
      : `Bu məktubu Gənc+ hesabınızla bağlı vacib məlumat olduğu üçün göndərdik.<br>
<a href="${site}/haqqimizda" style="color:${COLORS.muted}">Haqqımızda</a> &nbsp;·&nbsp;
<a href="${site}/qaydalar" style="color:${COLORS.muted}">Qaydalar</a> &nbsp;·&nbsp;
<a href="${site}/tehlukesizlik" style="color:${COLORS.muted}">Təhlükəsizlik</a> &nbsp;·&nbsp;
<a href="${site}/elaqe" style="color:${COLORS.muted}">Əlaqə</a>`;

  return `<!doctype html>
<html lang="az">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(l.subject)}</title>
<style>
  @media (max-width: 620px) {
    .card { padding: 28px 22px !important; }
    .h1 { font-size: 27px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${COLORS.bg};font-family:${FONT};-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.bg}">
<tr><td align="center" style="padding:32px 14px 40px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
    <tr><td style="padding:0 6px 18px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td><a href="${site}" target="_blank" style="font:bold 24px/1 ${FONT};letter-spacing:-0.02em;color:${COLORS.ink};text-decoration:none">Gənc<span style="color:${TONES.brand[0]}">+</span></a></td>
        <td align="right" style="font:600 11px/1 ${FONT};letter-spacing:0.12em;text-transform:uppercase;color:${COLORS.muted}">Boş vaxtını yox, həyatını doldur</td>
      </tr></table>
    </td></tr>
    <tr><td class="card" style="background:${COLORS.card};border:1px solid ${COLORS.ink};border-top:6px solid ${tone};border-radius:16px;padding:36px 40px">
      <span style="display:inline-block;padding:6px 12px;border-radius:999px;background:${tint};color:${tone};font:700 11px/1 ${FONT};letter-spacing:0.12em;text-transform:uppercase">${esc(l.label)}</span>
      <h1 class="h1" style="margin:18px 0 20px;font-family:${FONT};font-weight:bold;font-size:30px;line-height:1.15;letter-spacing:-0.01em;color:${COLORS.ink}">${esc(l.title)}</h1>
      ${blocks.join("\n")}
      ${
        l.audience === "team"
          ? ""
          : `<p style="margin:28px 0 0;padding-top:20px;border-top:1px solid ${COLORS.line};font:15px/1.6 ${FONT};color:${COLORS.ink2}">Hörmətlə,<br><strong style="color:${COLORS.ink}">${signer}</strong></p>`
      }
    </td></tr>
    <tr><td align="center" style="padding:22px 16px 0;font:12px/1.7 ${FONT};color:${COLORS.muted}">
      ${footer}
      <div style="margin-top:10px">© ${new Date().getFullYear()} Gənc+ · Bakı, Azərbaycan</div>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

/**
 * MAIL_FORMAT=text: letters to members go out as plain text, and only with the links they cannot
 * work without (a password reset). Gmail sends letters from a new Gmail account that carry HTML or
 * a link to a free host (*.vercel.app) to spam, while plain text without such links reaches the inbox.
 * Letters to the team keep their links: they go to the team's own mailbox.
 */
export const plainMail = () => (process.env.MAIL_FORMAT || "").trim().toLowerCase() === "text";

function renderText(l: Letter, links = true) {
  const out: string[] = [l.title, ""];
  l.intro?.forEach((t) => out.push(t, ""));
  l.steps?.forEach((s, i) => out.push(`${i + 1}. ${s.title} — ${s.text}`));
  if (l.steps?.length) out.push("");
  l.rows?.forEach(([k, v]) => out.push(`${k}: ${v}`));
  if (l.rows?.length) out.push("");
  if (l.reason) out.push(`${l.reason.label ?? "Səbəb"}: ${l.reason.text}`, "");
  if (l.quote) out.push(`${l.quote.label}:`, `“${l.quote.text}”`, "");
  l.after?.forEach((t) => out.push(t, ""));
  if (l.cta && (links || l.cta.required)) out.push(`${l.cta.label}: ${l.cta.url}`, "");
  if (l.note) out.push(l.note, "");
  if (l.audience !== "team") out.push("Hörmətlə,", l.from === "moderation" ? "Gənc+ moderasiya komandası" : "Gənc+ komandası");
  return out.join("\n");
}

/** Sends (or logs) one letter. Never throws: the outcome is returned and recorded. */
export async function sendMail(to: string, letter: Letter, opts: MailOptions = {}): Promise<MailStatus> {
  const t = getTransport();
  const plain = plainMail() && letter.audience !== "team";
  const text = renderText(letter, !plain);
  const html = plain ? "" : renderHtml(letter);
  // Secrets (a reset link) go to the recipient but never into the log admins can read.
  const hide = (s: string) => (opts.secret ? s.split(opts.secret).join("••••••") : s);
  let status: MailStatus = "not_configured";
  let error = "";
  if (t) {
    try {
      await t.send({
        from: process.env.MAIL_FROM || `Gənc+ <${process.env.SMTP_USER || teamAddress()}>`,
        to,
        // Answers to a letter reach the team's inbox, so "reply to this email" always works.
        replyTo: opts.replyTo || teamAddress() || undefined,
        subject: letter.subject,
        text,
        html,
      });
      status = "sent";
    } catch (e) {
      status = "failed";
      error = e instanceof Error ? e.message : String(e);
      console.error("[mail] send failed:", error);
    }
  } else {
    console.log(`[mail] SMTP not configured, not sent → ${to}: ${letter.subject}`);
  }
  try {
    await query("INSERT INTO emails (to_email, subject, body, html, status, error) VALUES ($1, $2, $3, $4, $5, $6)", [
      to,
      letter.subject,
      hide(text),
      hide(html),
      status,
      error,
    ]);
  } catch (e) {
    console.error("[mail] could not record letter:", e);
  }
  return status;
}

type MailOptions = { replyTo?: string; secret?: string };

/** For mails nobody waits on (welcome, notifications): send in the background. */
export const sendLater = (to: string, letter: Letter, opts?: MailOptions) => {
  if (to) void sendMail(to, letter, opts).catch(() => {});
};

/* ---------- The letters ---------- */

/** Report reasons as members see them (keep in sync with the report dialog on the activity page). */
export const REPORT_REASONS: Record<string, string> = {
  spam: "Reklam və ya spam",
  fake: "Saxta elan",
  unsafe: "Təhlükəli görünür",
  offensive: "Təhqiramiz məzmun",
  other: "Digər",
};

/** "7 dekabr 2026, 08:47" in Baku time. */
const when = (d: Date | string = new Date()) => {
  const t = new Date(d);
  const day = t.toLocaleDateString("az-AZ", { timeZone: "Asia/Baku", day: "numeric", month: "long", year: "numeric" });
  const time = t.toLocaleTimeString("az-AZ", { timeZone: "Asia/Baku", hour: "2-digit", minute: "2-digit", hour12: false });
  return `${day}, ${time}`;
};

const APPEAL = "Qərarın səhv olduğunu düşünürsünüzsə, bu məktuba cavab yazın. Hər etiraza komandamız ayrıca baxır.";

export const letters = {
  /* --- Account --- */

  welcome: (name: string, email: string): Letter => ({
    subject: `Xoş gəldiniz, ${name}!`,
    tone: "brand",
    label: "Xoş gəldiniz",
    title: `Xoş gəldiniz, ${name}!`,
    intro: [
      "Gənc+ hesabınız hazırdır. Burada boş vaxtını telefon arxasında yox, insanlarla real həyatda keçirmək istəyən gənclər bir araya gəlir: futbol, stolüstü oyunlar, səyahət, kitab müzakirələri və daha çoxu.",
      "Başlamaq üçün üç addım:",
    ],
    steps: [
      { title: "Maraqlarınızı seçin", text: "Profil tənzimləmələrində sevdiyiniz istiqamətləri qeyd edin, lent sizə uyğun elanları önə çıxarsın." },
      { title: "Bir elana qoşulun", text: "Açıq elanlardan birini seçin və bir kliklə qoşulun. Boş yerlər real vaxtda yenilənir." },
      { title: "Öz planınızı paylaşın", text: "Nə etmək istədiyinizi, harada və neçə nəfər lazım olduğunu yazın, qalanları özü qoşulacaq." },
    ],
    rows: [["Hesabınız", email]],
    cta: { label: "Elanlara bax", url: `${siteUrl()}/` },
    note: "Görüşləri ictimai məkanlarda keçirin və ilk dəfə tanış olduğunuz insanlarla ehtiyatlı olun. Ətraflı: təhlükəsizlik qaydaları səhifəsi.",
  }),

  passwordReset: (name: string, email: string, url: string, minutes: number): Letter => ({
    subject: "Şifrənizi yeniləyin",
    tone: "brand",
    label: "Şifrə bərpası",
    title: "Şifrənizi yeniləyin",
    intro: [`Salam, ${name}. Hesabınız üçün şifrə bərpası sorğusu aldıq. Yeni şifrə təyin etmək üçün aşağıdakı linkə keçin.`],
    rows: [
      ["Hesab", email],
      ["Sorğu vaxtı", when()],
      ["Link etibarlıdır", `${minutes} dəqiqə, bir dəfə`],
    ],
    cta: { label: "Yeni şifrə təyin et", url, required: true },
    note: `Bu sorğunu siz göndərməmisinizsə, məktubu nəzərə almayın: şifrəniz dəyişməyəcək və hesabınız təhlükəsizdir.`,
  }),

  passwordChanged: (name: string, email: string): Letter => ({
    subject: "Şifrəniz dəyişdirildi",
    tone: "info",
    label: "Təhlükəsizlik",
    title: "Şifrəniz dəyişdirildi",
    intro: [`Salam, ${name}. Gənc+ hesabınızın şifrəsi bu yaxınlarda dəyişdirildi.`],
    rows: [
      ["Hesab", email],
      ["Vaxt", when()],
    ],
    after: ["Bunu siz etmisinizsə, heç nə etməyə ehtiyac yoxdur. Etməmisinizsə, dərhal bu məktuba cavab yazın, hesabınızı birlikdə qoruyaq."],
    cta: { label: "Hesab tənzimləmələri", url: `${siteUrl()}/settings` },
  }),

  accountClosed: (name: string): Letter => ({
    subject: "Gənc+ hesabınız bağlandı",
    tone: "info",
    label: "Hesab",
    title: "Hesabınız bağlandı",
    intro: [
      `Salam, ${name}. İstəyinizə uyğun olaraq Gənc+ hesabınız, elanlarınız və qoşulduğunuz fəaliyyətlərdəki yeriniz silindi.`,
      "Bizimlə olduğunuz üçün təşəkkür edirik. Nə vaxt istəsəniz, yenidən qeydiyyatdan keçə bilərsiniz.",
    ],
    note: "Hesabı siz bağlamamısınızsa, dərhal bu məktuba cavab yazın.",
  }),

  /* --- Moderation of members --- */

  userBlocked: (name: string, email: string, reason: string): Letter => ({
    subject: "Gənc+ hesabınız bloklandı",
    tone: "bad",
    label: "Hesab bloklandı",
    title: "Hesabınız bloklandı",
    intro: [`Salam, ${name}. Gənc+ hesabınız platformanın istifadə qaydalarının pozulmasına görə moderatorlar tərəfindən bloklandı.`],
    rows: [
      ["Hesab", email],
      ["Tarix", when()],
    ],
    reason: { text: reason },
    after: [
      "Blok müddətində hesaba daxil olmaq, elan yerləşdirmək və elanlara qoşulmaq mümkün deyil. Elanlarınız digər istifadəçilərə görünmür, amma silinmir.",
      APPEAL,
    ],
    cta: { label: "İstifadə qaydaları", url: `${siteUrl()}/qaydalar` },
    from: "moderation",
  }),

  userUnblocked: (name: string): Letter => ({
    subject: "Gənc+ hesabınız yenidən aktivdir",
    tone: "ok",
    label: "Hesab aktivdir",
    title: "Hesabınız yenidən aktivdir",
    intro: [
      `Salam, ${name}. Hesabınızın bloku götürüldü. Artıq daxil olub elan yerləşdirə və elanlara qoşula bilərsiniz, əvvəlki elanlarınız da yenidən görünür.`,
      "Xahiş edirik, qaydalara əməl edin: təkrar pozuntuda hesab birdəfəlik silinə bilər.",
    ],
    cta: { label: "Daxil ol", url: `${siteUrl()}/login` },
    from: "moderation",
  }),

  userDeleted: (name: string, reason: string): Letter => ({
    subject: "Gənc+ hesabınız silindi",
    tone: "bad",
    label: "Hesab silindi",
    title: "Hesabınız silindi",
    intro: [`Salam, ${name}. Gənc+ hesabınız və ona aid bütün elanlar moderatorlar tərəfindən platformadan silindi.`],
    reason: { text: reason },
    after: [APPEAL],
    from: "moderation",
  }),

  activityHidden: (name: string, title: string, id: number, reason: string): Letter => ({
    subject: `Elanınız gizlədildi: ${title}`,
    tone: "warn",
    label: "Moderasiya",
    title: "Elanınız müvəqqəti gizlədildi",
    intro: [`Salam, ${name}. Aşağıdakı elanınız yoxlama müddətində digər istifadəçilərə görünmür. Elan silinməyib.`],
    rows: [["Elan", title]],
    reason: { text: reason },
    after: ["Elanı düzəldib bu məktuba qısa izah yazsanız, yenidən baxıb aça bilərik."],
    cta: { label: "Elanı redaktə et", url: `${siteUrl()}/activity/${id}/edit` },
    from: "moderation",
  }),

  activityRestored: (name: string, title: string, id: number): Letter => ({
    subject: `Elanınız yenidən görünür: ${title}`,
    tone: "ok",
    label: "Moderasiya",
    title: "Elanınız yenidən görünür",
    intro: [`Salam, ${name}. Elanınıza yenidən baxdıq: o, artıq bütün istifadəçilərə görünür və insanlar yenə qoşula bilər.`],
    rows: [["Elan", title]],
    after: ["Anlayışınız üçün təşəkkür edirik."],
    cta: { label: "Elana bax", url: `${siteUrl()}/activity/${id}` },
    from: "moderation",
  }),

  activityDeleted: (name: string, title: string, reason: string): Letter => ({
    subject: `Elanınız silindi: ${title}`,
    tone: "bad",
    label: "Moderasiya",
    title: "Elanınız silindi",
    intro: [`Salam, ${name}. Aşağıdakı elanınız qaydalara uyğun olmadığı üçün moderatorlar tərəfindən silindi. Elana qoşulmuş iştirakçılar da artıq onu görmür.`],
    rows: [["Elan", title]],
    reason: { text: reason },
    after: [APPEAL],
    cta: { label: "İstifadə qaydaları", url: `${siteUrl()}/qaydalar` },
    from: "moderation",
  }),

  /* --- Complaints about posts --- */

  reportReceived: (name: string, title: string, reason: string): Letter => ({
    subject: `Şikayətinizi aldıq: ${title}`,
    tone: "info",
    label: "Şikayət",
    title: "Şikayətinizi aldıq",
    intro: [`Salam, ${name}. Gənc+-ı təhlükəsiz saxlamağa kömək etdiyiniz üçün təşəkkür edirik. Şikayətiniz moderatorlara çatdı.`],
    rows: [
      ["Elan", title],
      ["Səbəb", reason],
    ],
    after: [
      "Elanı qaydalarımıza əsasən yoxlayacaq və nəticə barədə sizə ayrıca yazacağıq. Şikayət edənin adı elanın sahibinə heç vaxt bildirilmir.",
      "Təcili təhlükə varsa, dərhal 112-yə zəng edin.",
    ],
  }),

  reportActioned: (name: string, title: string, action: "hidden" | "deleted"): Letter => ({
    subject: `Şikayətiniz əsasında tədbir görüldü: ${title}`,
    tone: "ok",
    label: "Şikayət nəticəsi",
    title: "Şikayətiniz əsasında tədbir görüldü",
    intro: [
      `Salam, ${name}. Göndərdiyiniz şikayətə baxdıq və elanın qaydalarımıza uyğun olmadığını təsdiqlədik.`,
    ],
    rows: [
      ["Elan", title],
      ["Nəticə", action === "deleted" ? "Elan platformadan silindi" : "Elan gizlədildi, artıq görünmür"],
    ],
    after: ["Diqqətiniz üçün təşəkkür edirik. Məhz belə şikayətlər icmanı hamı üçün rahat saxlayır."],
    from: "moderation",
  }),

  reportDismissed: (name: string, title: string): Letter => ({
    subject: `Şikayətinizə baxıldı: ${title}`,
    tone: "info",
    label: "Şikayət nəticəsi",
    title: "Şikayətinizə baxıldı",
    intro: [
      `Salam, ${name}. Göndərdiyiniz şikayətə görə elanı diqqətlə yoxladıq, lakin qaydalarımızın pozulduğunu aşkar etmədik. Elan saytda qalır.`,
    ],
    rows: [["Elan", title]],
    after: ["Əlavə məlumatınız varsa (məsələn, ekran görüntüsü və ya yazışma), bu məktuba cavab yazın, yenidən baxaq."],
    from: "moderation",
  }),

  reportToTeam: (r: {
    activityId: number;
    title: string;
    reason: string;
    note: string;
    reporter: string;
    owner: string;
    open: number;
  }): Letter => ({
    subject: `Yeni şikayət: ${r.title}`,
    tone: "bad",
    label: "Yeni şikayət",
    title: `“${r.title}” elanından şikayət`,
    rows: [
      ["Səbəb", r.reason],
      ["Şikayət edən", r.reporter],
      ["Elanın sahibi", r.owner],
      ["Açıq şikayət sayı", String(r.open)],
      ["Vaxt", when()],
    ],
    quote: r.note ? { label: "Şikayətçinin qeydi", text: r.note } : undefined,
    cta: { label: "Şikayətlərə bax", url: `${siteUrl()}/admin/reports` },
    note: `Elan: ${siteUrl()}/activity/${r.activityId}`,
    audience: "team",
  }),

  /* --- Contact form --- */

  contactToTeam: (m: { id: number; name: string; email: string; topic: string; message: string; member: boolean }): Letter => ({
    subject: `Müraciət #${m.id} · ${m.topic} · ${m.name}`,
    tone: m.topic === "Şikayət" ? "bad" : m.topic === "Texniki problem" ? "warn" : "brand",
    label: `Müraciət #${m.id}`,
    title: `${m.topic}: ${m.name}`,
    rows: [
      ["Kimdən", m.name],
      ["Email", m.email],
      ["Mövzu", m.topic],
      ["Hesab", m.member ? "Qeydiyyatlı üzv" : "Qonaq (hesabsız)"],
      ["Vaxt", when()],
    ],
    quote: { label: "Mesaj", text: m.message },
    cta: { label: "Paneldə cavabla", url: `${siteUrl()}/admin/messages` },
    note: `Bu məktuba birbaşa cavab yazsanız, cavab ${m.email} ünvanına gedəcək. Paneldən cavab versəniz, müraciət “cavablanmış” kimi qeyd olunur.`,
    audience: "team",
  }),

  contactReceived: (m: { id: number; name: string; topic: string; message: string }): Letter => ({
    subject: `Müraciətinizi aldıq · #${m.id}`,
    tone: "ok",
    label: `Müraciət #${m.id}`,
    title: "Müraciətinizi aldıq",
    intro: [
      `Salam, ${m.name}. Gənc+ komandasına yazdığınız üçün təşəkkür edirik. Müraciətinizi oxuyub cavabı bu email ünvanına göndərəcəyik.`,
    ],
    rows: [
      ["Müraciət nömrəsi", `#${m.id}`],
      ["Mövzu", m.topic],
      ["Cavab müddəti", m.topic === "Şikayət" ? "Şikayətlərə prioritetlə baxılır" : "Adətən 1-2 iş günü"],
    ],
    quote: { label: "Sizin mesajınız", text: m.message },
    after:
      m.topic === "Şikayət"
        ? ["Şikayət konkret elan və ya istifadəçi barədədirsə, onun linkini və varsa ekran görüntüsünü bu məktuba cavab olaraq göndərin."]
        : ["Əlavə etmək istədiyiniz bir şey varsa, sadəcə bu məktuba cavab yazın."],
  }),

  contactReply: (m: { id: number; name: string; topic: string; message: string; reply: string }): Letter => ({
    subject: `Re: ${m.topic} · #${m.id}`,
    tone: "brand",
    label: `Müraciət #${m.id} · Cavab`,
    title: "Müraciətinizə cavab",
    intro: [`Salam, ${m.name}.`, ...m.reply.split(/\n{2,}/)],
    quote: { label: "Sizin müraciətiniz", text: m.message },
    note: "Əlavə sualınız varsa, bu məktuba cavab yazın.",
  }),

  /* --- Admin tools --- */

  test: (by: string): Letter => ({
    subject: "Gənc+ · test məktubu",
    tone: "ok",
    label: "Test",
    title: "Məktublar işləyir",
    intro: [
      plainMail()
        ? "Bu məktubu aldınızsa, Gənc+ saytının mail ayarları düzgündür. İstifadəçilərə bildirişlər dizaynsız, sadə mətn kimi gedir (MAIL_FORMAT=text)."
        : "Bu məktubu aldınızsa, Gənc+ saytının mail ayarları düzgündür: istifadəçilərə gedən bütün bildirişlər bu dizaynla çatacaq.",
    ],
    rows: [
      ["Göndərən", by],
      ["Server", mailRoute()],
      ["Vaxt", when()],
    ],
    cta: { label: "Məktublar jurnalı", url: `${siteUrl()}/admin/emails` },
    audience: "team",
  }),
};
