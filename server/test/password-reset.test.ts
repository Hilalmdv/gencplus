import { beforeAll, describe, expect, it } from "vitest";
import { boot, email, mailsTo, query, waitForMail } from "./helpers.js";

let t: Awaited<ReturnType<typeof boot>>;
beforeAll(async () => {
  t = await boot();
});

// Each test asks from its own address, so the per-IP limit of the endpoint does not mix tests up.
let ipCounter = 0;
const fromIp = () => `10.0.0.${++ipCounter}`;

async function forgot(address: string, ip = fromIp()) {
  return t.http().post("/api/auth/forgot").set("X-Forwarded-For", ip).send({ email: address });
}

/** The link from the newest reset letter to this address. */
async function linkFor(address: string) {
  const mail = await waitForMail((m) => m.to === address && m.subject === "Şifrənizi yeniləyin");
  const match = /sifre-yenile\?token=([A-Za-z0-9_-]+)/.exec(mail.text);
  expect(match, mail.text).toBeTruthy();
  return { token: match![1], mail };
}

describe("asking for a reset link", () => {
  it("validates the email", async () => {
    const res = await forgot("not-an-email");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Email düzgün deyil");
  });

  it("sends a letter with a one-time link to an existing account", async () => {
    const u = await t.register("Leyla");
    const res = await forgot(u.email.toUpperCase());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, minutes: 30 });
    const { token, mail } = await linkFor(u.email);
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(mail.text).toContain("https://genc.test/sifre-yenile?token=");
    expect(mail.html).toContain(`https://genc.test/sifre-yenile?token=${token}`);
    expect(mail.text).toContain("30 dəqiqə");
  });

  it("answers exactly the same for an unknown email, and sends nothing", async () => {
    const ghost = email("ghost");
    const res = await forgot(ghost);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, minutes: 30 });
    expect(await mailsTo(ghost)).toHaveLength(0);
  });

  it("sends nothing to a blocked account", async () => {
    const u = await t.register();
    await query("UPDATE users SET blocked_at = now() WHERE id = $1", [u.user.id]);
    expect((await forgot(u.email)).status).toBe(200);
    expect((await mailsTo(u.email)).filter((m) => m.subject === "Şifrənizi yeniləyin")).toHaveLength(0);
  });

  it("stores only a hash of the token, and the admin log never shows the link", async () => {
    const u = await t.register();
    await forgot(u.email);
    const { token } = await linkFor(u.email);
    const rows = await query("SELECT token_hash FROM password_resets WHERE user_id = $1", [u.user.id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).not.toContain(token);
    expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
    await new Promise((r) => setTimeout(r, 200));
    const [logged] = await query("SELECT body, html FROM emails WHERE to_email = $1 AND subject = 'Şifrənizi yeniləyin'", [u.email]);
    expect(logged.body).not.toContain(token);
    expect(logged.html).not.toContain(token);
    expect(logged.body).toContain("••••••");
  });

  it("at most 3 letters per address in 15 minutes; extra requests get the same answer", async () => {
    const u = await t.register();
    for (let i = 0; i < 5; i++) expect((await forgot(u.email)).body).toEqual({ ok: true, minutes: 30 });
    const letters = (await mailsTo(u.email, 500)).filter((m) => m.subject === "Şifrənizi yeniləyin");
    expect(letters).toHaveLength(3);
  });

  it("one network may ask 10 times an hour", async () => {
    const ip = "10.9.9.9";
    for (let i = 0; i < 10; i++) expect((await forgot(email("flood"), ip)).status).toBe(200);
    const over = await forgot(email("flood"), ip);
    expect(over.status).toBe(429);
    // Another network is unaffected.
    expect((await forgot(email("calm"))).status).toBe(200);
  });
});

describe("using the link", () => {
  it("shows whose password it is, masked", async () => {
    const u = await t.register();
    await forgot(u.email);
    const { token } = await linkFor(u.email);
    const res = await t.http().get(`/api/auth/reset/${token}`);
    expect(res.status).toBe(200);
    const [name, domain] = u.email.split("@");
    expect(res.body.email).toBe(`${name.slice(0, 2)}•••@${domain}`);
    expect(new Date(res.body.expiresAt).getTime()).toBeGreaterThan(Date.now() + 25 * 60_000);
  });

  it("rejects made-up tokens", async () => {
    const res = await t.http().get(`/api/auth/reset/${"x".repeat(43)}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/etibarsızdır/);
    expect((await t.http().get("/api/auth/reset/short")).status).toBe(400);
  });

  it("sets a new password, signs in, voids old sessions and confirms by mail", async () => {
    const u = await t.register("Aysel");
    await forgot(u.email);
    const { token } = await linkFor(u.email);

    const same = await t.http().post("/api/auth/reset").send({ token, password: u.password });
    expect(same.status).toBe(400);
    expect(same.body.error).toBe("Yeni şifrə köhnəsi ilə eyni olmamalıdır");

    const short = await t.http().post("/api/auth/reset").send({ token, password: "123" });
    expect(short.status).toBe(400);

    const res = await t.http().post("/api/auth/reset").send({ token, password: "brand-new-9" });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: u.user.id, email: u.email });
    expect((await t.http().get("/api/me").set(t.auth(res.body.token))).status).toBe(200);

    // The session from before the reset is gone.
    expect((await t.http().get("/api/me").set(t.auth(u.token))).status).toBe(401);
    expect((await t.login(u.email, u.password)).status).toBe(401);
    expect((await t.login(u.email, "brand-new-9")).status).toBe(200);
    await waitForMail((m) => m.to === u.email && m.subject === "Şifrəniz dəyişdirildi");
  });

  it("works only once", async () => {
    const u = await t.register();
    await forgot(u.email);
    const { token } = await linkFor(u.email);
    expect((await t.http().post("/api/auth/reset").send({ token, password: "first-new-1" })).status).toBe(200);
    const again = await t.http().post("/api/auth/reset").send({ token, password: "second-new-2" });
    expect(again.status).toBe(410);
    expect((await t.http().get(`/api/auth/reset/${token}`)).status).toBe(410);
  });

  it("only the newest link works", async () => {
    const u = await t.register();
    await forgot(u.email);
    const first = (await linkFor(u.email)).token;
    await forgot(u.email);
    await waitForMail((m) => m.to === u.email && m.subject === "Şifrənizi yeniləyin" && !m.text.includes(first));
    const second = (await t.http().get(`/api/auth/reset/${first}`));
    expect(second.status).toBe(410);
    const letters = (await mailsTo(u.email)).filter((m) => m.subject === "Şifrənizi yeniləyin");
    const newest = /token=([A-Za-z0-9_-]+)/.exec(letters.at(-1)!.text)![1];
    expect((await t.http().get(`/api/auth/reset/${newest}`)).status).toBe(200);
  });

  it("expires after 30 minutes", async () => {
    const u = await t.register();
    await forgot(u.email);
    const { token } = await linkFor(u.email);
    await query("UPDATE password_resets SET expires_at = now() - interval '1 second' WHERE user_id = $1", [u.user.id]);
    const res = await t.http().post("/api/auth/reset").send({ token, password: "too-late-1" });
    expect(res.status).toBe(410);
    expect(res.body.error).toBe("Linkin vaxtı bitib. Yeni link istəyin.");
  });

  it("stops working if the account is blocked meanwhile", async () => {
    const u = await t.register();
    await forgot(u.email);
    const { token } = await linkFor(u.email);
    await query("UPDATE users SET blocked_at = now() WHERE id = $1", [u.user.id]);
    expect((await t.http().post("/api/auth/reset").send({ token, password: "new-pass-1" })).status).toBe(400);
  });

  it("clears the sign-in lockout of that address", async () => {
    const u = await t.register();
    for (let i = 0; i < 8; i++) await t.login(u.email, "bad-pass");
    expect((await t.login(u.email, u.password)).status).toBe(429);
    await forgot(u.email);
    const { token } = await linkFor(u.email);
    await t.http().post("/api/auth/reset").send({ token, password: "fresh-pass-1" }).expect(200);
    expect((await t.login(u.email, "fresh-pass-1")).status).toBe(200);
  });
});
