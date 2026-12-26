import * as React from 'react'
import { useState } from 'react'
import { cn, usePrefetch } from '../../lib/utils'
import { Link } from 'wasp/client/router'
import { SignIn, SignOut, User as UserIcon, List } from '@phosphor-icons/react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '../../client/components/ui/sheet'
import { Button } from '../../client/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../client/components/ui/dropdown-menu'
import { logout } from 'wasp/client/auth'
import { type User } from 'wasp/entities'
import { Skeleton } from '../../client/components/ui/skeleton'

interface NavProps extends React.HTMLAttributes<HTMLElement> {
  user?: User | null
  userLoading?: boolean
}

const Nav = React.forwardRef<HTMLElement, NavProps>(
  ({ user, userLoading, ...props }, ref) => {
    const [open, setOpen] = useState(false)
    const [dropdownOpen, setDropdownOpen] = useState(false)
    const prefetch = usePrefetch()

    const handleNavigation = () => {
      setOpen(false)
    }

    return (
      <nav
        ref={ref}
        className={cn('w-full bg-black pt-3 text-white', props.className)}
        {...props}
      >
        <div className='mx-auto max-w-5xl px-4 sm:px-6'>
          <div className='flex h-16 items-center justify-between border-t-2 border-white'>
            <div className='flex items-center gap-5 sm:gap-8'>
              <Link
                to='/'
                className='flex items-center'
                onMouseEnter={() => prefetch('/', undefined, { assets: true })}
              >
                <span className='text-3xl font-semibold tracking-tighter'>
                  steg
                </span>
              </Link>
              <Link
                to='/dashboard'
                onMouseEnter={() =>
                  prefetch('/dashboard', undefined, { assets: true })
                }
                className='text-base text-white/80 hover:text-white'
              >
                dashboard
              </Link>
              <Link
                to='/journal'
                onMouseEnter={() =>
                  prefetch('/journal', undefined, { assets: true })
                }
                className='text-base text-white/80 hover:text-white'
              >
                journal
              </Link>
            </div>

            <div className='flex items-center gap-4'>
              {/* Desktop Menu */}
              <div className='hidden items-center md:flex'>
                {userLoading ? (
                  <Skeleton className='h-8 w-8' />
                ) : (
                  <div className='flex items-center animate-in fade-in'>
                    {user ? (
                      <DropdownMenu
                        open={dropdownOpen}
                        onOpenChange={setDropdownOpen}
                        modal={false}
                      >
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant='ghost'
                            size='icon'
                            aria-label='Account'
                            className='rounded-none hover:bg-white hover:text-black'
                          >
                            <UserIcon size={16} />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align='end'
                          className='rounded-none'
                        >
                          <Link
                            to='/profile/:id'
                            params={{ id: user.id }}
                            onMouseEnter={() =>
                              prefetch('/profile/:id', { id: user.id })
                            }
                            onClick={() => setDropdownOpen(false)}
                            className='cursor-pointer'
                          >
                            <DropdownMenuItem>profile</DropdownMenuItem>
                          </Link>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className='cursor-pointer text-destructive'
                            onClick={() => {
                              setDropdownOpen(false)
                              logout()
                            }}
                          >
                            <SignOut className='mr-2' size={16} />
                            log out
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : (
                      <div className='flex gap-2'>
                        <Button
                          asChild
                          variant='ghost'
                          className='rounded-none text-base hover:bg-white hover:text-black'
                        >
                          <Link to='/login' className='flex items-center gap-2'>
                            <SignIn size={16} />
                            log in
                          </Link>
                        </Button>
                        <Button
                          asChild
                          className='rounded-none bg-white text-base text-black hover:bg-white/85'
                        >
                          <Link to='/signup'>sign up</Link>
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Mobile Menu */}
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger asChild className='md:hidden'>
                  <Button
                    variant='ghost'
                    size='icon'
                    aria-label='Menu'
                    className='rounded-none hover:bg-white hover:text-black'
                  >
                    <List size={16} />
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side='right'
                  className='w-[300px] rounded-none p-0'
                >
                  <SheetHeader className='p-6'>
                    <SheetTitle className='text-lg font-medium tracking-tight'>
                      menu
                    </SheetTitle>
                  </SheetHeader>
                  <div className='flex flex-col gap-1 p-2'>
                    {userLoading ? (
                      <Skeleton className='h-8 w-full' />
                    ) : user ? (
                      <>
                        <Link
                          to='/profile/:id'
                          params={{ id: user.id }}
                          className='w-full p-4 text-left hover:bg-muted'
                          onClick={handleNavigation}
                        >
                          profile
                        </Link>
                        <button
                          onClick={() => {
                            logout()
                            handleNavigation()
                          }}
                          className='w-full p-4 text-left text-destructive hover:bg-muted'
                        >
                          log out
                        </button>
                      </>
                    ) : (
                      <div className='space-y-2 p-4'>
                        <Button
                          asChild
                          variant='outline'
                          className='h-11 w-full rounded-none text-base'
                        >
                          <Link to='/login'>log in</Link>
                        </Button>
                        <Button
                          asChild
                          className='h-11 w-full rounded-none text-base'
                        >
                          <Link to='/signup'>sign up</Link>
                        </Button>
                      </div>
                    )}
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </div>
      </nav>
    )
  },
)

Nav.displayName = 'Nav'

export { Nav }
