import { Outlet } from 'react-router-dom'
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
import '@fontsource-variable/inter'
import '@fontsource-variable/inter/wght-italic.css'

export default function Root() {
  const { data: user, isLoading } = useAuth()

  return (
    <MotionConfig reducedMotion='user' transition={transitions.snappy}>
      <ThemeProvider defaultTheme='light' storageKey='vite-ui-theme'>
        <MotionProvider>
          <div className='flex min-h-screen flex-col bg-background'>
            <header>
              <Nav user={user} userLoading={isLoading} />
            </header>
            <main className='flex-1'>
              <Outlet />
            </main>
            <Toaster />
            <ScrollToTop />
            <Footer />
          </div>
        </MotionProvider>
      </ThemeProvider>
    </MotionConfig>
  )
}
