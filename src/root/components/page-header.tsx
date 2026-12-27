import { Engraving } from './engraving'

/** The pink band at the top of a page, with the stegosaurus standing on its edge. */
export function PageHeader({ title }: { title: string }) {
  return (
    <div className='bg-brand-accent overflow-hidden'>
      <div className='relative mx-auto h-40 max-w-3xl px-4 sm:h-60 sm:px-6'>
        <h1 className='relative z-10 pt-2 text-[2.75rem] leading-tight sm:pt-6 sm:text-7xl'>
          {title}
        </h1>
        <Engraving
          sizes='(min-width: 640px) 390px, 240px'
          className='absolute -bottom-1 right-1 w-[240px] max-w-none sm:-bottom-1.5 sm:right-0 sm:w-[390px]'
        />
      </div>
    </div>
  )
}
