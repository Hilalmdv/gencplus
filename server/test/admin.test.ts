import { beforeAll, describe, expect, it } from "vitest";
import { boot, email, mailsTo, outbox, query, waitForMail, ADMIN, TEAM } from "./helpers.js";

let t: Awaited<ReturnType<typeof boot>>;
let admin: string;
let adminId: number;

beforeAll(async () => {
  t = await boot();
  admin = await t.adminToken();
  adminId = (await t.http().get("/api/me").set(t.auth(admin))).body.id;
});

const as = (token: string) => ({
  get: (path: string) => t.http().get(`/api${path}`).set(t.auth(token)),
  post: (path: string, body: object = {}) => t.http().post(`/api${path}`).set(t.auth(token)).send(body),
  put: (path: string, body: object = {}) => t.http().put(`/api${path}`).set(t.auth(token)).send(body),
  del: (path: string, body: object = {}) => t.http().delete(`/api${path}`).set(t.auth(token)).send(body),
});
const A = () => as(admin);
const lastLog = async () => (await A().get("/admin/log")).body[0];

describe("access", () => {
  const routes: [string, string][] = [
    ["get", "/admin/stats"],
    ["get", "/admin/users"],
    ["post", "/admin/users/1/block"],
    ["post", "/admin/users/1/unblock"],
    ["delete", "/admin/users/1"],
    ["get", "/admin/activities"],
    ["post", "/admin/activities/1/hide"],
    ["post", "/admin/activities/1/unhide"],
    ["delete", "/admin/activities/1"],
    ["get", "/admin/reports"],
    ["post", "/admin/reports/1/resolve"],
    ["get", "/admin/emails"],
    ["post", "/admin/emails/test"],
    ["get", "/admin/log"],
    ["get", "/admin/categories"],
    ["post", "/admin/categories"],
    ["put", "/admin/categories/board"],
    ["delete", "/admin/categories/board"],
    ["get", "/admin/messages"],
    ["post", "/admin/messages/1/reply"],
    ["post", "/admin/messages/1/archive"],
    ["post", "/admin/messages/1/restore"],
  ];

  it.each(routes)("%s %s needs a signed-in admin", async (method, path) => {
    const member = await t.register();
    const anon = await (t.http() as any)[method](`/api${path}`).send({});
    expect(anon.status).toBe(401);
    const res = await (t.http() as any)[method](`/api${path}`).set(t.auth(member.token)).send({ reason: "Səbəb yazıldı" });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Bu bölmə yalnız adminlər üçündür");
  });

  it("nothing changed through those refused calls", async () => {
    expect((await t.http().get("/api/categories")).body).toHaveLength(6);
  });
});

describe("overview", () => {
  it("counts everything the dashboard shows", async () => {
    const res = await A().get("/admin/stats");
    expect(res.status).toBe(200);
    for (const k of ["users", "users_week", "users_blocked", "activities", "activities_live", "activities_hidden", "reports_open", "messages_new", "categories", "emails_sent", "emails_unsent"]) {
      expect(typeof res.body[k], k).toBe("number");
    }
    expect(res.body.mailConfigured).toBe(true);
    expect(Array.isArray(res.body.log)).toBe(true);
    expect(Array.isArray(res.body.reports)).toBe(true);
  });
});

describe("members", () => {
  it("lists and searches members with their numbers", async () => {
    const u = await t.register("Searchable Səidə");
    await t.createActivity(u.token);
    const res = await A().get(`/admin/users?q=${encodeURIComponent("səidə")}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ name: "Searchable Səidə", email: u.email, role: "user", activities: 1, joined: 0, reports: 0, blockedAt: null });
    expect((await A().get(`/admin/users?q=${encodeURIComponent(u.email.toUpperCase())}`)).body).toHaveLength(1);
    expect((await A().get("/admin/users?status=admin")).body.map((x: any) => x.email)).toEqual([ADMIN.email]);
    expect((await A().get("/admin/users?status=nonsense")).status).toBe(400);
  });

  it("blocking needs a reason of at least 5 characters", async () => {
    const u = await t.register();
    const res = await A().post(`/admin/users/${u.user.id}/block`, { reason: "abc" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Səbəbi ən azı 5 simvolla yazın");
  });

  it("cannot act on itself, on another admin, or on nobody", async () => {
    expect((await A().post(`/admin/users/${adminId}/block`, { reason: "Özümü bloklayıram" })).status).toBe(400);
    const other = await t.register();
    await query("UPDATE users SET role = 'admin' WHERE id = $1", [other.user.id]);
    const res = await A().post(`/admin/users/${other.user.id}/block`, { reason: "Başqa admin" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Admin hesabına bu əməliyyatı tətbiq etmək olmaz");
    expect((await A().post(`/admin/users/999999/block`, { reason: "Heç kim yoxdur" })).status).toBe(404);
  });

  it("blocks: signs the member out, hides their posts, writes to them and to the log; then unblocks", async () => {
    const u = await t.register("Pozucu Elçin");
    const post = await t.createActivity(u.token, { title: "Pozucunun elanı" });
    const res = await A().post(`/admin/users/${u.user.id}/block`, { reason: "Saxta elanlar paylaşır" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, mail: "sent" });

    expect((await t.http().get("/api/me").set(t.auth(u.token))).status).toBe(401);
    const login = await t.login(u.email, u.password);
    expect(login.status).toBe(403);
    expect(login.body.error).toContain("Saxta elanlar paylaşır");
    expect((await t.http().get("/api/activities")).body.map((a: any) => a.id)).not.toContain(post.id);
    expect((await t.http().get(`/api/activities/${post.id}`)).status).toBe(404);

    const letter = outbox().find((m) => m.to === u.email && m.subject === "Gənc+ hesabınız bloklandı")!;
    expect(letter.text).toContain("Saxta elanlar paylaşır");
    expect(await lastLog()).toMatchObject({ action: "block", target_type: "user", target_id: u.user.id, reason: "Saxta elanlar paylaşır", admin_name: "Test Admin" });
    expect((await A().post(`/admin/users/${u.user.id}/block`, { reason: "Yenə bloklayıram" })).status).toBe(400);
    expect((await A().get("/admin/users?status=blocked")).body.map((x: any) => x.id)).toContain(u.user.id);

    const un = await A().post(`/admin/users/${u.user.id}/unblock`);
    expect(un.body).toEqual({ ok: true, mail: "sent" });
    expect(outbox().some((m) => m.to === u.email && m.subject === "Gənc+ hesabınız yenidən aktivdir")).toBe(true);
    expect((await t.login(u.email, u.password)).status).toBe(200);
    expect((await t.http().get("/api/activities")).body.map((a: any) => a.id)).toContain(post.id);
    expect((await A().post(`/admin/users/${u.user.id}/unblock`)).status).toBe(400);
    expect((await lastLog()).action).toBe("unblock");
  });

  it("deletes a member with everything they posted, after writing to them", async () => {
    const u = await t.register("Silinən Kamal");
    const post = await t.createActivity(u.token);
    const other = await t.createActivity((await t.register()).token);
    await t.http().post(`/api/activities/${other.id}/join`).set(t.auth(u.token)).expect(200);

    expect((await A().del(`/admin/users/${u.user.id}`, {})).status).toBe(400); // a reason is required
    const res = await A().del(`/admin/users/${u.user.id}`, { reason: "Qaydaları dəfələrlə pozub" });
    expect(res.body).toEqual({ ok: true, mail: "sent" });
    expect(await query("SELECT 1 FROM users WHERE id = $1", [u.user.id])).toHaveLength(0);
    expect(await query("SELECT 1 FROM activities WHERE id = $1", [post.id])).toHaveLength(0);
    expect((await t.http().get(`/api/activities/${other.id}`)).body.joined).toBe(0);
    expect(outbox().some((m) => m.to === u.email && m.subject === "Gənc+ hesabınız silindi" && m.text.includes("Qaydaları dəfələrlə pozub"))).toBe(true);
    expect(await lastLog()).toMatchObject({ action: "delete_user", target_label: `Silinən Kamal <${u.email}>` });
  });

  it("a failed letter does not stop the action, and is recorded as failed", async () => {
    const u = await t.register();
    (globalThis as any).__smtpFail = true;
    try {
      const res = await A().post(`/admin/users/${u.user.id}/block`, { reason: "Poçt işləmir testi" });
      expect(res.status).toBe(200);
      expect(res.body.mail).toBe("failed");
    } finally {
      (globalThis as any).__smtpFail = false;
    }
    const [row] = await query("SELECT status, error FROM emails WHERE to_email = $1 ORDER BY id DESC LIMIT 1", [u.email]);
    expect(row).toEqual({ status: "failed", error: "SMTP down (test)" });
  });
});

describe("posts", () => {
  it("lists every post with filters", async () => {
    const owner = await t.register("Filter Owner");
    const live = await t.createActivity(owner.token, { title: "Adm live post" });
    const hidden = await t.createActivity(owner.token, { title: "Adm hidden post" });
    await A().post(`/admin/activities/${hidden.id}/hide`, { reason: "" });
    const cancelled = await t.createActivity(owner.token, { title: "Adm cancelled post" });
    await t.http().delete(`/api/activities/${cancelled.id}`).set(t.auth(owner.token)).expect(204);
    const past = await t.createActivity(owner.token, { title: "Adm past post" });
    await query("UPDATE activities SET starts_at = now() - interval '3 days' WHERE id = $1", [past.id]);
    const official = await t.createActivity(admin, { title: "Adm official post" });
    const reported = await t.createActivity(owner.token, { title: "Adm reported post" });
    await t.http().post(`/api/activities/${reported.id}/report`).set(t.auth((await t.register()).token)).send({ reason: "spam" }).expect(204);

    const ids = async (status: string) => (await A().get(`/admin/activities?status=${status}`)).body.map((a: any) => a.id);
    expect(await ids("all")).toEqual(expect.arrayContaining([live.id, hidden.id, cancelled.id, past.id, official.id, reported.id]));
    expect(await ids("live")).toEqual(expect.arrayContaining([live.id, official.id, reported.id]));
    expect(await ids("live")).not.toContain(hidden.id);
    expect(await ids("live")).not.toContain(past.id);
    expect(await ids("hidden")).toContain(hidden.id);
    expect(await ids("hidden")).not.toContain(live.id);
    expect(await ids("cancelled")).toEqual([cancelled.id]);
    expect(await ids("past")).toContain(past.id);
    expect(await ids("official")).toContain(official.id);
    expect(await ids("official")).not.toContain(live.id);
    expect(await ids("reported")).toEqual([reported.id]);

    const found = (await A().get(`/admin/activities?q=${encodeURIComponent("filter owner")}`)).body;
    expect(found.length).toBeGreaterThanOrEqual(5);
    const one = found.find((a: any) => a.id === reported.id);
    expect(one).toMatchObject({ reports: 1, owner: { name: "Filter Owner", email: owner.email, official: false, blocked: false } });
  });

  it("hides a post: the organizer is told why, reporters hear about it, open reports close", async () => {
    const owner = await t.register("Gizlənən Orxan");
    const post = await t.createActivity(owner.token, { title: "Gizlədiləcək elan" });
    const reporter = await t.register("Şikayətçi Lalə");
    await t.http().post(`/api/activities/${post.id}/report`).set(t.auth(reporter.token)).send({ reason: "fake" }).expect(204);

    const res = await A().post(`/admin/activities/${post.id}/hide`, { reason: "Məkan mövcud deyil" });
    expect(res.body).toEqual({ ok: true, mail: "sent" });
    expect(outbox().some((m) => m.to === owner.email && m.text.includes("Məkan mövcud deyil"))).toBe(true);
    await waitForMail((m) => m.to === reporter.email && m.subject === "Şikayətiniz əsasında tədbir görüldü: Gizlədiləcək elan");
    expect(outbox().find((m) => m.to === owner.email && m.subject === "Elanınız gizlədildi: Gizlədiləcək elan")).toBeTruthy();
    const [open] = await query("SELECT count(*)::int AS n FROM reports WHERE activity_id = $1 AND resolved_at IS NULL", [post.id]);
    expect(open.n).toBe(0);
    const own = await t.http().get(`/api/activities/${post.id}`).set(t.auth(owner.token));
    expect(own.body).toMatchObject({ hidden: true, hiddenReason: "Məkan mövcud deyil" });
    expect((await A().post(`/admin/activities/${post.id}/hide`, { reason: "" })).status).toBe(400);
    expect(await lastLog()).toMatchObject({ action: "hide", target_id: post.id, reason: "Məkan mövcud deyil" });

    const un = await A().post(`/admin/activities/${post.id}/unhide`);
    expect(un.body).toEqual({ ok: true, mail: "sent" });
    expect(outbox().find((m) => m.to === owner.email && m.subject === "Elanınız yenidən görünür: Gizlədiləcək elan")).toBeTruthy();
    expect((await t.http().get(`/api/activities/${post.id}`)).status).toBe(200);
    expect((await A().post(`/admin/activities/${post.id}/unhide`)).status).toBe(400);
  });

  it("hiding without a reason writes to nobody; official posts never get a letter", async () => {
    const owner = await t.register();
    const quiet = await t.createActivity(owner.token);
    const res = await A().post(`/admin/activities/${quiet.id}/hide`, {});
    expect(res.body).toEqual({ ok: true, mail: null });
    expect(await mailsTo(owner.email)).toHaveLength(1); // only the welcome letter
    expect((await A().post(`/admin/activities/${quiet.id}/unhide`)).body).toEqual({ ok: true, mail: null });
    expect(await mailsTo(owner.email)).toHaveLength(1);

    const official = await t.createActivity(admin, { title: "Rəsmi tədbir" });
    const hid = await A().post(`/admin/activities/${official.id}/hide`, { reason: "Tarix dəyişdi" });
    expect(hid.body.mail).toBeNull();
  });

  it("deleting a member's post needs a reason and tells the organizer and reporters", async () => {
    const owner = await t.register("Silinən elanın sahibi");
    const post = await t.createActivity(owner.token, { title: "Silinəcək elan" });
    const reporter = await t.register();
    await t.http().post(`/api/activities/${post.id}/report`).set(t.auth(reporter.token)).send({ reason: "offensive" }).expect(204);

    expect((await A().del(`/admin/activities/${post.id}`, {})).status).toBe(400);
    const res = await A().del(`/admin/activities/${post.id}`, { reason: "Təhqiramiz məzmun" });
    expect(res.body).toEqual({ ok: true, mail: "sent" });
    expect(await query("SELECT 1 FROM activities WHERE id = $1", [post.id])).toHaveLength(0);
    expect(outbox().some((m) => m.to === owner.email && m.text.includes("Təhqiramiz məzmun"))).toBe(true);
    await waitForMail((m) => m.to === reporter.email && m.subject === "Şikayətiniz əsasında tədbir görüldü: Silinəcək elan");
    expect(outbox().find((m) => m.to === owner.email && m.subject === "Elanınız silindi: Silinəcək elan")).toBeTruthy();
    expect((await A().del(`/admin/activities/${post.id}`, { reason: "Yenidən silirəm" })).status).toBe(404);
  });

  it("an official post can be deleted without a reason", async () => {
    const post = await t.createActivity(admin, { title: "Rəsmi silinən" });
    const res = await A().del(`/admin/activities/${post.id}`);
    expect(res.status).toBe(200);
    expect(res.body.mail).toBeNull();
  });
});

describe("reports", () => {
  it("lists open and resolved reports; dismissing tells the reporter and keeps the post", async () => {
    const owner = await t.register("Report Owner");
    const post = await t.createActivity(owner.token, { title: "Şikayət olunan elan" });
    const reporter = await t.register("Report Maker");
    await t.http().post(`/api/activities/${post.id}/report`).set(t.auth(reporter.token)).send({ reason: "spam", note: "Reklamdır" }).expect(204);

    const open = (await A().get("/admin/reports")).body;
    const r = open.find((x: any) => x.activity.id === post.id);
    expect(r).toMatchObject({
      reason: "spam",
      note: "Reklamdır",
      resolvedAt: null,
      activity: { title: "Şikayət olunan elan", hidden: false },
      reporter: { name: "Report Maker" },
      owner: { name: "Report Owner", email: owner.email },
    });

    const res = await A().post(`/admin/reports/${r.id}/resolve`);
    expect(res.status).toBe(200);
    await waitForMail((m) => m.to === reporter.email && m.subject === "Şikayətinizə baxıldı: Şikayət olunan elan");
    // Dismissing writes nothing to the organizer.
    expect(outbox().filter((m) => m.to === owner.email).map((m) => m.subject)).toEqual([`Xoş gəldiniz, Report Owner!`]);
    expect((await A().post(`/admin/reports/${r.id}/resolve`)).status).toBe(404);
    expect((await A().get("/admin/reports")).body.map((x: any) => x.id)).not.toContain(r.id);
    expect((await A().get("/admin/reports?status=resolved")).body.map((x: any) => x.id)).toContain(r.id);
    expect((await A().get("/admin/reports?status=all")).body.map((x: any) => x.id)).toContain(r.id);
    expect((await t.http().get(`/api/activities/${post.id}`)).status).toBe(200);
    expect(await lastLog()).toMatchObject({ action: "resolve_report", target_label: "Şikayət olunan elan" });

    // Reporting again after a dismissal opens it again.
    await t.http().post(`/api/activities/${post.id}/report`).set(t.auth(reporter.token)).send({ reason: "unsafe" }).expect(204);
    expect((await A().get("/admin/reports")).body.map((x: any) => x.id)).toContain(r.id);
  });
});

describe("contact messages", () => {
  async function incoming(name = "Müraciət edən") {
    const address = email("msg");
    await t
      .http()
      .post("/api/contact")
      .set("X-Forwarded-For", `10.5.0.${Math.floor(Math.random() * 250)}`)
      .send({ name, email: address, topic: "Təklif və rəy", message: "Saytda xəritə də olsa yaxşı olardı.", website: "" })
      .expect(201);
    const [m] = await query("SELECT id FROM contact_messages WHERE email = $1", [address]);
    return { id: m.id as number, email: address };
  }

  it("replies by mail and marks the message answered", async () => {
    const m = await incoming("Rəy yazan Fidan");
    const list = (await A().get("/admin/messages")).body;
    expect(list.find((x: any) => x.id === m.id)).toMatchObject({ name: "Rəy yazan Fidan", status: "new", reply: "" });

    expect((await A().post(`/admin/messages/${m.id}/reply`, { text: "ok" })).status).toBe(400);
    const res = await A().post(`/admin/messages/${m.id}/reply`, { text: "Təşəkkürlər! Xəritə növbəti versiyada olacaq." });
    expect(res.body).toEqual({ ok: true, mail: "sent" });
    const reply = outbox().find((x) => x.to === m.email && x.subject === `Re: Təklif və rəy · #${m.id}`)!;
    expect(reply.text).toContain("Xəritə növbəti versiyada olacaq");
    expect(reply.text).toContain("Saytda xəritə də olsa yaxşı olardı."); // quotes the question

    const answered = (await A().get("/admin/messages?status=answered")).body.find((x: any) => x.id === m.id);
    expect(answered).toMatchObject({ status: "answered", repliedBy: "Test Admin", reply: "Təşəkkürlər! Xəritə növbəti versiyada olacaq." });
    expect((await A().get("/admin/messages")).body.map((x: any) => x.id)).not.toContain(m.id);
  });

  it("archives and restores to the right state", async () => {
    const fresh = await incoming();
    await A().post(`/admin/messages/${fresh.id}/archive`).expect(200);
    expect((await A().get("/admin/messages?status=archived")).body.map((x: any) => x.id)).toContain(fresh.id);
    await A().post(`/admin/messages/${fresh.id}/restore`).expect(200);
    expect((await A().get("/admin/messages?status=new")).body.map((x: any) => x.id)).toContain(fresh.id);

    const answered = await incoming();
    await A().post(`/admin/messages/${answered.id}/reply`, { text: "Cavab verildi, təşəkkürlər." }).expect(200);
    await A().post(`/admin/messages/${answered.id}/archive`).expect(200);
    await A().post(`/admin/messages/${answered.id}/restore`).expect(200);
    expect((await A().get("/admin/messages?status=answered")).body.map((x: any) => x.id)).toContain(answered.id);

    expect((await A().post("/admin/messages/999999/archive")).status).toBe(404);
    expect((await A().get("/admin/messages?status=all")).body.length).toBeGreaterThanOrEqual(2);
  });
});

describe("letters", () => {
  it("lists every letter with its HTML and status", async () => {
    const res = await A().get("/admin/emails");
    expect(res.status).toBe(200);
    expect(res.body.configured).toBe(true);
    const item = res.body.items[0];
    expect(item).toMatchObject({ to: expect.any(String), subject: expect.any(String), status: expect.stringMatching(/sent|failed/) });
    expect(item.html).toContain("<html");
  });

  it("sends a test letter to the team by default, or to a given address", async () => {
    const def = await A().post("/admin/emails/test");
    expect(def.body).toEqual({ ok: true, mail: "sent", to: TEAM });
    const custom = await A().post("/admin/emails/test", { to: "Someone@Test.Invalid" });
    expect(custom.body).toEqual({ ok: true, mail: "sent", to: "someone@test.invalid" });
    expect((await A().post("/admin/emails/test", { to: "not-an-email" })).status).toBe(400);
  });

  it("every letter the platform sent renders, with a plain-text twin and the same font throughout", async () => {
    await new Promise((r) => setTimeout(r, 300));
    const subjects = new Set<string>();
    for (const m of outbox()) {
      subjects.add(m.subject.replace(/[,:—].*$/, ""));
      expect(m.text.trim().length, m.subject).toBeGreaterThan(20);
      expect(m.html, m.subject).toMatch(/^<!doctype html>/i);
      expect(m.html).not.toMatch(/undefined|NaN|\[object Object\]/);
      expect(m.text).not.toMatch(/undefined|NaN|\[object Object\]/);
      // One font family for every letter (the "Ə" issue): no web fonts.
      const families = new Set([...m.html.matchAll(/font(?:-family)?:[^;"]*?(Arial[^;"]*)/g)].map((x) => x[1].trim()));
      expect([...families].every((f) => f.startsWith("Arial,Helvetica,sans-serif")), [...families].join(" | ")).toBe(true);
      expect(m.html).not.toContain("fonts.googleapis");
    }
    expect(subjects.size).toBeGreaterThanOrEqual(10);
  });
});

describe("categories", () => {
  const body = (over: Record<string, unknown> = {}) => ({ label: "Musiqi və konsert", hint: "Konsert, jem", color: "#123456", colorDark: "#abcdef", icon: "music", ...over });

  it("creates one with a safe key made from the Azerbaijani name", async () => {
    const res = await A().post("/admin/categories", body());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ key: "musiqi-ve-konsert", label: "Musiqi və konsert", short: "Musiqi", colorDark: "#abcdef" });
    expect((await t.http().get("/api/categories")).body.map((c: any) => c.key)).toContain("musiqi-ve-konsert");
    // Members can post in it right away.
    const u = await t.register();
    await t.createActivity(u.token, { category: "musiqi-ve-konsert" });
  });

  it("refuses a duplicate name in any letter case, and bad colors or icons", async () => {
    expect((await A().post("/admin/categories", body({ label: "MUSIQI VƏ KONSERT" }))).status).toBe(409);
    expect((await A().post("/admin/categories", body({ label: "Rəng testi", color: "red" }))).status).toBe(400);
    expect((await A().post("/admin/categories", body({ label: "İkon testi", icon: "<svg>" }))).status).toBe(400);
  });

  it("makes unique keys for names that collapse to the same key", async () => {
    const a = await A().post("/admin/categories", body({ label: "Şəkil çəkmə" }));
    const b = await A().post("/admin/categories", body({ label: "Sekil cekme" }));
    expect(a.body.key).toBe("sekil-cekme");
    expect(b.body.key).toBe("sekil-cekme-2");
    const digits = await A().post("/admin/categories", body({ label: "3D çap" }));
    expect(digits.body.key).toMatch(/^[a-z]/);
  });

  it("edits a category", async () => {
    const res = await A().put("/admin/categories/musiqi-ve-konsert", body({ label: "Musiqi", hint: "Canlı ifa" }));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ key: "musiqi-ve-konsert", label: "Musiqi", hint: "Canlı ifa" });
    expect((await A().put("/admin/categories/no-such", body({ label: "Yox" }))).status).toBe(404);
    expect((await A().put("/admin/categories/musiqi-ve-konsert", body({ label: "İdman" }))).status).toBe(409);
  });

  it("deleting a used category moves its posts and clears it from interests", async () => {
    const u = await t.register();
    await t.http().patch("/api/me").set(t.auth(u.token)).send({ interests: ["musiqi-ve-konsert", "sport"] }).expect(200);
    const listed = (await A().get("/admin/categories")).body.find((c: any) => c.key === "musiqi-ve-konsert");
    expect(listed).toMatchObject({ activities: 1, fans: 1 });

    const refuse = await A().del("/admin/categories/musiqi-ve-konsert");
    expect(refuse.status).toBe(400);
    expect(refuse.body.error).toContain("1 elan var");
    expect((await A().del("/admin/categories/musiqi-ve-konsert", { moveTo: "musiqi-ve-konsert" })).status).toBe(400);
    expect((await A().del("/admin/categories/musiqi-ve-konsert", { moveTo: "no-such" })).status).toBe(400);

    const res = await A().del("/admin/categories/musiqi-ve-konsert", { moveTo: "other" });
    expect(res.body).toEqual({ ok: true, moved: 1 });
    expect(await query("SELECT 1 FROM activities WHERE category = 'musiqi-ve-konsert'")).toHaveLength(0);
    expect((await t.http().get("/api/me").set(t.auth(u.token))).body.interests).toEqual(["sport"]);
    expect(await lastLog()).toMatchObject({ action: "delete_category", reason: expect.stringContaining("köçürüldü") });
  });

  it("an unused category is removed directly, but the last one stays", async () => {
    expect((await A().del("/admin/categories/sekil-cekme")).body).toEqual({ ok: true, moved: 0 });
    expect((await A().del("/admin/categories/sekil-cekme")).status).toBe(404);

    // Remove every category but one (moving posts along), then the last cannot go.
    const keys: string[] = (await t.http().get("/api/categories")).body.map((c: any) => c.key);
    const keep = keys[0];
    for (const k of keys.slice(1)) expect((await A().del(`/admin/categories/${k}`, { moveTo: keep })).status).toBe(200);
    const last = await A().del(`/admin/categories/${keep}`);
    expect(last.status).toBe(400);
    expect(last.body.error).toBe("Ən azı bir kateqoriya qalmalıdır");
  });
});

describe("history", () => {
  it("records who did what, newest first", async () => {
    const res = await A().get("/admin/log");
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(5);
    const times = res.body.map((r: any) => new Date(r.created_at).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    for (const row of res.body) expect(row.admin_name).toBe("Test Admin");
  });
});
