import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, HandCoins, MapPinned, ShieldCheck } from 'lucide-react'
import { api, type SiteStats } from '../api'
import { CategoryIcon, useCategories } from '../categories'
import { CountUp, Reveal } from '../components/ui'
import { Marquee, Stamp } from '../components/NoticeBoard'

const STEPS = [
  { n: '01', title: 'Elan yerləşdir', text: 'Nə edəcəyinizi, harada, nə vaxt və neçə nəfər lazım olduğunu bir dəqiqədə yazın.' },
  { n: '02', title: 'İnsanlar qoşulur', text: 'Eyni şeylə maraqlanan gənclər bir kliklə qoşulur, boş yerlər real vaxtda azalır.' },
  { n: '03', title: 'Görüşürsünüz', text: 'Telefon arxasında yox, real həyatda, ictimai məkanda. Plan nəhayət baş tutur.' },
]

const VALUES = [
  {
    icon: MapPinned,
    title: 'Real görüş',
    text: 'Gənc+ söhbət proqramı deyil. Məqsəd ekranı bağlayıb insanlarla üz-üzə vaxt keçirməkdir.',
  },
  {
    icon: HandCoins,
    title: 'Pulsuz',
    text: 'Elan yerləşdirmək və qoşulmaq pulsuzdur. Xərc varsa, iştirakçılar arasında yerində bölünür.',
  },
  {
    icon: ShieldCheck,
    title: 'Təhlükəsiz',
    text: 'Elanlar moderasiya olunur, şikayətlərə baxılır, qaydaları pozan hesablar bloklanır.',
    link: { to: '/tehlukesizlik', label: 'Təhlükəsizlik qaydaları' },
  },
]

export default function About() {
  const { list } = useCategories()
  const [stats, setStats] = useState<SiteStats | null>(null)

  useEffect(() => {
    api.stats().then(setStats).catch(() => {})
  }, [])

  const fig = (n?: number) => (n === undefined ? '–' : <CountUp value={n} />)

  return (
    <div className="about">
      <section className="about-hero">
        <div>
          <span className="kicker">Haqqımızda</span>
          <h1>
            <span className="line">
              <span>Boş vaxtını yox,</span>
            </span>{' '}
            <span className="line">
              <em>həyatını doldur.</em>
            </span>
          </h1>
          <p className="about-lead">
            Gənc+ gənclərin real həyatda bir araya gəlməsi üçün açıq elan lövhəsidir. Nə etmək istədiyini yazırsan, eyni şeylə
            maraqlanan insanlar qoşulur.
          </p>
        </div>
        <Stamp text="GƏNC+ · BAKI · REAL GÖRÜŞLƏR ·" className="about-stamp">
          <strong>+</strong>
        </Stamp>
      </section>

      <dl className="figures about-figures">
        <div>
          <dt>Üzv</dt>
          <dd>{fig(stats?.members)}</dd>
        </div>
        <div>
          <dt>Açıq elan</dt>
          <dd>{fig(stats?.activities)}</dd>
        </div>
        <div>
          <dt>Qoşulma</dt>
          <dd>{fig(stats?.joins)}</dd>
        </div>
        <div>
          <dt>Kateqoriya</dt>
          <dd>{fig(stats?.categories ?? list.length)}</dd>
        </div>
      </dl>

      <Reveal className="about-story">
        <h2>Niyə yaratdıq?</h2>
        <div className="about-story-text">
          <p>
            Dominoya bir nəfər çatmır. Futbol meydançası tutulub, amma iki oyunçu yoxdur. Qəbələyə getmək istəyirsən, amma tək
            getmək istəmirsən. Belə vəziyyətlərdə adətən onlarla mesaj yazılır, qruplarda soruşulur, plan isə çox vaxt baş tutmur.
          </p>
          <p>
            Gənc+ bu axtarışı bir elana sığdırır. Kimin nə vaxt, harada və neçə nəfərlə nə etmək istədiyi bir lövhədə görünür,
            qalan iş isə bir klikdir.
          </p>
        </div>
      </Reveal>

      <section className="about-block">
        <h2>Necə işləyir</h2>
        <ol className="about-steps">
          {STEPS.map((s, i) => (
            <li key={s.n} className="pinned" style={{ ['--tilt' as string]: `${[-1.4, 1, -0.6][i]}deg`, ['--drop' as string]: `${0.1 + i * 0.12}s` }}>
              <span className="mono">{s.n}</span>
              <strong>{s.title}</strong>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="about-do">
        <div className="about-do-intro">
          <span className="kicker">Nələr edirik</span>
          <h2>
            <span className="about-do-n">{String(list.length).padStart(2, '0')}</span> istiqamət, bir lövhə.
          </h2>
          <p>
            Stolüstü oyundan dağ yürüşünə qədər: hər istiqamətdə gənclər öz planını elan edir, qalanlar qoşulur. Siyahı komandamız
            tərəfindən yenilənir.
          </p>
          <Link to="/#activities" className="btn">
            Bütün elanlar <ArrowRight size={16} />
          </Link>
        </div>

        <Reveal className="about-do-wrap">
          <ol className="about-do-list">
            {list.map((c, i) => {
              const n = stats?.byCategory[c.key] ?? 0
              return (
                <li key={c.key} style={{ ['--i' as string]: i }}>
                  <Link to={`/?category=${c.key}#activities`} className={`about-do-row cat-${c.key}`}>
                    <span className="about-do-idx mono">{String(i + 1).padStart(2, '0')}</span>
                    <span className="about-do-icon">
                      <CategoryIcon icon={c.icon} size={20} />
                    </span>
                    <span className="about-do-text">
                      <strong>{c.label}</strong>
                      <span>{c.hint}</span>
                    </span>
                    <span className={`about-do-count mono ${n ? '' : 'is-zero'}`}>
                      {stats ? (n ? `${n} açıq elan` : 'Hələ elan yoxdur') : ''}
                    </span>
                    <ArrowUpRight className="about-do-arrow" size={20} />
                  </Link>
                </li>
              )
            })}
          </ol>
        </Reveal>
      </section>

      <section className="about-block">
        <h2>Prinsiplərimiz</h2>
        <div className="about-values">
          {VALUES.map((v) => (
            <Reveal key={v.title} className="about-value">
              <v.icon size={22} strokeWidth={1.75} />
              <strong>{v.title}</strong>
              <p>{v.text}</p>
              {v.link && (
                <Link to={v.link.to} className="about-link">
                  {v.link.label} <ArrowRight size={14} />
                </Link>
              )}
            </Reveal>
          ))}
        </div>
      </section>

      <Marquee text="ELAN YERLƏŞDİR · QOŞUL · GÖRÜŞ ·" />

      <section className="about-cta">
        <div>
          <h2>Sualınız və ya təklifiniz var?</h2>
          <p className="muted">Əməkdaşlıq, tədbir ideyası və ya texniki problem: komandamız oxuyur və cavab yazır.</p>
        </div>
        <div className="about-cta-actions">
          <Link to="/elaqe" className="btn btn-primary btn-lg">
            Bizimlə əlaqə <ArrowRight size={17} />
          </Link>
          <Link to="/new" className="btn btn-lg">
            Elan yarat
          </Link>
        </div>
      </section>
    </div>
  )
}
