import { Link } from 'wasp/client/router'
import { Button } from '../client/components/ui/button'
import {
  CATEGORY_COLORS,
  CategoryDot,
  ProgressDots,
} from '../goals/components/category'
import { cn } from '../lib/utils'

const FEATURES = [
  'Check in with a number, or a yes or no.',
  'See what still needs you today.',
  'Get an email only when you fall behind.',
]

const UPDATES = [
  { category: 'HEALTH', name: 'run', change: '+1', value: 2, target: 3 },
  {
    category: 'EDUCATION',
    name: 'read books',
    change: '+1',
    value: 5,
    target: 12,
  },
] as const

function Quote({
  category,
  children,
}: {
  category: keyof typeof CATEGORY_COLORS
  children: string
}) {
  return (
    <span
      className={cn('border-b-2 pb-0.5', CATEGORY_COLORS[category].underline)}
    >
      {children}
    </span>
  )
}

export default function Landing() {
  return (
    <div className='mx-auto max-w-3xl px-4 pb-20 pt-14 sm:px-6 sm:pt-20'>
      <h1 className='text-7xl leading-none sm:text-8xl'>steg</h1>
      <p className='mt-4 text-xl text-muted-foreground'>
        <span className='italic'>noun</span> /steːɡ/
      </p>

      <p className='mt-10 text-3xl leading-tight tracking-tight sm:text-4xl'>
        step{' '}
        <span className='text-lg italic tracking-normal text-muted-foreground'>
          [noun]
        </span>{' '}
        a stage in progress
      </p>
      <p className='mt-3 italic text-muted-foreground'>
        Humanity made a big step forward with the invention of the wheel.
      </p>

      <p className='mt-10 text-lg'>
        Track goals for the day, the week, the month or the year.
      </p>
      <div className='mt-5 flex flex-wrap items-center gap-x-5 gap-y-3'>
        <Button asChild className='h-12 rounded-none px-8 text-base'>
          <Link to='/signup'>sign up</Link>
        </Button>
        <span className='text-sm text-muted-foreground'>
          free and open source
        </span>
      </div>

      <section className='mt-20 grid gap-x-12 gap-y-6 border-t pt-8 sm:grid-cols-[1fr_2fr]'>
        <div>
          <h2 className='text-2xl'>in a sentence</h2>
          <p className='mt-2 text-muted-foreground'>
            Write about your day and your goals update themselves.
          </p>
        </div>
        <div>
          <p className='text-xl leading-9'>
            <Quote category='HEALTH'>three laps of the park before work</Quote>,
            legs are dead. <Quote category='EDUCATION'>finished Piranesi</Quote>{' '}
            in the bath, so good.
          </p>
          <ul className='mt-5'>
            {UPDATES.map(({ category, name, change, value, target }) => (
              <li
                key={name}
                className='flex flex-wrap items-center gap-x-3 gap-y-1 py-2'
              >
                <CategoryDot category={category} />
                <span>
                  {name}{' '}
                  <span className='tabular-nums text-muted-foreground'>
                    {change}
                  </span>
                </span>
                <span className='ml-auto flex items-center gap-3'>
                  <ProgressDots
                    category={category}
                    value={value}
                    target={target}
                  />
                  <span className='text-sm tabular-nums text-muted-foreground'>
                    {value} / {target}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className='mt-16 grid gap-x-12 gap-y-6 border-t pt-8 sm:grid-cols-[1fr_2fr]'>
        <h2 className='text-2xl'>in use</h2>
        <ul className='space-y-3 text-lg'>
          {FEATURES.map(feature => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>
      </section>
    </div>
  )
}
