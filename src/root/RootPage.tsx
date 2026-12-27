import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from 'wasp/client/auth'
import { MotionConfig } from 'motion/react'
import { MotionProvider } from '../motion/motion-provider'
import { ThemeProvider } from './components/theme-provider'
import { Footer } from './components/footer'
import { Nav } from './components/nav'
import { ScrollToTop } from './components/scroll-to-top'
import { Toaster } from './components/toaster'
import { transitions } from '../motion/transitionPresets'
import './Root.css'
import '@fontsource-variable/schibsted-grotesk'
import '@fontsource-variable/schibsted-grotesk/wght-italic.css'

export default function Root() {
  const { data: user, isLoading } = useAuth()
  // The landing page runs the full width of the window.
  const wide = useLocation().pathname === '/'

  return (
    <MotionConfig reducedMotion='user' transition={transitions.snappy}>
      <ThemeProvider defaultTheme='light' storageKey='vite-ui-theme'>
        <MotionProvider>
          <div className='flex min-h-screen flex-col bg-background'>
            <header>
              <Nav user={user} userLoading={isLoading} wide={wide} />
            </header>
            <main className='flex-1'>
              <Outlet />
            </main>
            <Toaster />
            <ScrollToTop />
            <Footer wide={wide} />
          </div>
        </MotionProvider>
      </ThemeProvider>
    </MotionConfig>
  )
}
