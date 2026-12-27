import { Link } from 'wasp/client/router'
import { cn } from '../../lib/utils'

export function Footer({ wide }: { wide?: boolean }) {
  return (
    <footer
      className={cn(
        'w-full px-4',
        wide ? 'sm:px-[5%]' : 'mx-auto max-w-3xl sm:px-6',
      )}
    >
      <div className='flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-t py-6 text-sm'>
        <div className='flex flex-wrap gap-x-6'>
          <Link to='/privacy' className='py-2 hover:underline'>
            privacy
          </Link>
          <Link to='/terms' className='py-2 hover:underline'>
            terms
          </Link>
          <Link to='/support' className='py-2 hover:underline'>
            support
          </Link>
          <a
            href='https://github.com/wardbox/steg'
            target='_blank'
            rel='noreferrer'
            className='py-2 hover:underline'
          >
            github
          </a>
        </div>
        <span className='text-muted-foreground'>
          © {new Date().getFullYear()} steg
        </span>
      </div>
    </footer>
  )
}

export default Footer
