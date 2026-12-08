import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// With both relay settings, letters go over HTTPS to the Apps Script web app instead of SMTP.
process.env.MAIL_RELAY_URL = "https://script.google.test/macros/s/abc/exec";
process.env.MAIL_RELAY_SECRET = "relay-secret-for-tests";

type Mail = typeof import("../src/mail.js");
let mail: Mail;
let query: typeof import("../src/db.js").query;

beforeAll(async () => {
  const db = await import("../src/db.js");
  await db.migrate();
  query = db.query;
  mail = await import("../src/mail.js");
});

type Sent = { url: string; init: RequestInit; body: Record<string, string> };
let sent: Sent[] = [];
const relayAnswers = (answer: () => Response | Promise<Response>) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, init, body: JSON.parse(init.body as string) });
      return answer();
    }),
  );
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const logged = async (to: string) => (await query("SELECT status, error, body FROM emails WHERE to_email = $1", [to]))[0];

beforeEach(() => {
  sent = [];
  vi.unstubAllGlobals();
});

describe("mail relay (Apps Script over HTTPS)", () => {
  it("is used instead of SMTP and counts as configured", () => {
    expect(mail.mailConfigured()).toBe(true);
    expect(mail.mailRoute()).toBe("Google Apps Script (HTTPS)");
  });

  it("posts the letter with the secret, sender name and reply address", async () => {
    relayAnswers(() => json({ ok: true, left: 99 }));
    const to = "relay.ok@test.invalid";
    expect(await mail.sendMail(to, mail.letters.welcome("Aysel", to))).toBe("sent");

    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(process.env.MAIL_RELAY_URL);
    expect(sent[0].init).toMatchObject({ method: "POST", redirect: "follow", headers: { "Content-Type": "application/json" } });
    expect(sent[0].body).toMatchObject({
      secret: "relay-secret-for-tests",
      to,
      name: "Gənc+",
      replyTo: "team@test.invalid",
      subject: "Xoş gəldiniz, Aysel!",
    });
    expect(sent[0].body.text).toContain("Xoş gəldiniz, Aysel!");
    expect(sent[0].body.html).toMatch(/^<!doctype html>/);
    expect(await logged(to)).toMatchObject({ status: "sent", error: "" });
  });

  it("honours a custom reply address", async () => {
    relayAnswers(() => json({ ok: true }));
    await mail.sendMail("relay.reply@test.invalid", mail.letters.test("A"), { replyTo: "guest@test.invalid" });
    expect(sent[0].body.replyTo).toBe("guest@test.invalid");
  });

  it("keeps reset links out of the log, but sends them", async () => {
    relayAnswers(() => json({ ok: true }));
    const to = "relay.secret@test.invalid";
    await mail.sendMail(to, mail.letters.passwordReset("A", to, "https://genc.test/sifre-yenile?token=TOKEN_ABC", 30), { secret: "TOKEN_ABC" });
    expect(sent[0].body.text).toContain("TOKEN_ABC");
    expect((await logged(to)).body).not.toContain("TOKEN_ABC");
  });

  it.each([
    ["a refusal", () => json({ ok: false, error: "Forbidden" }), "Mail relay: Forbidden"],
    ["a Google sign-in page", () => new Response("<html>Sign in</html>", { status: 200 }), "Mail relay did not answer with JSON (HTTP 200)"],
    ["a server error", () => json({}, 500), "Mail relay: HTTP 500"],
    [
      "no connection",
      () => {
        throw new TypeError("fetch failed");
      },
      "fetch failed",
    ],
  ])("records %s as a failure without throwing", async (_, answer, error) => {
    relayAnswers(answer);
    const to = `relay.fail.${Math.random().toString(36).slice(2)}@test.invalid`;
    expect(await mail.sendMail(to, mail.letters.test("A"))).toBe("failed");
    expect(await logged(to)).toMatchObject({ status: "failed", error });
  });

  describe("MAIL_FORMAT=text", () => {
    beforeEach(() => {
      process.env.MAIL_FORMAT = "text";
      process.env.SITE_URL = "https://genc.vercel.test";
      return () => {
        delete process.env.MAIL_FORMAT;
        delete process.env.SITE_URL;
      };
    });

    it("sends members plain text without HTML or site links, and logs what was sent", async () => {
      relayAnswers(() => json({ ok: true }));
      const to = "plain.welcome@test.invalid";
      expect(await mail.sendMail(to, mail.letters.welcome("Aysel", to))).toBe("sent");
      expect(sent[0].body.html).toBe("");
      expect(sent[0].body.text).toContain("Xoş gəldiniz, Aysel!");
      expect(sent[0].body.text).not.toMatch(/https?:\/\//);
      expect(await query("SELECT html FROM emails WHERE to_email = $1", [to])).toEqual([{ html: "" }]);
    });

    it("keeps the link a letter cannot work without", async () => {
      relayAnswers(() => json({ ok: true }));
      const url = "https://genc.vercel.test/sifre-yenile?token=T";
      await mail.sendMail("plain.reset@test.invalid", mail.letters.passwordReset("A", "plain.reset@test.invalid", url, 30));
      expect(sent[0].body.html).toBe("");
      expect(sent[0].body.text).toContain(url);
    });

    it("leaves letters to the team as they were", async () => {
      relayAnswers(() => json({ ok: true }));
      const letter = mail.letters.contactToTeam({ id: 1, name: "A", email: "a@test.invalid", topic: "Ümumi sual", message: "Salam, sual var.", member: false });
      await mail.sendMail("team.copy@test.invalid", letter);
      expect(sent[0].body.html).toMatch(/^<!doctype html>/);
      expect(sent[0].body.text).toContain("https://genc.vercel.test/admin/messages");
    });
  });

  it("names the route in the admin's test letter", () => {
    expect(mail.letters.test("Admin").rows).toContainEqual(["Server", "Google Apps Script (HTTPS)"]);
  });
});
