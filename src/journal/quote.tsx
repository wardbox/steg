/** Words from an entry that changed a goal. */
export function Quote({ children }: { children: string }) {
  return (
    <span className='decoration-brand-accent underline decoration-[3px] underline-offset-[5px]'>
      {children}
    </span>
  )
}
