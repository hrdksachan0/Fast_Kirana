'use client'

import { useEffect, useMemo } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Home, Search, CircleUser, LayoutGrid, LucideIcon } from 'lucide-react'
import { motion } from 'framer-motion'
import { useUIStore } from '@/stores/ui-store'
import { cn } from '@/lib/utils'
import { triggerHaptic } from '@/lib/haptic'

interface NavItem {
  id: string
  label: string
  icon: LucideIcon
  href: string
  match: (path: string) => boolean
}

export function MobileBottomNav() {
  const pathname = usePathname()
  const setTabBarVisible = useUIStore((s) => s.setTabBarVisible)

  // Permanently docked like Flutter MainShell (never jumps or fights with floating cart/tracker pills)
  useEffect(() => {
    setTabBarVisible(true)
  }, [setTabBarVisible])

  const navTabs: NavItem[] = useMemo(() => [
    {
      id: 'home',
      label: 'Home',
      icon: Home,
      href: '/',
      match: (p: string) => p === '/' || p.startsWith('/?'),
    },
    {
      id: 'search',
      label: 'Search',
      icon: Search,
      href: '/search',
      match: (p: string) => p.startsWith('/search'),
    },
    {
      id: 'category',
      label: 'Category',
      icon: LayoutGrid,
      href: '/category',
      match: (p: string) => p.startsWith('/category'),
    },
    {
      id: 'account',
      label: 'Account',
      icon: CircleUser,
      href: '/account',
      match: (p: string) => p.startsWith('/account'),
    },
  ], [])

  const activeIndex = useMemo(() => {
    if (!pathname) return 0
    const idx = navTabs.findIndex(tab => tab.match(pathname))
    return idx >= 0 ? idx : 0
  }, [pathname, navTabs])

  // Suppress on focused checkout/order/staff routes
  if (
    !pathname ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/order/') ||
    pathname.startsWith('/picker') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/delivery') ||
    pathname === '/cart'
  ) {
    return null
  }

  return (
    <nav
      aria-label="Mobile navigation"
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
      className="fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-xl border-t border-zinc-200/80 dark:border-zinc-800/90 shadow-[0_-2px_10px_rgba(15,23,42,0.04)] dark:shadow-[0_-4px_14px_rgba(0,0,0,0.35)] md:hidden select-none"
    >
      <div className="relative h-[56px] max-w-[520px] mx-auto flex items-center">
        {/* Sliding Soft-Rose Active Capsule (Matches Flutter MainShell) */}
        <div className="absolute inset-0 pointer-events-none flex items-center">
          <motion.div
            className="flex items-center justify-center"
            style={{ width: '25%' }}
            animate={{ x: `${activeIndex * 100}%` }}
            transition={{
              type: 'spring',
              stiffness: 380,
              damping: 30,
              mass: 0.75,
            }}
          >
            <div className="w-[62px] h-[44px] rounded-[16px] bg-[#FEF2F2] dark:bg-rose-950/50" />
          </motion.div>
        </div>

        {/* 4 Docked Tabs */}
        <div className="relative z-10 w-full h-full flex items-center">
          {navTabs.map((tab, idx) => {
            const Icon = tab.icon
            const isActive = idx === activeIndex

            return (
              <Link
                key={tab.id}
                href={tab.href}
                onClick={() => triggerHaptic('light')}
                className="flex-1 flex flex-col items-center justify-center h-full outline-none cursor-pointer"
                aria-label={tab.label}
                aria-current={isActive ? 'page' : undefined}
                prefetch={tab.id === 'home' || tab.id === 'category'}
              >
                <motion.div
                  animate={{ scale: isActive ? 1.08 : 1 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 22 }}
                  className={cn(
                    "transition-colors duration-200",
                    isActive
                      ? "text-[#DC2626] dark:text-rose-400"
                      : "text-slate-400 dark:text-zinc-500"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-[21px] w-[21px]",
                      isActive ? "stroke-[2.3]" : "stroke-[1.8]"
                    )}
                  />
                </motion.div>
                <span
                  className={cn(
                    "text-[9.5px] mt-0.5 tracking-[-0.02em] leading-none transition-colors duration-200",
                    isActive
                      ? "text-[#DC2626] dark:text-rose-400 font-black"
                      : "text-slate-400 dark:text-zinc-500 font-semibold"
                  )}
                >
                  {tab.label}
                </span>
              </Link>
            )
          })}
        </div>
      </div>
    </nav>
  )
}
