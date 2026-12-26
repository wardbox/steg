import { motion } from 'motion/react'
import { Link } from 'wasp/client/router'
import { useMotion } from '../motion/motion-provider'
import {
  fadeIn,
  staggerContainer,
  staggerItem,
} from '../motion/transitionPresets'
import { Button } from '../client/components/ui/button'
import { LineBullet, LINES, Stops } from '../goals/components/line-bullet'
import { cn } from '../lib/utils'

const STOPS = [
  { name: 'run', value: 3, target: 3, when: 'three times a week' },
  { name: 'drink water', value: 5, target: 8, when: 'eight glasses a day' },
  { name: 'climb', value: 1, target: 4, when: 'four times a month' },
]

const FEATURES = [
  'track daily, weekly, monthly and yearly goals',
  'write about your day and your goals update themselves',
  'get a gentle email only when you fall behind',
]

/** What a line looks like on the dashboard. */
function SampleLine() {
  return (
    <div aria-hidden className='relative'>
      <div className='flex items-center gap-4'>
        <LineBullet category='HEALTH' className='h-16 w-16 text-4xl' />
        <span className='text-4xl font-semibold tracking-tighter'>health</span>
      </div>
      <div className='relative'>
        <span
          className={cn(
            'absolute bottom-0 left-[26px] top-0 w-3',
            LINES.HEALTH.color,
          )}
        />
        {STOPS.map(({ name, value, target, when }) => (
          <div key={name} className='relative space-y-2 py-5 pl-20'>
            <span
              className={cn(
                'circle absolute left-4 top-6 h-8 w-8 border-[6px] border-foreground',
                value >= target ? 'bg-foreground' : 'bg-background',
              )}
            />
            <div className='text-2xl font-semibold tracking-tight'>{name}</div>
            <Stops category='HEALTH' value={value} target={target} />
            <div className='text-muted-foreground'>{when}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function Landing() {
  const { transition, key } = useMotion()

  return (
    <motion.div
      key={key}
      variants={staggerContainer}
      initial='hidden'
      animate='show'
      exit='exit'
      transition={transition}
      className='mx-auto grid max-w-5xl gap-x-16 gap-y-14 px-4 py-12 sm:px-6 md:grid-cols-[1.1fr_1fr] md:py-20'
    >
      <motion.section variants={fadeIn} className='space-y-8'>
        <div>
          <h1 className='text-8xl font-semibold leading-none sm:text-9xl'>
            steg
          </h1>
          <p className='mt-3 text-xl text-muted-foreground'>
            <span className='italic'>noun</span> /steːɡ/
          </p>
        </div>
        <p className='text-3xl font-semibold leading-tight tracking-tight'>
          step{' '}
          <span className='text-lg font-normal italic tracking-normal text-muted-foreground'>
            [noun]
          </span>{' '}
          a stage in progress
        </p>
        <ul className='space-y-2 text-lg'>
          {FEATURES.map(feature => (
            <motion.li key={feature} variants={staggerItem}>
              {feature}
            </motion.li>
          ))}
        </ul>
        <div className='space-y-3'>
          <Button asChild className='h-14 rounded-none px-10 text-lg'>
            <Link to='/signup'>sign up</Link>
          </Button>
          <p className='text-sm text-muted-foreground'>free and open source</p>
        </div>
      </motion.section>
      <motion.section variants={fadeIn}>
        <SampleLine />
      </motion.section>
    </motion.div>
  )
}
