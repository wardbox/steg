import { type GoalCategory } from '@prisma/client'
import { cn } from '../../lib/utils'

/** One color per category, for its dots and for underlines in the journal. */
export const CATEGORY_COLORS: Record<
  GoalCategory,
  { fill: string; underline: string }
> = {
  HEALTH: { fill: 'bg-[#2f7d5b]', underline: 'border-[#2f7d5b]' },
  FINANCE: { fill: 'bg-[#8a7414]', underline: 'border-[#8a7414]' },
  CAREER: { fill: 'bg-[#b3402f]', underline: 'border-[#b3402f]' },
  EDUCATION: { fill: 'bg-[#2b6ea6]', underline: 'border-[#2b6ea6]' },
  PERSONAL: { fill: 'bg-[#6a55a8]', underline: 'border-[#6a55a8]' },
  SOCIAL: { fill: 'bg-[#b84d82]', underline: 'border-[#b84d82]' },
  CREATIVE: { fill: 'bg-[#c0691a]', underline: 'border-[#c0691a]' },
  OTHER: { fill: 'bg-[#6b6b6b]', underline: 'border-[#6b6b6b]' },
}

export const CATEGORIES = Object.keys(CATEGORY_COLORS) as GoalCategory[]

export function CategoryDot({
  category,
  className,
}: {
  category: GoalCategory
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'circle h-2.5 w-2.5 shrink-0',
        CATEGORY_COLORS[category].fill,
        className,
      )}
    />
  )
}

const MAX_DOTS = 12

/** One dot per step to the target, or a share of twelve for big targets. */
export function ProgressDots({
  category,
  value,
  target,
}: {
  category: GoalCategory
  value: number
  target: number
}) {
  const count = Math.min(target, MAX_DOTS)
  const filled = Math.min(count, Math.floor((value / target) * count))
  return (
    <span aria-hidden className='flex items-center gap-1'>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn(
            'circle h-2 w-2',
            i < filled ? CATEGORY_COLORS[category].fill : 'bg-muted',
          )}
        />
      ))}
    </span>
  )
}
