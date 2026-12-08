import { beforeAll, describe, expect, it } from "vitest";
import { likePattern, migrate, query } from "../src/db.js";
import { bakuDayStart, BAKU_OFFSET_MS } from "../src/constants.js";
import { ensureCategories, makeKey } from "../src/categories.js";
import { letters, sendMail, siteUrl, teamAddress, type Letter } from "../src/mail.js";
import { outbox, TEAM } from "./helpers.js";

beforeAll(async () => {
  await migrate();
  await ensureCategories();
});

describe("likePattern", () => {
  it.each([
    ["futbol", "%futbol%"],
    ["50%", "%50\\%%"],
    ["a_b", "%a\\_b%"],
    ["c:\\path", "%c:\\\\path%"],
    ["", "%%"],
  ])("%j → %j", (input, expected) => expect(likePattern(input)).toBe(expected));

  it("matches the text literally in the database", async () => {
    const hit = async (value: string, search: string) =>
      (await query("SELECT $1::text ILIKE $2 AS ok", [value, likePattern(search)]))[0].ok as boolean;
    expect(await hit("Endirim 50% bu gün", "50%")).toBe(true);
    expect(await hit("Endirim 500 manat", "50%")).toBe(false);
    expect(await hit("snake_case", "_")).toBe(true);
    expect(await hit("heç nə", "_")).toBe(false);
    expect(await hit("C:\\data", "\\")).toBe(true);
    expect(await hit("FUTBOL axşamı", "futbol")).toBe(true);
  });
});

describe("bakuDayStart (UTC+4, no DST)", () => {
  const at = (iso: string) => new Date(iso).getTime();

  it("is 20:00 UTC of the previous UTC day", () => {
    expect(bakuDayStart(0, at("2026-12-07T10:00:00Z")).toISOString()).toBe("2026-12-06T20:00:00.000Z");
  });

  it("switches day at Baku midnight, not UTC midnight", () => {
    // 19:59 UTC = 23:59 in Baku → still 7 December there.
    expect(bakuDayStart(0, at("2026-12-07T19:59:59Z")).toISOString()).toBe("2026-12-06T20:00:00.000Z");
    // 20:00 UTC = 00:00 on 8 December in Baku.
    expect(bakuDayStart(0, at("2026-12-07T20:00:00Z")).toISOString()).toBe("2026-12-07T20:00:00.000Z");
    // 01:00 UTC = 05:00 Baku, same Baku day as UTC.
    expect(bakuDayStart(0, at("2026-12-08T01:00:00Z")).toISOString()).toBe("2026-12-07T20:00:00.000Z");
  });

  it("moves whole days with the offset, also across months, years and summer", () => {
    const now = at("2026-12-31T21:00:00Z"); // 01:00 on 1 January 2027 in Baku
    expect(bakuDayStart(0, now).toISOString()).toBe("2026-12-31T20:00:00.000Z");
    expect(bakuDayStart(1, now).toISOString()).toBe("2027-01-01T20:00:00.000Z");
    expect(bakuDayStart(-1, now).toISOString()).toBe("2026-12-30T20:00:00.000Z");
    expect(bakuDayStart(7, at("2026-07-01T12:00:00Z")).toISOString()).toBe("2026-07-07T20:00:00.000Z");
  });

  it("defaults to now", () => {
    const start = bakuDayStart().getTime();
    expect(Date.now() - start).toBeGreaterThanOrEqual(0);
    expect(Date.now() - start).toBeLessThan(24 * 3600_000);
    expect((start + BAKU_OFFSET_MS) % (24 * 3600_000)).toBe(0);
  });
});

describe("makeKey", () => {
  it.each([
    ["Musiqi və konsert", "musiqi-ve-konsert"],
    ["Şahmat, Çay & Göz", "sahmat-cay-goz"],
    ["İNGİLİS DİLİ", "ingilis-dili"],
    ["Ölkə üzrə ışıq", "olke-uzre-isiq"],
    ["  --Yoqa--  ", "yoqa"],
    ["Café résumé", "cafe-resume"],
    ["3x3 basketbol", "k-3x3-basketbol"],
    ["!!!", "kateqoriya"],
    ["Çox uzun bir kateqoriya adı ki otuz simvolu keçir", "cox-uzun-bir-kateqoriya-adi-ki"],
  ])("%j → %j", async (label, key) => {
    const made = await makeKey(label);
    expect(made).toBe(key);
    expect(made).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(made.length).toBeLessThanOrEqual(30);
  });

  it("adds a number when the key is taken", async () => {
    const first = await makeKey("Sınaq");
    expect(first).toBe("sinaq");
    await query("INSERT INTO categories (key, label, short, color, color_dark) VALUES ($1, 'x', 'x', '#000', '#fff')", ["sinaq"]);
    await query("INSERT INTO categories (key, label, short, color, color_dark) VALUES ($1, 'x', 'x', '#000', '#fff')", ["sinaq-2"]);
    expect(await makeKey("Sınaq")).toBe("sinaq-3");
  });
});

describe("mail addresses", () => {
  it("site link has no trailing slash and falls back to the client origin", () => {
    const keep = { SITE_URL: process.env.SITE_URL, CLIENT_ORIGIN: process.env.CLIENT_ORIGIN };
    try {
      process.env.SITE_URL = "https://genc.test///";
      expect(siteUrl()).toBe("https://genc.test");
      process.env.SITE_URL = "";
      process.env.CLIENT_ORIGIN = " https://a.test/ ,https://b.test";
      expect(siteUrl()).toBe("https://a.test");
      process.env.CLIENT_ORIGIN = "";
      expect(siteUrl()).toBe("http://localhost:5173");
    } finally {
      Object.assign(process.env, keep);
    }
  });

  it("team inbox falls back from CONTACT_TO to the SMTP user to the admin", () => {
    const keep = { CONTACT_TO: process.env.CONTACT_TO, SMTP_USER: process.env.SMTP_USER };
    try {
      expect(teamAddress()).toBe(TEAM);
      process.env.CONTACT_TO = "";
      expect(teamAddress()).toBe(keep.SMTP_USER);
      process.env.SMTP_USER = "";
      expect(teamAddress()).toBe(process.env.ADMIN_EMAIL);
    } finally {
      Object.assign(process.env, keep);
    }
  });
});

/* ---------- Every letter, with hostile input ---------- */

const EVIL = `<script>alert("x")</script><img src=x onerror=alert(1)>&'`;
const name = `Ayan ${EVIL}`;
const title = `Futbol ${EVIL}`;
const reason = `Spam ${EVIL}\nikinci sətir`;

const all: [string, Letter][] = [
  ["welcome", letters.welcome(name, "a@test.invalid")],
  ["passwordReset", letters.passwordReset(name, "a@test.invalid", "https://genc.test/sifre-yenile?token=SECRET123", 30)],
  ["passwordChanged", letters.passwordChanged(name, "a@test.invalid")],
  ["accountClosed", letters.accountClosed(name)],
  ["userBlocked", letters.userBlocked(name, "a@test.invalid", reason)],
  ["userUnblocked", letters.userUnblocked(name)],
  ["userDeleted", letters.userDeleted(name, reason)],
  ["activityHidden", letters.activityHidden(name, title, 7, reason)],
  ["activityRestored", letters.activityRestored(name, title, 7)],
  ["activityDeleted", letters.activityDeleted(name, title, reason)],
  ["reportReceived", letters.reportReceived(name, title, reason)],
  ["reportActioned (hidden)", letters.reportActioned(name, title, "hidden")],
  ["reportActioned (deleted)", letters.reportActioned(name, title, "deleted")],
  ["reportDismissed", letters.reportDismissed(name, title)],
  [
    "reportToTeam",
    letters.reportToTeam({ activityId: 7, title, reason, note: `Qeyd ${EVIL}`, reporter: name, owner: name, open: 2 }),
  ],
  ["contactToTeam", letters.contactToTeam({ id: 3, name, email: "a@test.invalid", topic: "Şikayət", message: `Mesaj ${EVIL}`, member: true })],
  ["contactReceived", letters.contactReceived({ id: 3, name, topic: "Ümumi sual", message: `Mesaj ${EVIL}` })],
  ["contactReply", letters.contactReply({ id: 3, name, topic: "Ümumi sual", message: `Mesaj ${EVIL}`, reply: `Birinci\n\nİkinci ${EVIL}` })],
  ["test", letters.test(name)],
];

describe("letters", () => {
  it.each(all)("%s renders safely as HTML and as plain text", async (_, letter) => {
    const to = `letter.${Math.random().toString(36).slice(2)}@test.invalid`;
    expect(await sendMail(to, letter)).toBe("sent");
    const mail = outbox().find((m) => m.to === to)!;

    expect(mail.subject).toBe(letter.subject);
    expect(mail.from).toBe(process.env.MAIL_FROM);
    expect(mail.replyTo).toBe(TEAM);

    // Nothing anyone typed becomes markup.
    expect(mail.html).not.toMatch(/<script/i);
    expect(mail.html).not.toMatch(/<img/i);
    expect(mail.html).not.toMatch(/onerror=alert\(1\)>/);
    expect(mail.html).toContain("&lt;script&gt;");
    expect(mail.html.startsWith("<!doctype html>")).toBe(true);
    // No hidden text (filters treat it as a spam sign) and no links to a developer's machine.
    expect(mail.html).not.toMatch(/display:\s*none|opacity:\s*0|&#8203;|color:\s*transparent/);
    expect(mail.html + mail.text).not.toContain("localhost");
    expect(mail.html).toContain(`<title>${letter.subject.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")}</title>`);

    // The plain text keeps the words as written.
    expect(mail.text.startsWith(letter.title)).toBe(true);
    if (letter.cta) {
      expect(mail.text).toContain(`${letter.cta.label}: ${letter.cta.url}`);
      expect(mail.html).toContain(`href="${letter.cta.url}"`);
    }
    if (letter.reason) expect(mail.html).toContain("ikinci sətir".replace(/</g, "&lt;"));
    if (letter.reason?.text.includes("\n")) expect(mail.html).toMatch(/Spam .*<br>ikinci sətir/s);

    // Members get a signature and the member footer; the team gets neither.
    if (letter.audience === "team") {
      expect(mail.text).not.toContain("Hörmətlə,");
      expect(mail.html).toContain("https://genc.test/admin");
    } else {
      const signer = letter.from === "moderation" ? "Gənc+ moderasiya komandası" : "Gənc+ komandası";
      expect(mail.text.endsWith(`Hörmətlə,\n${signer}`)).toBe(true);
      expect(mail.html).toContain(signer);
      expect(mail.html).toContain("https://genc.test/qaydalar");
    }
  });

  it("subjects are the ones members and admins search for", () => {
    const subjects = Object.fromEntries(all.map(([k, l]) => [k, l.subject]));
    expect(subjects).toMatchObject({
      passwordReset: "Şifrənizi yeniləyin",
      passwordChanged: "Şifrəniz dəyişdirildi",
      accountClosed: "Gənc+ hesabınız bağlandı",
      userBlocked: "Gənc+ hesabınız bloklandı",
      userUnblocked: "Gənc+ hesabınız yenidən aktivdir",
      userDeleted: "Gənc+ hesabınız silindi",
      activityHidden: `Elanınız gizlədildi: ${title}`,
      activityRestored: `Elanınız yenidən görünür: ${title}`,
      activityDeleted: `Elanınız silindi: ${title}`,
      reportReceived: `Şikayətinizi aldıq: ${title}`,
      "reportActioned (hidden)": `Şikayətiniz əsasında tədbir görüldü: ${title}`,
      reportDismissed: `Şikayətinizə baxıldı: ${title}`,
      reportToTeam: `Yeni şikayət: ${title}`,
      contactToTeam: `Müraciət #3 · Şikayət · ${name}`,
      contactReceived: "Müraciətinizi aldıq · #3",
      contactReply: "Re: Ümumi sual · #3",
      test: "Gənc+ · test məktubu",
    });
  });

  it("varies by what happened", () => {
    const [hidden, deleted] = [letters.reportActioned("A", "T", "hidden"), letters.reportActioned("A", "T", "deleted")];
    expect(hidden.rows).toContainEqual(["Nəticə", "Elan gizlədildi, artıq görünmür"]);
    expect(deleted.rows).toContainEqual(["Nəticə", "Elan platformadan silindi"]);

    const team = (topic: string) => letters.contactToTeam({ id: 1, name: "A", email: "a@x", topic, message: "m", member: false }).tone;
    expect([team("Şikayət"), team("Texniki problem"), team("Ümumi sual")]).toEqual(["bad", "warn", "brand"]);
    expect(letters.contactToTeam({ id: 1, name: "A", email: "a@x", topic: "x", message: "m", member: false }).rows).toContainEqual([
      "Hesab",
      "Qonaq (hesabsız)",
    ]);

    const received = (topic: string) => letters.contactReceived({ id: 1, name: "A", topic, message: "m" });
    expect(received("Şikayət").rows).toContainEqual(["Cavab müddəti", "Şikayətlərə prioritetlə baxılır"]);
    expect(received("Təklif").rows).toContainEqual(["Cavab müddəti", "Adətən 1-2 iş günü"]);

    // A report without a note has no quote block; replies are split into paragraphs.
    expect(letters.reportToTeam({ activityId: 1, title: "T", reason: "r", note: "", reporter: "a", owner: "b", open: 1 }).quote).toBeUndefined();
    expect(letters.contactReply({ id: 1, name: "A", topic: "t", message: "m", reply: "Bir\n\n\nİki\nüç" }).intro).toEqual(["Salam, A.", "Bir", "İki\nüç"]);
  });

  it("keeps a secret out of the log admins read, but sends it to the recipient", async () => {
    const to = "secret.letter@test.invalid";
    const url = "https://genc.test/sifre-yenile?token=TopSecretToken_123";
    await sendMail(to, letters.passwordReset("A", to, url, 30), { secret: "TopSecretToken_123" });
    const sent = outbox().find((m) => m.to === to)!;
    expect(sent.text).toContain("TopSecretToken_123");
    expect(sent.html).toContain("TopSecretToken_123");
    const [row] = await query("SELECT body, html, status FROM emails WHERE to_email = $1", [to]);
    expect(row.status).toBe("sent");
    expect(row.body + row.html).not.toContain("TopSecretToken_123");
    expect(row.body).toContain("token=••••••");
  });

  it("the reset letter fits both versions: one link in the text, the button and its address in HTML", async () => {
    const to = "reset.wording@test.invalid";
    const url = "https://genc.test/sifre-yenile?token=Wording_1";
    await sendMail(to, letters.passwordReset("A", to, url, 30));
    const sent = outbox().find((m) => m.to === to)!;
    expect(sent.text.split(url)).toHaveLength(2);
    expect(sent.text).not.toMatch(/düymə/i);
    expect(sent.html).toContain("Düymə işləmirsə");
    expect(sent.html.split(`href="${url}"`)).toHaveLength(3);
  });

  it("the test letter says which form members get", () => {
    const intro = () => letters.test("A").intro!.join(" ");
    expect(intro()).toContain("bu dizaynla");
    process.env.MAIL_FORMAT = "text";
    try {
      expect(intro()).toContain("sadə mətn");
      expect(intro()).not.toContain("bu dizaynla");
    } finally {
      delete process.env.MAIL_FORMAT;
    }
  });

  it("records a failure instead of throwing, and honours replyTo", async () => {
    const to = "fail.letter@test.invalid";
    (globalThis as any).__smtpFail = true;
    try {
      expect(await sendMail(to, letters.test("A"), { replyTo: "x@test.invalid" })).toBe("failed");
    } finally {
      (globalThis as any).__smtpFail = false;
    }
    const [row] = await query("SELECT status, error, subject FROM emails WHERE to_email = $1", [to]);
    expect(row).toMatchObject({ status: "failed", error: "SMTP down (test)", subject: "Gənc+ · test məktubu" });

    const ok = "reply.letter@test.invalid";
    await sendMail(ok, letters.test("A"), { replyTo: "x@test.invalid" });
    expect(outbox().find((m) => m.to === ok)!.replyTo).toBe("x@test.invalid");
  });

  it("MAIL_FORMAT=text sends SMTP letters without an HTML part", async () => {
    process.env.MAIL_FORMAT = "text";
    try {
      const to = "plain.smtp@test.invalid";
      expect(await sendMail(to, letters.welcome("Aysel", to))).toBe("sent");
      const m = outbox().find((x) => x.to === to)!;
      expect(m.html).toBeUndefined();
      expect(m.text).toContain("Xoş gəldiniz, Aysel!");
      expect(m.text).not.toMatch(/https?:\/\//);
    } finally {
      delete process.env.MAIL_FORMAT;
    }
  });
});
