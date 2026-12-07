import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import type { Activity } from '../api'
import { dateParts, formatCost, spotsLeftText } from '../constants'
import { Avatar, CategoryLabel, OfficialBadge, Seats } from './ui'

type CardData = Pick<
  Activity,
  'category' | 'title' | 'startsAt' | 'district' | 'costAzn' | 'filled' | 'total' | 'spots' | 'joined' | 'isFull' | 'owner'
> &
  Partial<Pick<Activity, 'id' | 'isOwner' | 'isJoined' | 'place' | 'hidden'>>

/**
 * Listing card. `showDate` is off inside day-grouped lists, where the
 * group heading already says the day.
 */
export default function ActivityCard({
  a,
  preview,
  showDate = true,
  index = 0,
}: {
  a: CardData
  preview?: boolean
  showDate?: boolean
  /** Position in its list, for the staggered entrance. */
  index?: number
}) {
  const when = dateParts(a.startsAt)
  const left = a.spots - a.joined
  const day = when.rel ?? `${Number(when.day)} ${when.month}`

  const content = (
    <>
      <div className="a-card-top">
        <span className="a-card-time">
          {showDate && <span className="a-card-day">{day}</span>}
          {when.time}
        </span>
        <span className={`a-card-price ${a.costAzn === 0 ? 'free' : ''}`}>{formatCost(a.costAzn)}</span>
      </div>

      <h3 className="a-card-title">{a.title || 'Başlıq'}</h3>

      <div className="a-card-meta">
        <CategoryLabel category={a.category} short />
        <span className="dot-sep" aria-hidden />
        <span className="a-card-place">{a.district || 'Rayon'}</span>
      </div>

      <div className="a-card-foot">
        <Seats filled={a.filled} total={a.total} />
        <span className={`a-card-left ${a.hidden ? 'full' : a.isJoined ? 'joined' : a.isFull ? 'full' : left === 1 ? 'last' : ''}`}>
          {a.hidden ? 'Gizlədilib' : a.isJoined ? 'Qoşulmusunuz' : spotsLeftText(a.spots, a.joined)}
        </span>
      </div>

      <div className="a-card-owner">
        <Avatar name={a.owner.name} size="xs" />
        {a.isOwner ? 'Sizin elanınız' : a.owner.name}
        {a.owner.official && <OfficialBadge compact />}
      </div>
    </>
  )

  const cls = `a-card cat-${a.category} ${a.isFull && !a.isJoined ? 'is-full' : ''} ${preview ? 'pinned' : ''}`
  const style = { '--i': index } as CSSProperties
  if (preview || a.id === undefined)
    return (
      <div className={cls} style={style}>
        {content}
      </div>
    )
  return (
    <Link to={`/activity/${a.id}`} className={cls} style={style}>
      {content}
    </Link>
  )
}
