import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

type Page = 'safety' | 'rules' | 'privacy' | 'help'

const NAV: { key: string; to: string; label: string }[] = [
  { key: 'about', to: '/haqqimizda', label: 'Haqqımızda' },
  { key: 'contact', to: '/elaqe', label: 'Əlaqə' },
  { key: 'safety', to: '/tehlukesizlik', label: 'Təhlükəsizlik' },
  { key: 'help', to: '/komek', label: 'Kömək' },
  { key: 'rules', to: '/qaydalar', label: 'İstifadə qaydaları' },
  { key: 'privacy', to: '/mexfilik', label: 'Məxfilik siyasəti' },
]

const PAGES: Record<Page, { kicker: string; title: string; lead: string; body: ReactNode }> = {
  safety: {
    kicker: 'Təhlükəsizlik',
    title: 'Tanımadığın insanlarla rahat görüş.',
    lead: 'Gənc+ insanları real həyatda görüşdürür. Bu bir neçə sadə qayda görüşləri hamı üçün rahat və təhlükəsiz saxlayır.',
    body: (
      <>
        <h2>Görüşdən əvvəl</h2>
        <ul>
          <li>Təşkilatçının profilinə baxın: neçə fəaliyyət keçirib, özü haqqında nə yazıb.</li>
          <li>İlk görüşü həmişə ictimai, işıqlı və adamlı yerdə təyin edin: kafe, park, idman zalı.</li>
          <li>Yaxınlarınıza harada, kiminlə və nə vaxta qədər olacağınızı bildirin.</li>
          <li>Ev ünvanınızı, şəxsi sənədlərinizi və kart məlumatlarınızı paylaşmayın.</li>
        </ul>
        <h2>Görüş zamanı</h2>
        <ul>
          <li>Özünüzü narahat hiss edirsinizsə, izah vermədən ayrıla bilərsiniz.</li>
          <li>Xərci yerində, hamının gözü qarşısında bölün. Qabaqcadan pul köçürməyin.</li>
          <li>Səfərlərdə marşrutu və qayıdış vaxtını əvvəlcədən razılaşdırın.</li>
        </ul>
        <h2>Nəsə düz getmirsə</h2>
        <p>
          Təhlükə hiss edirsinizsə, dərhal <strong>112</strong> nömrəsinə zəng edin. Qaydaları pozan elan və ya istifadəçi
          gördükdə bizə bildirin, hesab yoxlanılır və lazım olduqda bağlanır.
        </p>
      </>
    ),
  },
  rules: {
    kicker: 'İstifadə qaydaları',
    title: 'İcma qaydaları',
    lead: 'Gənc+ istifadə etməklə aşağıdakı qaydalarla razılaşırsınız. Qaydalar hamının rahat vaxt keçirməsi üçündür.',
    body: (
      <>
        <h2>1. Hesab</h2>
        <p>
          Hesab yaradarkən öz adınızı və işlək email ünvanınızı göstərin. Hesabınızla edilən hərəkətlərə görə siz cavabdehsiniz,
          şifrənizi heç kimlə paylaşmayın.
        </p>
        <h2>2. Elanlar</h2>
        <ul>
          <li>Elan real, qanuni və hamıya açıq fəaliyyət üçün olmalıdır.</li>
          <li>Reklam, satış, pul toplama, siyasi təşviqat və ya tanışlıq elanları qadağandır.</li>
          <li>Vaxtı, məkanı və xərci düzgün yazın. Planlar dəyişərsə, elanı yeniləyin və ya ləğv edin.</li>
        </ul>
        <h2>3. Davranış</h2>
        <ul>
          <li>Hər kəsə hörmətlə yanaşın. Təhqir, təhdid və ayrı-seçkiliyə yol verilmir.</li>
          <li>Qoşulduğunuz fəaliyyətə gələ bilmirsinizsə, iştirakdan vaxtında imtina edin ki, yer başqasına qalsın.</li>
          <li>Alkoqol və ya təhlükəli fəaliyyətlərə yaşı çatmayanları cəlb etmək qadağandır.</li>
        </ul>
        <h2>4. Pozuntular</h2>
        <p>Qaydaları pozan elanlar xəbərdarlıq edilmədən silinə, təkrar pozuntularda isə hesab bağlana bilər.</p>
        <p className="muted small">Son yenilənmə: dekabr 2026</p>
      </>
    ),
  },
  privacy: {
    kicker: 'Məxfilik siyasəti',
    title: 'Məlumatlarınızla nə edirik',
    lead: 'Yalnız platformanın işləməsi üçün lazım olanı saxlayırıq və heç kimə satmırıq.',
    body: (
      <>
        <h2>Nə saxlayırıq</h2>
        <ul>
          <li>
            <strong>Hesab:</strong> ad, email, şəhər, özünüz haqqında yazdığınız mətn və maraqlarınız. Şifrə yalnız şifrələnmiş
            (hash) formada saxlanılır.
          </li>
          <li>
            <strong>Fəaliyyət:</strong> yaratdığınız elanlar və qoşulduğunuz fəaliyyətlər.
          </li>
          <li>
            <strong>Cihazınızda:</strong> giriş açarı və tema seçimi brauzerin yaddaşında saxlanılır. Reklam və izləmə cookie-ləri
            istifadə etmirik.
          </li>
        </ul>
        <h2>Kim nəyi görür</h2>
        <p>
          Adınız, şəhəriniz, özünüz haqqında yazdığınız mətn və açıq elanlarınız digər istifadəçilərə görünür. Qoşulduğunuz
          fəaliyyətin səhifəsində adınız iştirakçılar siyahısında göstərilir. Email ünvanınız heç kimə göstərilmir.
        </p>
        <h2>Silmək</h2>
        <p>
          <Link to="/settings">Hesab ayarlarından</Link> hesabınızı istənilən vaxt silə bilərsiniz. Bu zaman profiliniz, elanlarınız
          və iştiraklarınız birdəfəlik silinir.
        </p>
        <p className="muted small">Son yenilənmə: dekabr 2026</p>
      </>
    ),
  },
  help: {
    kicker: 'Kömək',
    title: 'Tez-tez verilən suallar',
    lead: 'Cavabını burada tapmadığınız sual olarsa, təhlükəsizlik və qaydalar səhifələrinə də baxın.',
    body: (
      <div className="faq">
        <details open>
          <summary>Elanı necə yerləşdirim?</summary>
          <p>
            Yuxarıdakı <Link to="/new">Yeni elan</Link> düyməsinə basın, kateqoriyanı, vaxtı, məkanı və neçə nəfər lazım olduğunu
            yazın. Hazır şablonlardan birini seçsəniz, bir dəqiqə də çəkmir.
          </p>
        </details>
        <details>
          <summary>“Artıq neçə nəfərsiniz” nə deməkdir?</summary>
          <p>
            Sizinlə birlikdə qrupda artıq olan insanların sayıdır. Məsələn, üç nəfərsiniz və dominoya bir nəfər lazımdırsa, 3 və 1
            yazın. Elanda 3/4 kimi görünəcək.
          </p>
        </details>
        <details>
          <summary>Elanı sonradan dəyişə bilərəmmi?</summary>
          <p>
            Bəli. Fəaliyyət başlamayıbsa, elan səhifəsində “Redaktə et” düyməsi ilə vaxtı, məkanı və digər məlumatları dəyişə
            bilərsiniz. Yer sayını artıq qoşulanların sayından az etmək olmaz.
          </p>
        </details>
        <details>
          <summary>Qoşuldum, amma gedə bilmirəm. Nə edim?</summary>
          <p>Fəaliyyətin səhifəsində “İştirakdan imtina et” düyməsinə basın. Yeriniz dərhal boşalır və başqası qoşula bilir.</p>
        </details>
        <details>
          <summary>Xərci kimə ödəyirəm?</summary>
          <p>
            Gənc+ ödəniş qəbul etmir. Elanda yazılan məbləğ təxminidir və görüş yerində iştirakçılar arasında bölünür. Qabaqcadan
            heç kimə pul köçürməyin.
          </p>
        </details>
        <details>
          <summary>Şifrəmi necə dəyişim və ya hesabımı necə silim?</summary>
          <p>
            <Link to="/settings">Hesab ayarları</Link> səhifəsində həm şifrəni dəyişə, həm də hesabı birdəfəlik silə bilərsiniz.
          </p>
        </details>
      </div>
    ),
  },
}

export default function InfoPage({ page }: { page: Page }) {
  const p = PAGES[page]
  return (
    <div className="info">
      <nav className="info-nav" aria-label="Məlumat səhifələri">
        {NAV.map((n) => (
          <Link key={n.key} to={n.to} className={n.key === page ? 'active' : ''}>
            {n.label}
          </Link>
        ))}
      </nav>
      <article className="info-body">
        <span className="kicker">{p.kicker}</span>
        <h1>
          <span className="line">
            <span>{p.title}</span>
          </span>
        </h1>
        <p className="info-lead">{p.lead}</p>
        <div className="prose">{p.body}</div>
      </article>
    </div>
  )
}
