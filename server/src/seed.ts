/**
 * Demo data. Runs automatically on first start (empty database),
 * or manually with `npm run seed` (wipes and re-creates everything).
 * Dates are relative to "now" so the feed always looks alive.
 *
 * Demo login: demo@gencplus.az / demo1234
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { pathToFileURL } from "node:url";
import { getDb, migrate, query } from "./db.js";
import { BAKU_OFFSET_MS, bakuDayStart } from "./constants.js";
import { ensureCategories } from "./categories.js";

const DEMO_PASSWORD = "demo1234";

const USERS = [
  { name: "Elvin Quliyev", email: "demo@gencplus.az", bio: "Həftəsonları futbol, axşamlar stolüstü oyunlar. Yeni insanlarla tanış olmağı sevirəm.", interests: ["board", "sport", "travel"] },
  { name: "Murad", email: "murad@gencplus.az", bio: "Domino və nərd həvəskarı.", interests: ["board", "intellect"] },
  { name: "Aysel", email: "aysel@gencplus.az", bio: "Səyahət, dağlar, fotoqrafiya.", interests: ["travel", "other"] },
  { name: "Rauf", email: "rauf@gencplus.az", bio: "Həftədə 3 dəfə futbol.", interests: ["sport", "gaming"] },
  { name: "Nigar", email: "nigar@gencplus.az", bio: "Brain Ring komandasının kapitanı.", interests: ["intellect", "board"] },
  { name: "Elvin", email: "elvin@gencplus.az", bio: "PS5 və FIFA.", interests: ["gaming", "sport"] },
  { name: "Leyla", email: "leyla@gencplus.az", bio: "Yeni şeylər öyrənməyi sevirəm.", interests: ["other", "travel"] },
];

/** Baku local time → UTC Date. */
function at(dayOffset: number, hour: number, minute = 0) {
  return new Date(bakuDayStart(dayOffset).getTime() + (hour * 60 + minute) * 60_000);
}

/** Today, `hours` from now, rounded up to the next half hour (stays today if possible). */
function laterToday(hours: number) {
  const t = Date.now() + hours * 3600_000;
  const rounded = Math.ceil(t / 1_800_000) * 1_800_000;
  const endOfToday = bakuDayStart(1).getTime() - 30 * 60_000;
  return new Date(Math.min(rounded, Math.max(endOfToday, Date.now() + 30 * 60_000)));
}

function nextSaturdayOffset() {
  const bakuNow = new Date(Date.now() + BAKU_OFFSET_MS);
  const dow = bakuNow.getUTCDay(); // 0 = Sunday
  const diff = (6 - dow + 7) % 7;
  return diff === 0 ? 7 : diff;
}

export async function seed({ reset = false } = {}) {
  await migrate();
  await ensureCategories();
  if (reset) {
    await (await getDb()).exec("TRUNCATE participations, activities, users RESTART IDENTITY CASCADE");
  } else {
    const [{ n }] = await query<{ n: number }>("SELECT count(*)::int AS n FROM users");
    if (n > 0) return false;
  }

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const ids: Record<string, number> = {};
  for (const u of USERS) {
    const [row] = await query(
      "INSERT INTO users (name, email, password_hash, bio, interests) VALUES ($1, $2, $3, $4, $5) RETURNING id",
      [u.name, u.email, hash, u.bio, u.interests],
    );
    ids[u.name] = row.id;
  }

  const sat = nextSaturdayOffset();
  const activities = [
    { owner: "Murad", category: "board", title: "Domino üçün 4-cü oyunçu axtarırıq", description: "Üç nəfərik, bir nəfər çatmır. Səviyyə önəmli deyil, əsas odur ki, xoş vaxt keçirək. Çay bizdən!", startsAt: laterToday(3), district: "Nəsimi", place: "Fəvvarələr meydanı yaxınlığında çayxana", groupSize: 3, spots: 1, costAzn: 0, joiners: [] },
    { owner: "Rauf", category: "sport", title: "Axşam futbolu 5x5 — 3 nəfər lazımdır", description: "Qapalı meydança sifariş olunub. Meydança haqqı bölünür (adambaşı təxminən 6 AZN). İdman ayaqqabısı ilə gəlin.", startsAt: laterToday(4), district: "Xətai", place: "Süni örtüklü qapalı meydança, Xətai metrosu yaxınlığı", groupSize: 7, spots: 3, costAzn: 6, joiners: ["Elvin"] },
    { owner: "Nigar", category: "intellect", title: "Şahmat — blits partiyalar", description: "5+3 blits oynamaq istəyən var? Lövhə məndə.", startsAt: laterToday(2), district: "Nizami", place: "Gənclik Mall yaxınlığında kafe", groupSize: 1, spots: 1, costAzn: 0, joiners: [] },
    { owner: "Leyla", category: "board", title: "Mafia gecəsi — 12 nəfər yığırıq", description: "Aparıcı var, qaydaları yeni başlayanlara izah edəcəyik. Gəlin tanış olaq, gülək, kim mafiyadır tapaq!", startsAt: at(1, 19, 0), district: "Yasamal", place: "Stolüstü oyunlar kafesi", groupSize: 4, spots: 8, costAzn: 5, joiners: ["Murad", "Nigar", "Aysel"] },
    { owner: "Aysel", category: "sport", title: "Dənizkənarı səhər qaçışı (5 km)", description: "Sakit tempdə, hər səviyyəyə uyğun. Qaçışdan sonra birlikdə səhər yeməyi.", startsAt: at(1, 7, 30), district: "Səbail", place: "Dənizkənarı Milli Park, Hökumət evi tərəfi", groupSize: 2, spots: 6, costAzn: 0, joiners: ["Rauf"] },
    { owner: "Rauf", category: "sport", title: "Zalda voleybol", description: "Həftəlik voleybol oyunumuza 4 nəfər lazımdır. Zal kirayəsi bölünür.", startsAt: at(2, 20, 0), district: "Binəqədi", place: "Məktəb idman zalı (ünvan qoşulandan sonra)", groupSize: 8, spots: 4, costAzn: 4, joiners: [] },
    { owner: "Aysel", category: "travel", title: "İçərişəhər gəzintisi və tarixi söhbət", description: "Qız qalası, Şirvanşahlar sarayı, karvansaralar. Yolda tarixi hekayələr danışacağam. Pulsuz, sadəcə rahat ayaqqabı.", startsAt: at(2, 16, 0), district: "Səbail", place: "İçərişəhər metrosu çıxışı", groupSize: 1, spots: 7, costAzn: 0, joiners: ["Leyla", "Elvin Quliyev"] },
    { owner: "Nigar", category: "intellect", title: "Brain Ring komandasına 2 nəfər lazımdır", description: "Şənbə turnirinə hazırlaşırıq. Ümumi bilik, sürətli düşünmə — maraqlıdırsa qoşul!", startsAt: at(3, 19, 30), district: "Nəsimi", place: "Gənclər mərkəzi", groupSize: 4, spots: 2, costAzn: 0, joiners: [] },
    { owner: "Elvin", category: "gaming", title: "FIFA turniri — PS5 (8 nəfərlik)", description: "Pley-off sistemi, hər matç 6 dəqiqə. Qalibə kubok (simvolik 🙂).", startsAt: at(sat, 16, 0), district: "Nərimanov", place: "Oyun klubu, Nərimanov metrosu yaxınlığı", groupSize: 3, spots: 5, costAzn: 8, joiners: ["Rauf"] },
    { owner: "Aysel", category: "travel", title: "Həftəsonu Qəbələ səfəri", description: "Bir günlük səfər: Nohur gölü, Tufandağ, şəlalə. Nəqliyyat xərci bölünür. Qayıdış axşam saat 21:00 radələri.", startsAt: at(sat, 8, 0), district: "Bakıdan kənar", place: "Görüş: 28 May metrosu", groupSize: 3, spots: 5, costAzn: 45, joiners: ["Leyla"] },
    { owner: "Leyla", category: "other", title: "Keramika master-klası — birlikdə gedək", description: "Tək getmək darıxdırıcıdır 🙂 Qrupla gedəndə endirim də var.", startsAt: at(4, 15, 0), district: "Yasamal", place: "Keramika studiyası", groupSize: 2, spots: 4, costAzn: 25, joiners: [] },
  ];

  for (const a of activities) {
    const [row] = await query(
      `INSERT INTO activities (owner_id, category, title, description, starts_at, district, place, group_size, spots, cost_azn)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [ids[a.owner], a.category, a.title, a.description, a.startsAt, a.district, a.place, a.groupSize, a.spots, a.costAzn],
    );
    for (const name of a.joiners) {
      await query("INSERT INTO participations (activity_id, user_id) VALUES ($1, $2)", [row.id, ids[name]]);
    }
  }
  console.log(`[seed] ${USERS.length} users, ${activities.length} activities (login: demo@gencplus.az / ${DEMO_PASSWORD})`);
  return true;
}

// `npm run seed` → run directly
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  seed({ reset: process.argv.includes("--reset") })
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
