import { cn } from '../../lib/utils'

const MAX_DOTS = 12

/** One dot per step to the target, or a share of twelve for big targets. */
export function ProgressDots({
  value,
  target,
}: {
  value: number
  target: number
}) {
  const count = Math.min(target, MAX_DOTS)
  const filled = Math.min(count, Math.floor((value / target) * count))
  return (
    <span aria-hidden className='flex items-center gap-1 sm:gap-[5px]'>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn(
            'circle h-2 w-2 transition-colors duration-300 sm:h-[9px] sm:w-[9px]',
            i < filled ? 'bg-foreground' : 'bg-muted',
          )}
        />
      ))}
    </span>
  )
}
