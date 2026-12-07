import { beforeAll, describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import { boot, email, mailsTo, outbox, query, waitForMail, ADMIN } from "./helpers.js";

let t: Awaited<ReturnType<typeof boot>>;
beforeAll(async () => {
  t = await boot();
});

describe("API basics", () => {
  it("health check answers", async () => {
    const res = await t.http().get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("unknown API routes give a JSON 404", async () => {
    const res = await t.http().get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Tapılmadı");
  });

  it("a malformed JSON body is a 400, not a server error", async () => {
    const res = await t.http().post("/api/auth/login").set("Content-Type", "application/json").send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body.error).toBeTruthy();
  });
});

describe("registration", () => {
  it("creates an account, returns a session and sends a welcome letter", async () => {
    const address = email("new");
    const res = await t.http().post("/api/auth/register").send({ name: "  Aysel  ", email: address.toUpperCase(), password: "secret123" });
    expect(res.status).toBe(201);
    expect(res.body.token).toMatch(/^ey/);
    expect(res.body.user).toMatchObject({ name: "Aysel", email: address, role: "user", city: "Bakı", interests: [] });
    // Nothing secret leaks out.
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);

    const [row] = await query("SELECT password_hash FROM users WHERE email = $1", [address]);
    expect(row.password_hash).not.toBe("secret123");
    expect(row.password_hash).toMatch(/^\$2[aby]\$/);

    const mail = await waitForMail((m) => m.to === address);
    expect(mail.subject).toContain("Aysel");
    expect(mail.text).toContain("Aysel");
    expect(mail.html).toContain("<html");
    expect(mail.replyTo).toBe("team@test.invalid");
  });

  it("refuses a second account with the same email, in any letter case", async () => {
    const { email: address } = await t.register();
    const res = await t.http().post("/api/auth/register").send({ name: "Other", email: address.toUpperCase(), password: "secret123" });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Bu email artıq qeydiyyatdan keçib");
  });

  it.each([
    [{ name: "A", email: "a@b.az", password: "secret123" }, "Ad ən azı 2 simvol olmalıdır"],
    [{ name: "Aysel", email: "not-an-email", password: "secret123" }, "Email düzgün deyil"],
    [{ name: "Aysel", email: "a@b.az", password: "123" }, "Şifrə ən azı 6 simvol olmalıdır"],
  ])("validates the form (%#)", async (body, message) => {
    const res = await t.http().post("/api/auth/register").send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
  });

  it("answers missing fields with an Azerbaijani message", async () => {
    const res = await t.http().post("/api/auth/register").send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Məlumat düzgün deyil/);
  });
});

describe("login", () => {
  it("signs in with the right password, in any letter case of the email", async () => {
    const u = await t.register();
    const res = await t.login(` ${u.email.toUpperCase()} `, u.password);
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(u.user.id);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const u = await t.register();
    const wrong = await t.login(u.email, "wrong-password");
    const unknown = await t.login(email("ghost"), "whatever1");
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error).toBe(unknown.body.error);
  });

  it("locks an email out after 8 failed attempts, even for the right password", async () => {
    const u = await t.register();
    for (let i = 0; i < 8; i++) expect((await t.login(u.email, "bad-pass")).status).toBe(401);
    const locked = await t.login(u.email, u.password);
    expect(locked.status).toBe(429);
    expect(locked.body.error).toMatch(/dəqiqə sonra/);
    // Other accounts from the same place are not affected.
    const other = await t.register();
    expect((await t.login(other.email, other.password)).status).toBe(200);
  });

  it("a successful login clears earlier failures", async () => {
    const u = await t.register();
    for (let i = 0; i < 7; i++) await t.login(u.email, "bad-pass");
    expect((await t.login(u.email, u.password)).status).toBe(200);
    for (let i = 0; i < 7; i++) await t.login(u.email, "bad-pass");
    expect((await t.login(u.email, u.password)).status).toBe(200);
  });

  it("a blocked member cannot sign in and is told why", async () => {
    const u = await t.register();
    await query("UPDATE users SET blocked_at = now(), block_reason = 'Spam elanlar' WHERE id = $1", [u.user.id]);
    const res = await t.login(u.email, u.password);
    expect(res.status).toBe(403);
    expect(res.body.error).toContain("Spam elanlar");
  });
});

describe("session and profile", () => {
  it("needs a valid token", async () => {
    expect((await t.http().get("/api/me")).status).toBe(401);
    expect((await t.http().get("/api/me").set("Authorization", "Bearer nonsense")).status).toBe(401);
    expect((await t.http().get("/api/me").set("Authorization", "Basic abc")).status).toBe(401);
  });

  it("returns the signed-in member", async () => {
    const u = await t.register("Murad");
    const res = await t.http().get("/api/me").set(t.auth(u.token));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: u.user.id, name: "Murad", email: u.email });
  });

  it("a deleted account's token stops working", async () => {
    const u = await t.register();
    await query("DELETE FROM users WHERE id = $1", [u.user.id]);
    const res = await t.http().get("/api/me").set(t.auth(u.token));
    expect(res.status).toBe(401);
  });

  it("a blocked account's token stops working", async () => {
    const u = await t.register();
    await query("UPDATE users SET blocked_at = now() WHERE id = $1", [u.user.id]);
    const res = await t.http().get("/api/me").set(t.auth(u.token));
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Hesabınız bloklanıb");
  });

  it("updates name, bio and interests; unknown and repeated interests are dropped", async () => {
    const u = await t.register();
    const res = await t
      .http()
      .patch("/api/me")
      .set(t.auth(u.token))
      .send({ name: " Nigar ", bio: "Şahmat sevirəm", interests: ["board", "board", "sport", "no-such-thing"] });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Nigar", bio: "Şahmat sevirəm", interests: ["board", "sport"] });
    // Partial update keeps the rest.
    const again = await t.http().patch("/api/me").set(t.auth(u.token)).send({ bio: "" });
    expect(again.body).toMatchObject({ name: "Nigar", bio: "", interests: ["board", "sport"] });
  });

  it("validates profile fields", async () => {
    const u = await t.register();
    expect((await t.http().patch("/api/me").set(t.auth(u.token)).send({ name: "X" })).status).toBe(400);
    expect((await t.http().patch("/api/me").set(t.auth(u.token)).send({ bio: "x".repeat(301) })).status).toBe(400);
  });
});

describe("changing the password", () => {
  it("checks the current password and the new one's length", async () => {
    const u = await t.register();
    const wrong = await t.http().post("/api/me/password").set(t.auth(u.token)).send({ current: "nope", next: "newpass123" });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe("Hazırkı şifrə yanlışdır");
    const short = await t.http().post("/api/me/password").set(t.auth(u.token)).send({ current: u.password, next: "123" });
    expect(short.status).toBe(400);
  });

  it("signs out other sessions at once, keeps this one, and sends a notice", async () => {
    const u = await t.register();
    // A second device signed in right away (same second as the change below).
    const other = (await t.login(u.email, u.password)).body.token;
    const res = await t.http().post("/api/me/password").set(t.auth(u.token)).send({ current: u.password, next: "newpass123" });
    expect(res.status).toBe(200);
    const fresh = res.body.token;

    expect((await t.http().get("/api/me").set(t.auth(u.token))).status).toBe(401);
    const otherRes = await t.http().get("/api/me").set(t.auth(other));
    expect(otherRes.status).toBe(401);
    expect(otherRes.body.error).toBe("Şifrə dəyişdirilib, yenidən daxil olun");
    expect((await t.http().get("/api/me").set(t.auth(fresh))).status).toBe(200);

    expect((await t.login(u.email, u.password)).status).toBe(401);
    expect((await t.login(u.email, "newpass123")).status).toBe(200);
    await waitForMail((m) => m.to === u.email && m.subject.includes("dəyişdirildi"));
  });
});

describe("sessions issued before session versions existed", () => {
  const legacy = (id: number, iat: number) => jwt.sign({ sub: String(id), iat }, "test-secret", { expiresIn: "30d" });

  it("still work when the password never changed", async () => {
    const u = await t.register();
    const res = await t.http().get("/api/me").set(t.auth(legacy(u.user.id, Math.floor(Date.now() / 1000) - 3600)));
    expect(res.status).toBe(200);
  });

  it("are void once the password changed after they were issued", async () => {
    const u = await t.register();
    await query("UPDATE users SET password_changed_at = now() WHERE id = $1", [u.user.id]);
    const res = await t.http().get("/api/me").set(t.auth(legacy(u.user.id, Math.floor(Date.now() / 1000) - 3600)));
    expect(res.status).toBe(401);
  });

  it("a token signed with another secret is refused", async () => {
    const u = await t.register();
    const forged = jwt.sign({ sub: String(u.user.id), v: 0 }, "guessed-secret");
    expect((await t.http().get("/api/me").set(t.auth(forged))).status).toBe(401);
  });
});

describe("closing an account", () => {
  it("needs the password", async () => {
    const u = await t.register();
    const res = await t.http().delete("/api/me").set(t.auth(u.token)).send({ password: "wrong" });
    expect(res.status).toBe(400);
  });

  it("removes the member with their posts and seats, and says goodbye", async () => {
    const u = await t.register("Rauf");
    const host = await t.register("Host");
    const own = await t.createActivity(u.token);
    const other = await t.createActivity(host.token);
    await t.http().post(`/api/activities/${other.id}/join`).set(t.auth(u.token)).expect(200);

    const res = await t.http().delete("/api/me").set(t.auth(u.token)).send({ password: u.password });
    expect(res.status).toBe(204);
    expect((await t.login(u.email, u.password)).status).toBe(401);
    expect((await t.http().get("/api/me").set(t.auth(u.token))).status).toBe(401);
    expect(await query("SELECT 1 FROM activities WHERE id = $1", [own.id])).toHaveLength(0);
    const seat = await t.http().get(`/api/activities/${other.id}`);
    expect(seat.body.joined).toBe(0);
    await waitForMail((m) => m.to === u.email && m.subject.includes("bağlandı"));
  });

  it("an admin cannot close their own account here", async () => {
    const token = await t.adminToken();
    const res = await t.http().delete("/api/me").set(t.auth(token)).send({ password: ADMIN.password });
    expect(res.status).toBe(400);
  });
});

describe("the admin account from the environment", () => {
  it("exists with the admin role", async () => {
    const res = await t.login(ADMIN.email, ADMIN.password);
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe("admin");
  });

  it("no letters reached an address that was not part of a test", async () => {
    await mailsTo("nobody");
    for (const m of outbox()) expect(m.to).toMatch(/@test\.invalid$/);
  });
});
