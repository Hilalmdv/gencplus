import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { adminApi, type AdminCategory, type CategoryInput } from '../api'
import { CATEGORY_COLORS, CATEGORY_ICONS, CategoryIcon, useCategories } from '../categories'
import { toast } from '../fx'
import { ErrorView, Loader, errorKind } from '../components/Status'
import { useAdmin } from './AdminApp'
import { PageHead } from './shared'

const BLANK: CategoryInput = { label: '', short: '', hint: '', icon: 'sparkles', ...pick(CATEGORY_COLORS[6]) }

function pick(c: { color: string; colorDark: string }) {
  return { color: c.color, colorDark: c.colorDark }
}

export default function CategoriesPage() {
  const { version, changed } = useAdmin()
  const { reload } = useCategories()
  const [rows, setRows] = useState<AdminCategory[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [editing, setEditing] = useState<AdminCategory | 'new' | null>(null)
  const [removing, setRemoving] = useState<AdminCategory | null>(null)

  useEffect(() => {
    setError(null)
    adminApi.categories().then(setRows).catch(setError)
  }, [version])

  const after = (text: string) => {
    toast(text)
    changed()
    reload()
  }

  return (
    <>
      <PageHead title="Kateqoriyalar" sub="Elanların bölündüyü mövzular. Dəyişikliklər saytda dərhal görünür.">
        <button className="ad-btn ad-btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} /> Yeni kateqoriya
        </button>
      </PageHead>

      {error ? (
        <ErrorView compact kind={errorKind(error)} onRetry={changed} />
      ) : !rows ? (
        <Loader />
      ) : (
        <div className="ad-cats">
          {rows.map((c) => (
            <article key={c.key} className={`ad-catcard cat-${c.key}`}>
              <span className="ad-catcard-icon">
                <CategoryIcon icon={c.icon} size={22} />
              </span>
              <div className="ad-catcard-main">
                <strong>{c.label}</strong>
                <span>{c.hint || '–'}</span>
                <code>{c.key}</code>
              </div>
              <dl className="ad-catcard-nums">
                <div>
                  <dt>Aktiv</dt>
                  <dd>{c.live}</dd>
                </div>
                <div>
                  <dt>Cəmi elan</dt>
                  <dd>
                    {c.activities > 0 ? <Link to={`/?category=${c.key}#activities`} target="_blank">{c.activities}</Link> : 0}
                  </dd>
                </div>
                <div>
                  <dt>Maraqlanan</dt>
                  <dd>{c.fans}</dd>
                </div>
              </dl>
              <div className="ad-catcard-actions">
                <button className="ad-icon" onClick={() => setEditing(c)} title="Redaktə et" aria-label={`${c.label}: redaktə et`}>
                  <Pencil size={16} />
                </button>
                <button
                  className="ad-icon ad-icon-danger"
                  onClick={() => setRemoving(c)}
                  title="Sil"
                  aria-label={`${c.label}: sil`}
                  disabled={rows.length <= 1}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {rows && <p className="ad-count">{rows.length} kateqoriya</p>}

      {editing && (
        <CategoryEditor
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(label, isNew) => {
            setEditing(null)
            after(isNew ? `“${label}” kateqoriyası əlavə edildi` : 'Kateqoriya yeniləndi')
          }}
        />
      )}
      {removing && rows && (
        <DeleteCategory
          cat={removing}
          others={rows.filter((r) => r.key !== removing.key)}
          onClose={() => setRemoving(null)}
          onDone={(moved) => {
            setRemoving(null)
            after(moved ? `Kateqoriya silindi, ${moved} elan köçürüldü` : 'Kateqoriya silindi')
          }}
        />
      )}
    </>
  )
}

function useEscape(onClose: () => void, busy: boolean) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, busy])
}

function CategoryEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: AdminCategory | null
  onClose: () => void
  onSaved: (label: string, isNew: boolean) => void
}) {
  const [f, setF] = useState<CategoryInput>(
    initial
      ? { label: initial.label, short: initial.short, hint: initial.hint, icon: initial.icon, color: initial.color, colorDark: initial.colorDark }
      : BLANK,
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEscape(onClose, busy)
  const set = <K extends keyof CategoryInput>(k: K, v: CategoryInput[K]) => setF((s) => ({ ...s, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (f.label.trim().length < 2) return setError('Ad ən azı 2 simvol olmalıdır')
    setBusy(true)
    setError('')
    try {
      const body = { ...f, label: f.label.trim(), short: f.short.trim(), hint: f.hint.trim() }
      if (initial) await adminApi.updateCategory(initial.key, body)
      else await adminApi.createCategory(body)
      onSaved(body.label, !initial)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="ad-dialog-back" onMouseDown={() => !busy && onClose()}>
      <form
        className="ad-dialog ad-dialog-wide"
        role="dialog"
        aria-modal="true"
        aria-label={initial ? 'Kateqoriyanı redaktə et' : 'Yeni kateqoriya'}
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <div className="ad-dialog-head">
          <div>
            <span className="ad-dialog-kicker">{initial ? 'Redaktə' : 'Yeni kateqoriya'}</span>
            <strong>{f.label.trim() || 'Adsız kateqoriya'}</strong>
          </div>
          <button type="button" className="ad-icon" onClick={onClose} aria-label="Bağla" disabled={busy}>
            <X size={18} />
          </button>
        </div>

        <div className="ad-form-row">
          <label className="ad-input">
            <span>Ad</span>
            <input value={f.label} maxLength={40} onChange={(e) => set('label', e.target.value)} placeholder="Məs: Musiqi və konsert" autoFocus />
          </label>
          <label className="ad-input">
            <span>
              Qısa ad <em>filtrlərdə</em>
            </span>
            <input value={f.short} maxLength={16} onChange={(e) => set('short', e.target.value)} placeholder={f.label.split(' ')[0] || 'Musiqi'} />
          </label>
        </div>
        <label className="ad-input">
          <span>
            İzah <em>nümunələr</em>
          </span>
          <input value={f.hint} maxLength={60} onChange={(e) => set('hint', e.target.value)} placeholder="Məs: Konsert, cem-seans, karaoke" />
        </label>

        <fieldset className="ad-pickset">
          <legend>Rəng</legend>
          <div className="ad-swatches">
            {CATEGORY_COLORS.map((c) => (
              <button
                type="button"
                key={c.color}
                title={c.name}
                aria-label={c.name}
                aria-pressed={f.color === c.color}
                className={f.color === c.color ? 'on' : ''}
                style={{ background: c.color }}
                onClick={() => setF((s) => ({ ...s, ...pick(c) }))}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="ad-pickset">
          <legend>İkon</legend>
          <div className="ad-icons" style={{ ['--c' as string]: f.color }}>
            {Object.keys(CATEGORY_ICONS).map((name) => (
              <button
                type="button"
                key={name}
                aria-label={name}
                aria-pressed={f.icon === name}
                className={f.icon === name ? 'on' : ''}
                onClick={() => set('icon', name)}
              >
                <CategoryIcon icon={name} size={18} />
              </button>
            ))}
          </div>
        </fieldset>

        <div className="ad-catpreview" style={{ ['--c' as string]: f.color }}>
          <span className="ad-kicker">Önizləmə</span>
          <div>
            <span className="ad-catcard-icon">
              <CategoryIcon icon={f.icon} size={20} />
            </span>
            <span className="cat-label" style={{ ['--c' as string]: f.color }}>
              <i aria-hidden />
              {f.short.trim() || f.label.split(' ')[0] || 'Qısa ad'}
            </span>
          </div>
        </div>

        {error && <div className="ad-error">{error}</div>}
        <div className="ad-dialog-foot">
          <button type="button" className="ad-btn" onClick={onClose} disabled={busy}>
            İmtina
          </button>
          <button className="ad-btn ad-btn-primary" disabled={busy}>
            {busy ? 'Yadda saxlanılır…' : initial ? 'Yadda saxla' : 'Əlavə et'}
          </button>
        </div>
      </form>
    </div>
  )
}

function DeleteCategory({
  cat,
  others,
  onClose,
  onDone,
}: {
  cat: AdminCategory
  others: AdminCategory[]
  onClose: () => void
  onDone: (moved: number) => void
}) {
  const [moveTo, setMoveTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEscape(onClose, busy)
  const needsMove = cat.activities > 0

  const run = async () => {
    if (needsMove && !moveTo) return setError('Elanların köçürüləcəyi kateqoriyanı seçin')
    setBusy(true)
    setError('')
    try {
      const r = await adminApi.deleteCategory(cat.key, needsMove ? moveTo : undefined)
      onDone(r.moved)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="ad-dialog-back" onMouseDown={() => !busy && onClose()}>
      <div className="ad-dialog" role="dialog" aria-modal="true" aria-label="Kateqoriyanı sil" onMouseDown={(e) => e.stopPropagation()}>
        <div className="ad-dialog-head">
          <div>
            <span className="ad-dialog-kicker">Kateqoriyanı sil</span>
            <strong>{cat.label}</strong>
          </div>
          <button className="ad-icon" onClick={onClose} aria-label="Bağla" disabled={busy}>
            <X size={18} />
          </button>
        </div>
        <p className="ad-dialog-note">
          {needsMove
            ? `Bu kateqoriyada ${cat.activities} elan var. Silməzdən əvvəl onları başqa kateqoriyaya köçürmək lazımdır, elanlar özü silinmir.`
            : 'Bu kateqoriyada elan yoxdur.'}{' '}
          {cat.fans > 0 && `${cat.fans} istifadəçinin maraqlarından da çıxarılacaq.`}
        </p>
        {needsMove && (
          <label className="ad-input">
            <span>Elanları köçür</span>
            <select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              <option value="">Kateqoriya seçin…</option>
              {others.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <div className="ad-error">{error}</div>}
        <div className="ad-dialog-foot">
          <button className="ad-btn" onClick={onClose} disabled={busy}>
            İmtina
          </button>
          <button className="ad-btn ad-btn-danger" onClick={run} disabled={busy || (needsMove && !moveTo)}>
            {busy ? 'Silinir…' : needsMove ? 'Köçür və sil' : 'Sil'}
          </button>
        </div>
      </div>
    </div>
  )
}
