import { Link } from 'wasp/client/router'
import { Button } from '../client/components/ui/button'
import { ProgressDots } from '../goals/components/progress-dots'
import { Quote } from '../journal/quote'
import { Engraving } from '../root/components/engraving'

const FEATURES = [
  'Check in with a number, or a yes or no.',
  'See what still needs you today.',
  'Get an email only when you fall behind.',
  'Free and open source.',
]

const UPDATES = [
  { name: 'run', value: 2, target: 3 },
  { name: 'read 12 books', value: 5, target: 12 },
]

export default function Landing() {
  return (
    <>
      <section className='bg-brand-accent relative overflow-hidden px-4 pt-6 sm:px-[5%] lg:min-h-[min(calc(100svh-4rem),50rem)]'>
        <div className='relative z-10 flex flex-col items-start lg:w-[22rem]'>
          <h1 className='text-[clamp(2.9rem,4.2vw,4.1rem)] leading-none'>
            Goals for the&nbsp;day, the&nbsp;week, the&nbsp;month
            or&nbsp;the&nbsp;year
          </h1>
          <p className='mt-6 max-w-[17rem] text-lg leading-snug'>
            Write about your day and your goals update themselves.
          </p>
          <Button asChild className='mt-6 h-[52px] px-7 text-lg'>
            <Link to='/signup'>sign up</Link>
          </Button>
        </div>
        <Engraving
          sizes='(min-width: 1440px) 1180px, (min-width: 1024px) 82vw, 108vw'
          alt='Engraving of a stegosaurus skeleton, 1896'
          className='-ml-[3%] mt-10 h-auto w-[108%] max-w-none lg:absolute lg:bottom-3 lg:right-0 lg:m-0 lg:w-[min(82%,1180px)]'
        />
      </section>

      <div className='grid gap-x-[8%] gap-y-14 px-4 py-16 sm:px-[5%] sm:py-20 lg:grid-cols-[3fr_2fr]'>
        <section>
          <h2 className='text-2xl'>an example entry</h2>
          <p className='mt-4 max-w-[36rem] text-xl leading-9'>
            <Quote>three laps of the park before work</Quote>, legs are dead.{' '}
            <Quote>finished Piranesi</Quote> in the bath, so good.
          </p>
          <ul className='mt-6 max-w-[36rem] border-b'>
            {UPDATES.map(({ name, value, target }) => (
              <li
                key={name}
                className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t py-3'
              >
                <span className='text-lg font-semibold'>
                  {name} <span className='font-normal tabular-nums'>+1</span>
                </span>
                <span className='flex items-center gap-2.5'>
                  <ProgressDots value={value} target={target} />
                  <span className='font-medium tabular-nums'>
                    {value} / {target}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2 className='text-2xl'>the rest of it</h2>
          <ul className='mt-4 space-y-3 text-lg'>
            {FEATURES.map(feature => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}
