import { beforeAll, describe, expect, it } from "vitest";
import { bakuDayStart } from "../src/constants.js";
import { boot, inHours, query, waitForMail, TEAM } from "./helpers.js";

let t: Awaited<ReturnType<typeof boot>>;
let host: Awaited<ReturnType<typeof t.register>>;
let guest: Awaited<ReturnType<typeof t.register>>;

beforeAll(async () => {
  t = await boot();
  host = await t.register("Host Leyla");
  guest = await t.register("Guest Murad");
});

const titles = (list: { title: string }[]) => list.map((a) => a.title);
const feed = async (qs = "", token?: string) => {
  const req = t.http().get(`/api/activities${qs}`);
  if (token) req.set(t.auth(token));
  const res = await req;
  expect(res.status).toBe(200);
  return res.body as any[];
};

describe("posting an activity", () => {
  it("needs an account", async () => {
    const res = await t.http().post("/api/activities").send(t.activityBody());
    expect(res.status).toBe(401);
  });

  it("creates it with the counters filled in", async () => {
    const a = await t.createActivity(host.token, { title: "Nərd turniri", groupSize: 2, spots: 4, costAzn: 5 });
    expect(a).toMatchObject({
      title: "Nərd turniri",
      groupSize: 2,
      spots: 4,
      joined: 0,
      filled: 2,
      total: 6,
      isFull: false,
      costAzn: 5,
      status: "open",
      isOwner: true,
      isJoined: false,
      hidden: false,
      participants: [],
    });
    expect(a.owner).toEqual({ id: host.user.id, name: "Host Leyla", official: false });
  });

  it.each([
    [{ category: "no-such" }, "Belə kateqoriya yoxdur, səhifəni yeniləyin"],
    [{ title: "abc" }, "Başlıq ən azı 4 simvol olmalıdır"],
    [{ startsAt: new Date(Date.now() - 3600_000).toISOString() }, "Vaxt keçmişdə ola bilməz"],
    [{ startsAt: new Date(Date.now() + 91 * 86400_000).toISOString() }, "Ən çox 90 gün əvvəldən planlaşdırmaq olar"],
    [{ spots: 0 }, "Ən azı 1 nəfər lazım olmalıdır"],
    [{ spots: 51 }, "Ən çox 50 nəfər axtarmaq olar"],
    [{ groupSize: 51 }, "Qrup ən çox 50 nəfər ola bilər"],
    [{ phone: "" }, "Əlaqə nömrəsini yazın"],
    [{ phone: "12345" }, "Telefon nömrəsi düzgün deyil. Nümunə: 050 123 45 67"],
    [{ phone: "+1 202 555 0143" }, "Telefon nömrəsi düzgün deyil. Nümunə: 050 123 45 67"],
    [{ district: "Paris" }, null],
    [{ costAzn: -1 }, null],
    [{ startsAt: "not a date" }, null],
  ])("rejects bad input %#", async (over, message) => {
    const res = await t.http().post("/api/activities").set(t.auth(host.token)).send(t.activityBody(over));
    expect(res.status).toBe(400);
    if (message) expect(res.body.error).toBe(message);
    else expect(res.body.error).toBeTruthy();
  });

  it("the team (admins) may announce bigger events, shown as official", async () => {
    const admin = await t.adminToken();
    const a = await t.createActivity(admin, { title: "Böyük festival", spots: 300, groupSize: 100 });
    expect(a.owner.official).toBe(true);
    expect(a.total).toBe(400);
    // Official posts may go without a phone number.
    const quiet = await t.createActivity(admin, { title: "Nömrəsiz rəsmi elan", phone: "" });
    expect(quiet).toMatchObject({ phone: "", hasPhone: false });
  });
});

describe("the organizer's phone", () => {
  it.each([
    ["050 123 45 67", "+994 50 123 45 67"],
    ["+994501234567", "+994 50 123 45 67"],
    ["(055) 765-43-21", "+994 55 765 43 21"],
    ["994 70 111 22 33", "+994 70 111 22 33"],
    ["12 404 55 66", "+994 12 404 55 66"],
  ])("stores %s as %s", async (phone, stored) => {
    const a = await t.createActivity(host.token, { phone });
    expect(a.phone).toBe(stored);
  });

  it("is shown to signed-in members only; guests learn there is one", async () => {
    const a = await t.createActivity(host.token, { title: "Nömrəli elan", phone: "077 300 20 10" });
    const anon = await t.http().get(`/api/activities/${a.id}`);
    expect(anon.body).toMatchObject({ phone: "", hasPhone: true });
    expect(JSON.stringify(anon.body)).not.toContain("300 20 10");
    const member = await t.http().get(`/api/activities/${a.id}`).set(t.auth(guest.token));
    expect(member.body).toMatchObject({ phone: "+994 77 300 20 10", hasPhone: true });
  });

  it("never appears in lists or on profiles, even for members", async () => {
    await t.createActivity(host.token, { title: "Siyahıda nömrə yoxdur", phone: "051 999 88 77" });
    const lists = [
      await t.http().get("/api/activities").set(t.auth(guest.token)),
      await t.http().get(`/api/users/${host.user.id}`).set(t.auth(guest.token)),
      await t.http().get("/api/me/activities").set(t.auth(host.token)),
    ];
    for (const res of lists) expect(JSON.stringify(res.body)).not.toContain("999 88 77");
  });

  it("can be changed when editing", async () => {
    const a = await t.createActivity(host.token);
    const res = await t.http().put(`/api/activities/${a.id}`).set(t.auth(host.token)).send(t.activityBody({ phone: "0552223344" }));
    expect(res.body.phone).toBe("+994 55 222 33 44");
    const bad = await t.http().put(`/api/activities/${a.id}`).set(t.auth(host.token)).send(t.activityBody({ phone: "" }));
    expect(bad.status).toBe(400);
  });
});

describe("the feed", () => {
  it("lists open, upcoming, visible posts by members in good standing, soonest first", async () => {
    const later = await t.createActivity(host.token, { title: "Feed later", startsAt: inHours(50) });
    const sooner = await t.createActivity(host.token, { title: "Feed sooner", startsAt: inHours(30) });
    const cancelled = await t.createActivity(host.token, { title: "Feed cancelled" });
    await t.http().delete(`/api/activities/${cancelled.id}`).set(t.auth(host.token)).expect(204);
    const hidden = await t.createActivity(host.token, { title: "Feed hidden" });
    await query("UPDATE activities SET hidden_at = now() WHERE id = $1", [hidden.id]);
    const past = await t.createActivity(host.token, { title: "Feed long past" });
    await query("UPDATE activities SET starts_at = now() - interval '2 hours' WHERE id = $1", [past.id]);
    const justStarted = await t.createActivity(host.token, { title: "Feed just started" });
    await query("UPDATE activities SET starts_at = now() - interval '20 minutes' WHERE id = $1", [justStarted.id]);

    const list = titles(await feed());
    expect(list).toContain("Feed later");
    expect(list).toContain("Feed sooner");
    expect(list).toContain("Feed just started"); // still shown for an hour after the start
    expect(list).not.toContain("Feed cancelled");
    expect(list).not.toContain("Feed hidden");
    expect(list).not.toContain("Feed long past");
    expect(list.indexOf("Feed sooner")).toBeLessThan(list.indexOf("Feed later"));
    void later;
    void sooner;
  });

  it("hides every post of a blocked member", async () => {
    const bad = await t.register("Blocked Owner");
    await t.createActivity(bad.token, { title: "Feed by blocked" });
    expect(titles(await feed())).toContain("Feed by blocked");
    await query("UPDATE users SET blocked_at = now() WHERE id = $1", [bad.user.id]);
    expect(titles(await feed())).not.toContain("Feed by blocked");
  });

  it("filters by category, district, price and text (case-insensitive)", async () => {
    await t.createActivity(host.token, { title: "Filter Şahmat gecəsi", category: "intellect", district: "Nəsimi", costAzn: 0 });
    await t.createActivity(host.token, { title: "Filter Boulinq", category: "other", district: "Xətai", costAzn: 10, description: "Bowling zalında" });

    expect(titles(await feed("?category=intellect"))).toContain("Filter Şahmat gecəsi");
    expect(titles(await feed("?category=intellect"))).not.toContain("Filter Boulinq");
    expect(titles(await feed(`?district=${encodeURIComponent("Xətai")}`))).toEqual(expect.arrayContaining(["Filter Boulinq"]));
    expect(titles(await feed(`?district=${encodeURIComponent("Xətai")}`))).not.toContain("Filter Şahmat gecəsi");
    expect(titles(await feed("?free=1"))).not.toContain("Filter Boulinq");
    expect(titles(await feed("?free=1"))).toContain("Filter Şahmat gecəsi");
    expect(titles(await feed("?q=boulinq"))).toEqual(["Filter Boulinq"]);
    expect(titles(await feed("?q=BOWLING"))).toEqual(["Filter Boulinq"]); // matches the description too
    expect(titles(await feed(`?q=${encodeURIComponent("şahmat")}`))).toEqual(["Filter Şahmat gecəsi"]);
  });

  it("treats % and _ in the search as plain text", async () => {
    await t.createActivity(host.token, { title: "Endirim 50% hamıya" });
    expect(titles(await feed(`?q=${encodeURIComponent("50%")}`))).toEqual(["Endirim 50% hamıya"]);
    expect(await feed(`?q=${encodeURIComponent("%")}`)).toEqual(expect.arrayContaining([expect.objectContaining({ title: "Endirim 50% hamıya" })]));
    expect(titles(await feed(`?q=${encodeURIComponent("_")}`))).not.toContain("Endirim 50% hamıya");
  });

  it("filters by day in Baku time", async () => {
    const at = (day: number, hour: number) => new Date(bakuDayStart(day).getTime() + hour * 3600_000);
    const today = await t.createActivity(host.token, { title: "When today", startsAt: new Date(Date.now() + 60_000).toISOString() });
    // Created as "tomorrow 12:00" and "in 5 days" directly in the database (no 90-day / past checks needed).
    const tomorrow = await t.createActivity(host.token, { title: "When tomorrow" });
    await query("UPDATE activities SET starts_at = $2 WHERE id = $1", [tomorrow.id, at(1, 12)]);
    const inFive = await t.createActivity(host.token, { title: "When in five days" });
    await query("UPDATE activities SET starts_at = $2 WHERE id = $1", [inFive.id, at(5, 12)]);
    const inTen = await t.createActivity(host.token, { title: "When in ten days" });
    await query("UPDATE activities SET starts_at = $2 WHERE id = $1", [inTen.id, at(10, 12)]);
    void today;

    const todayList = titles(await feed("?when=today"));
    const tomorrowList = titles(await feed("?when=tomorrow"));
    const weekList = titles(await feed("?when=week"));
    const startsToday = new Date(Date.now() + 60_000) < bakuDayStart(1);
    if (startsToday) expect(todayList).toContain("When today");
    expect(todayList).not.toContain("When tomorrow");
    expect(tomorrowList).toEqual(expect.arrayContaining(["When tomorrow"]));
    expect(tomorrowList).not.toContain("When in five days");
    expect(weekList).toEqual(expect.arrayContaining(["When tomorrow", "When in five days"]));
    expect(weekList).not.toContain("When in ten days");
    expect(titles(await feed("?when=all"))).toContain("When in ten days");
    expect((await t.http().get("/api/activities?when=yesterday")).status).toBe(400);
  });

  it("marks what the viewer joined and owns", async () => {
    const a = await t.createActivity(host.token, { title: "Viewer flags" });
    await t.http().post(`/api/activities/${a.id}/join`).set(t.auth(guest.token)).expect(200);
    const asGuest = (await feed("?q=Viewer", guest.token)).find((x) => x.id === a.id);
    const asHost = (await feed("?q=Viewer", host.token)).find((x) => x.id === a.id);
    const anon = (await feed("?q=Viewer")).find((x) => x.id === a.id);
    expect(asGuest).toMatchObject({ isJoined: true, isOwner: false, joined: 1 });
    expect(asHost).toMatchObject({ isJoined: false, isOwner: true });
    expect(anon).toMatchObject({ isJoined: false, isOwner: false });
  });
});

describe("one activity", () => {
  it("404s for unknown and malformed ids", async () => {
    expect((await t.http().get("/api/activities/999999")).status).toBe(404);
    expect((await t.http().get("/api/activities/abc")).status).toBe(400);
    expect((await t.http().get("/api/activities/-1")).status).toBe(400);
  });

  it("shows participants in the order they joined", async () => {
    const a = await t.createActivity(host.token);
    const third = await t.register("Third Nigar");
    await t.http().post(`/api/activities/${a.id}/join`).set(t.auth(guest.token)).expect(200);
    await t.http().post(`/api/activities/${a.id}/join`).set(t.auth(third.token)).expect(200);
    const res = await t.http().get(`/api/activities/${a.id}`);
    expect(res.body.participants.map((p: any) => p.name)).toEqual(["Guest Murad", "Third Nigar"]);
    // Emails are never exposed in public data.
    expect(JSON.stringify(res.body)).not.toContain("@");
  });

  it("a hidden post is visible only to its organizer (with the reason) and admins", async () => {
    const a = await t.createActivity(host.token, { title: "Hidden one" });
    await query("UPDATE activities SET hidden_at = now(), hidden_reason = 'Ünvan yanlışdır' WHERE id = $1", [a.id]);
    expect((await t.http().get(`/api/activities/${a.id}`)).status).toBe(404);
    expect((await t.http().get(`/api/activities/${a.id}`).set(t.auth(guest.token))).status).toBe(404);
    const own = await t.http().get(`/api/activities/${a.id}`).set(t.auth(host.token));
    expect(own.status).toBe(200);
    expect(own.body).toMatchObject({ hidden: true, hiddenReason: "Ünvan yanlışdır" });
    const admin = await t.http().get(`/api/activities/${a.id}`).set(t.auth(await t.adminToken()));
    expect(admin.status).toBe(200);
    expect(admin.body.hiddenReason).toBe(""); // the reason is for the organizer
  });
});

describe("joining and leaving", () => {
  it("guests must sign in", async () => {
    const a = await t.createActivity(host.token);
    expect((await t.http().post(`/api/activities/${a.id}/join`)).status).toBe(401);
  });

  it("joins once (a second join changes nothing), and leaves", async () => {
    const a = await t.createActivity(host.token, { spots: 2, groupSize: 1 });
    const first = await t.http().post(`/api/activities/${a.id}/join`).set(t.auth(guest.token));
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ joined: 1, filled: 2, isJoined: true });
    const twice = await t.http().post(`/api/activities/${a.id}/join`).set(t.auth(guest.token));
    expect(twice.body.joined).toBe(1);
    const left = await t.http().delete(`/api/activities/${a.id}/join`).set(t.auth(guest.token));
    expect(left.status).toBe(200);
    expect(left.body).toMatchObject({ joined: 0, isJoined: false });
  });

  it("the organizer cannot join their own post", async () => {
    const a = await t.createActivity(host.token);
    const res = await t.http().post(`/api/activities/${a.id}/join`).set(t.auth(host.token));
    expect(res.status).toBe(400);
  });

  it("stops at the number of spots", async () => {
    const a = await t.createActivity(host.token, { spots: 1 });
    await t.http().post(`/api/activities/${a.id}/join`).set(t.auth(guest.token)).expect(200);
    const late = await t.register();
    const res = await t.http().post(`/api/activities/${a.id}/join`).set(t.auth(late.token));
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Təəssüf, yerlər artıq doludur");
    expect((await t.http().get(`/api/activities/${a.id}`)).body.isFull).toBe(true);
  });

  it("never overbooks when many people grab the last spots at once", async () => {
    const a = await t.createActivity(host.token, { spots: 3 });
    const people = await Promise.all(Array.from({ length: 8 }, (_, i) => t.register(`Rush ${i}`)));
    const results = await Promise.all(people.map((p) => t.http().post(`/api/activities/${a.id}/join`).set(t.auth(p.token))));
    expect(results.filter((r) => r.status === 200)).toHaveLength(3);
    expect(results.filter((r) => r.status === 409)).toHaveLength(5);
    const [{ n }] = await query("SELECT count(*)::int AS n FROM participations WHERE activity_id = $1", [a.id]);
    expect(n).toBe(3);
  });

  it("refuses cancelled, started and hidden posts", async () => {
    const cancelled = await t.createActivity(host.token);
    await t.http().delete(`/api/activities/${cancelled.id}`).set(t.auth(host.token)).expect(204);
    expect((await t.http().post(`/api/activities/${cancelled.id}/join`).set(t.auth(guest.token))).status).toBe(400);

    const started = await t.createActivity(host.token);
    await query("UPDATE activities SET starts_at = now() - interval '5 minutes' WHERE id = $1", [started.id]);
    const res = await t.http().post(`/api/activities/${started.id}/join`).set(t.auth(guest.token));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Bu fəaliyyət artıq başlayıb");

    const hidden = await t.createActivity(host.token);
    await query("UPDATE activities SET hidden_at = now() WHERE id = $1", [hidden.id]);
    expect((await t.http().post(`/api/activities/${hidden.id}/join`).set(t.auth(guest.token))).status).toBe(404);
  });

  it("lists what I organize and joined", async () => {
    const me = await t.register("Mine");
    const own = await t.createActivity(me.token, { title: "Mine organized" });
    const other = await t.createActivity(host.token, { title: "Mine joined" });
    await t.http().post(`/api/activities/${other.id}/join`).set(t.auth(me.token)).expect(200);
    const res = await t.http().get("/api/me/activities").set(t.auth(me.token));
    expect(res.status).toBe(200);
    expect(titles(res.body.organized)).toEqual(["Mine organized"]);
    expect(titles(res.body.joined)).toEqual(["Mine joined"]);
    void own;
    expect((await t.http().get("/api/me/activities")).status).toBe(401);
  });
});

describe("editing and cancelling", () => {
  it("only the organizer may edit or cancel", async () => {
    const a = await t.createActivity(host.token);
    expect((await t.http().put(`/api/activities/${a.id}`).set(t.auth(guest.token)).send(t.activityBody())).status).toBe(403);
    expect((await t.http().delete(`/api/activities/${a.id}`).set(t.auth(guest.token))).status).toBe(403);
  });

  it("edits every field", async () => {
    const a = await t.createActivity(host.token);
    const when = inHours(72);
    const res = await t
      .http()
      .put(`/api/activities/${a.id}`)
      .set(t.auth(host.token))
      .send(t.activityBody({ title: "Yenilənmiş başlıq", category: "board", district: "Nizami", startsAt: when, spots: 6, costAzn: 3 }));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: "Yenilənmiş başlıq", category: "board", district: "Nizami", spots: 6, costAzn: 3 });
    expect(new Date(res.body.startsAt).toISOString()).toBe(when);
  });

  it("cannot drop the spots below the people who already joined", async () => {
    const a = await t.createActivity(host.token, { spots: 3 });
    const p1 = await t.register();
    const p2 = await t.register();
    await t.http().post(`/api/activities/${a.id}/join`).set(t.auth(p1.token)).expect(200);
    await t.http().post(`/api/activities/${a.id}/join`).set(t.auth(p2.token)).expect(200);
    const res = await t.http().put(`/api/activities/${a.id}`).set(t.auth(host.token)).send(t.activityBody({ spots: 1 }));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Artıq 2 nəfər qoşulub, yer sayı bundan az ola bilməz");
  });

  it("a cancelled or started post cannot be edited", async () => {
    const a = await t.createActivity(host.token);
    await t.http().delete(`/api/activities/${a.id}`).set(t.auth(host.token)).expect(204);
    expect((await t.http().put(`/api/activities/${a.id}`).set(t.auth(host.token)).send(t.activityBody())).status).toBe(400);
    const b = await t.createActivity(host.token);
    await query("UPDATE activities SET starts_at = now() - interval '1 minute' WHERE id = $1", [b.id]);
    expect((await t.http().put(`/api/activities/${b.id}`).set(t.auth(host.token)).send(t.activityBody())).status).toBe(400);
  });
});

describe("public profiles", () => {
  it("show the member without private details", async () => {
    const u = await t.register("Profile Rauf");
    await t.http().patch("/api/me").set(t.auth(u.token)).send({ bio: "Futbol", interests: ["sport"] });
    await t.createActivity(u.token, { title: "Profile upcoming" });
    const res = await t.http().get(`/api/users/${u.user.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Profile Rauf", bio: "Futbol", interests: ["sport"], organizedCount: 1, official: false });
    expect(titles(res.body.upcoming)).toEqual(["Profile upcoming"]);
    expect(res.body.email).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain(u.email);
  });

  it("a blocked member's profile is gone for everyone but admins", async () => {
    const u = await t.register();
    await query("UPDATE users SET blocked_at = now() WHERE id = $1", [u.user.id]);
    expect((await t.http().get(`/api/users/${u.user.id}`)).status).toBe(404);
    expect((await t.http().get(`/api/users/${u.user.id}`).set(t.auth(await t.adminToken()))).status).toBe(200);
    expect((await t.http().get("/api/users/987654")).status).toBe(404);
  });
});

describe("reporting a post", () => {
  it("validates and refuses reporting your own post", async () => {
    const a = await t.createActivity(host.token);
    expect((await t.http().post(`/api/activities/${a.id}/report`).send({ reason: "spam" })).status).toBe(401);
    expect((await t.http().post(`/api/activities/${a.id}/report`).set(t.auth(guest.token)).send({ reason: "boring" })).status).toBe(400);
    const own = await t.http().post(`/api/activities/${a.id}/report`).set(t.auth(host.token)).send({ reason: "spam" });
    expect(own.status).toBe(400);
    expect((await t.http().post(`/api/activities/424242/report`).set(t.auth(guest.token)).send({ reason: "spam" })).status).toBe(404);
  });

  it("stores one report per person, thanks the reporter and alerts the team", async () => {
    const a = await t.createActivity(host.token, { title: "Şübhəli elan" });
    const res = await t.http().post(`/api/activities/${a.id}/report`).set(t.auth(guest.token)).send({ reason: "fake", note: "Belə yer yoxdur" });
    expect(res.status).toBe(204);
    // Reporting again updates the same report.
    await t.http().post(`/api/activities/${a.id}/report`).set(t.auth(guest.token)).send({ reason: "unsafe", note: "Pul istəyir" }).expect(204);
    const rows = await query("SELECT reason, note FROM reports WHERE activity_id = $1", [a.id]);
    expect(rows).toEqual([{ reason: "unsafe", note: "Pul istəyir" }]);

    const thanks = await waitForMail((m) => m.to === guest.email && m.text.includes("Şübhəli elan"));
    expect(thanks.text).toContain("Şübhəli elan");
    const alert = await waitForMail((m) => m.to === TEAM && m.text.includes("Şübhəli elan") && m.text.includes("Pul istəyir"));
    expect(alert.text).toContain(host.email); // the team sees who posted it
    expect(alert.text).toContain(guest.email);
  });
});

describe("site pieces", () => {
  it("lists the six starting categories in order", async () => {
    const res = await t.http().get("/api/categories");
    expect(res.status).toBe(200);
    expect(res.body.map((c: any) => c.key)).toEqual(["board", "sport", "gaming", "intellect", "travel", "other"]);
    expect(res.body[0]).toMatchObject({ label: "Stolüstü oyunlar", color: expect.stringMatching(/^#/), colorDark: expect.stringMatching(/^#/) });
  });

  it("counts members, open posts, joins and categories", async () => {
    const res = await t.http().get("/api/stats");
    expect(res.status).toBe(200);
    const [{ members }] = await query("SELECT count(*)::int AS members FROM users WHERE blocked_at IS NULL");
    expect(res.body.members).toBe(members);
    expect(res.body.categories).toBe(6);
    expect(res.body.contactEmail).toBe("hello@test.invalid");
    expect(typeof res.body.byCategory).toBe("object");
  });
});
