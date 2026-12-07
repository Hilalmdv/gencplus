# Gənc+ — demo

> Boş vaxtını yox, həyatını doldur.

Gənclər üçün fəaliyyət platformasının sadə, işlək demosu: elan yarat ("domino üçün 4-cü oyunçu"), uyğun fəaliyyəti tap, qoşul.

## Struktur

```
Genc+/
├── client/      React + Vite + TypeScript  → Vercel (pulsuz)
├── server/      Node.js + Express + TypeScript → Render (pulsuz)
│                PostgreSQL → Neon (pulsuz)
└── render.yaml  Render üçün hazır konfiqurasiya
```

**Demoda olanlar:** qeydiyyat/giriş, profil və maraqlar, elan yaratmaq (hazır şablonlarla), lent + filtrlər (bu gün / sabah / bu həftə, kateqoriya, rayon, pulsuz, axtarış), "3/4" iştirakçı sayğacı, qoşulmaq/imtina, elanı ləğv etmək, "Mənim fəaliyyətlərim", paylaşma linki.

**Demo hesab:** `demo@gencplus.az` / `demo1234` (giriş səhifəsində "Demo hesabla sına" düyməsi də var).

## Lokal işə salmaq

Node.js 20+ lazımdır. PostgreSQL quraşdırmaq **lazım deyil**: lokalda daxili PGlite bazası (`server/.pgdata`) istifadə olunur və ilk açılışda nümunə məlumatlarla dolur.

İki terminalda:

```powershell
cd server; npm install; npm run dev
```

```powershell
cd client; npm install; npm run dev
```

Sonra brauzerdə: http://localhost:5173

Nümunə məlumatları sıfırlamaq üçün (tarixlər yenidən "bu gün / sabah" olur):

```powershell
cd server; npm run seed
```

## API

| Metod | Yol | Təsvir |
|---|---|---|
| POST | `/api/auth/register` | Qeydiyyat `{name, email, password}` |
| POST | `/api/auth/login` | Giriş → `{token, user}` |
| GET/PATCH | `/api/me` | Profil |
| GET | `/api/activities?category=&when=today\|tomorrow\|week&district=&free=1&q=` | Lent |
| GET | `/api/activities/:id` | Elan + iştirakçılar |
| POST | `/api/activities` | Elan yarat |
| DELETE | `/api/activities/:id` | Ləğv et (təşkilatçı) |
| POST/DELETE | `/api/activities/:id/join` | Qoşul / imtina et |
| GET | `/api/me/activities` | Təşkil etdiklərim + qoşulduqlarım |

Avtorizasiya: `Authorization: Bearer <token>`.

## Pulsuz deploy (təxminən 20 dəqiqə)

### 0. GitHub
Bu qovluğu GitHub-da yeni repoya yükləyin.

### 1. Baza — Neon
1. https://neon.com → qeydiyyat → **New project** (region: Frankfurt / `eu-central-1`, Bakıya ən yaxın).
2. **Connection string**-i kopyalayın (`postgresql://...?sslmode=require`).

### 2. Backend — Render
1. https://render.com → GitHub ilə daxil olun → **New → Blueprint** → repo-nu seçin (`render.yaml` avtomatik oxunur).
2. Soruşulanda:
   - `DATABASE_URL` = Neon connection string
   - `CLIENT_ORIGIN` = hələlik boş qoyun (3-cü addımdan sonra Vercel linkini yazın)
3. Deploy bitəndən sonra yoxlayın: `https://<servis-adı>.onrender.com/api/health` → `{"ok":true}`.
   Cədvəllər və nümunə məlumatlar ilk açılışda avtomatik yaranır.

### 3. Frontend — Vercel
1. https://vercel.com → GitHub ilə daxil olun → **Add New → Project** → repo-nu seçin.
2. **Root Directory** = `client` (framework avtomatik Vite kimi tanınır).
3. **Environment Variables**: `VITE_API_URL` = Render linki (məs. `https://genc-plus-api.onrender.com`).
4. **Deploy**. Alınan linki Render-də `CLIENT_ORIGIN`-ə yazın.

### Bilməli olduqlarınız
- Render-in pulsuz serveri 15 dəqiqə istifadə olunmayanda yuxuya gedir, ilk sorğu ~1 dəqiqə çəkir. Saytda "Server oyanır…" bildirişi çıxır. Təqdimatdan bir neçə dəqiqə əvvəl saytı açın.
- Render-in öz pulsuz PostgreSQL-i 30 gündən sonra silinir, ona görə baza Neon-dadır.
- Vercel Hobby planı qeyri-kommersiya istifadə üçündür; layihə gəlir gətirməyə başlayanda Pro plana keçmək lazımdır.
- Nümunə elanların tarixləri zamanla keçmişdə qalır. Yeniləmək üçün lokalda `server/.env` faylına Neon `DATABASE_URL`-i yazıb `npm run seed` işlədin (bütün məlumatları silib yenidən yaradır).

## Növbəti addımlar (demodan sonra)
- Elan daxilində çat / Telegram linki
- Etibar reytinqi ("gəldi / gəlmədi"), şikayət düyməsi, yaş həddi
- Xal sistemi, "Həftənin ən sosial gənci"
- Xəritə, bildirişlər, mobil tətbiq (React Native — eyni API)
- Tərəfdaş məkanlar və sponsorlu fəaliyyətlər
