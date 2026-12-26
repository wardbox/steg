import { type GoalCategory } from '@prisma/client'
import { cn } from '../../lib/utils'

type Line = { letter: string; color: string; text: string; dot: string }

/** Each category is a subway line, in the official line colors. */
export const LINES: Record<GoalCategory, Line> = {
  HEALTH: {
    letter: 'H',
    color: 'bg-[#00933C]',
    text: 'text-white',
    dot: 'border-[#00933C]',
  },
  FINANCE: {
    letter: 'F',
    color: 'bg-[#FCCC0A]',
    text: 'text-black',
    dot: 'border-[#FCCC0A]',
  },
  CAREER: {
    letter: 'C',
    color: 'bg-[#EE352E]',
    text: 'text-white',
    dot: 'border-[#EE352E]',
  },
  EDUCATION: {
    letter: 'E',
    color: 'bg-[#FF6319]',
    text: 'text-white',
    dot: 'border-[#FF6319]',
  },
  PERSONAL: {
    letter: 'P',
    color: 'bg-[#0039A6]',
    text: 'text-white',
    dot: 'border-[#0039A6]',
  },
  SOCIAL: {
    letter: 'S',
    color: 'bg-[#996633]',
    text: 'text-white',
    dot: 'border-[#996633]',
  },
  CREATIVE: {
    letter: 'R',
    color: 'bg-[#B933AD]',
    text: 'text-white',
    dot: 'border-[#B933AD]',
  },
  OTHER: {
    letter: 'O',
    color: 'bg-[#808183]',
    text: 'text-white',
    dot: 'border-[#808183]',
  },
}

export const CATEGORIES = Object.keys(LINES) as GoalCategory[]

/** The round route symbol for a category. */
export function LineBullet({
  category,
  className,
}: {
  category: GoalCategory
  className?: string
}) {
  const { letter, color, text } = LINES[category]
  return (
    <span
      aria-hidden
      className={cn(
        'circle flex h-10 w-10 shrink-0 items-center justify-center text-xl font-bold leading-none tracking-normal',
        color,
        text,
        className,
      )}
    >
      {letter}
    </span>
  )
}

/** Progress as stops along the line: filled ones have been passed. */
export function Stops({
  category,
  value,
  target,
}: {
  category: GoalCategory
  value: number
  target: number
}) {
  const count = Math.min(target, 12)
  const passed = Math.min(count, Math.floor((value / target) * count))
  const { color, dot } = LINES[category]
  return (
    <span aria-hidden className='flex items-center'>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className='flex items-center'>
          {i > 0 && (
            <span
              className={cn('h-1 w-2 sm:w-3', i < passed ? color : 'bg-muted')}
            />
          )}
          <span
            className={cn(
              'circle h-3 w-3 border-2',
              i < passed ? cn(color, dot) : 'border-muted bg-background',
            )}
          />
        </span>
      ))}
    </span>
  )
}
