import { beforeAll, describe, expect, it } from "vitest";
import { boot, email, mailsTo, query, waitForMail, TEAM } from "./helpers.js";

let t: Awaited<ReturnType<typeof boot>>;
beforeAll(async () => {
  t = await boot();
});

let ip = 0;
const message = (over: Record<string, unknown> = {}) => ({
  name: "Qonaq Səbinə",
  email: email("guest"),
  topic: "Ümumi sual",
  message: "Salam! Komanda ilə necə əlaqə saxlaya bilərəm?",
  website: "",
  ...over,
});
const send = (body: Record<string, unknown>, from = `10.1.0.${++ip}`, token?: string) => {
  const req = t.http().post("/api/contact").set("X-Forwarded-For", from);
  if (token) req.set(t.auth(token));
  return req.send(body);
};

describe("contact form", () => {
  it.each([
    [{ name: "A" }, "Adınızı yazın"],
    [{ email: "nope" }, "Email düzgün deyil"],
    [{ topic: "Reklam" }, null],
    [{ message: "qısa" }, "Mesaj ən azı 10 simvol olmalıdır"],
    [{ message: "x".repeat(2001) }, null],
  ])("validates %#", async (over, error) => {
    const res = await send(message(over));
    expect(res.status).toBe(400);
    if (error) expect(res.body.error).toBe(error);
  });

  it("stores the message, alerts the team (reply goes to the sender) and confirms to the sender", async () => {
    const body = message({ topic: "Şikayət", message: "Elanın təşkilatçısı gəlmədi, zəhmət olmasa baxın." });
    const res = await send(body);
    expect(res.status).toBe(201);
    const [row] = await query("SELECT * FROM contact_messages WHERE email = $1", [body.email]);
    expect(row).toMatchObject({ name: "Qonaq Səbinə", topic: "Şikayət", status: "new", user_id: null });

    const toTeam = await waitForMail((m) => m.to === TEAM && m.text.includes(body.email as string));
    expect(toTeam.replyTo).toBe(body.email);
    expect(toTeam.text).toContain("Elanın təşkilatçısı gəlmədi");
    const confirm = await waitForMail((m) => m.to === body.email);
    expect(confirm.text).toContain("Elanın təşkilatçısı gəlmədi");
    expect(confirm.replyTo).toBe(TEAM);
  });

  it("links the message to the member when signed in", async () => {
    const u = await t.register("Üzv Kamran");
    const body = message({ email: u.email });
    await send(body, undefined, u.token).then((r) => expect(r.status).toBe(201));
    const [row] = await query("SELECT user_id FROM contact_messages WHERE email = $1", [u.email]);
    expect(row.user_id).toBe(u.user.id);
  });

  it("quietly drops messages from bots that fill the hidden field", async () => {
    const body = message({ website: "http://spam.example" });
    const res = await send(body);
    expect(res.status).toBe(201);
    expect(await query("SELECT 1 FROM contact_messages WHERE email = $1", [body.email])).toHaveLength(0);
    expect(await mailsTo(body.email as string)).toHaveLength(0);
  });

  it("allows 5 messages an hour from one network", async () => {
    const from = "10.2.2.2";
    for (let i = 0; i < 5; i++) expect((await send(message(), from)).status).toBe(201);
    const res = await send(message(), from);
    expect(res.status).toBe(429);
    expect((await send(message(), "10.2.2.3")).status).toBe(201);
  });

  it("escapes what visitors write in the HTML letters", async () => {
    const body = message({ name: "<b>Hacker</b>", message: `<script>alert("x")</script> <img src=x onerror=alert(1)>` });
    await send(body).then((r) => expect(r.status).toBe(201));
    for (const to of [TEAM, body.email as string]) {
      const mail = await waitForMail((m) => m.to === to && m.text.includes("alert"));
      expect(mail.html).not.toContain("<script>");
      expect(mail.html).not.toContain("<img src=x");
      expect(mail.html).not.toContain("<b>Hacker</b>");
      expect(mail.html).toContain("&lt;script&gt;");
    }
  });
});
