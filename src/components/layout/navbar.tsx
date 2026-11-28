'use client'
import { apiUrl } from '@/lib/api-url';

import Link from 'next/link'
import { Search, ShoppingBag, MapPin, User, ChevronDown, Sun, Moon, Heart, Mic, Check } from 'lucide-react'
import { useState, useEffect, useCallback, Suspense, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useRouter } from 'next/navigation'
import { triggerHaptic } from '@/lib/haptic'
import { playCartPop } from '@/lib/audio'
import { useCartStore } from '@/stores/cart-store'
import { useUIStore } from '@/stores/ui-store'
import { usePathname } from 'next/navigation'
import dynamic from 'next/dynamic'

const LocationPicker = dynamic(() => import('@/components/shared/location-picker').then(mod => mod.LocationPicker), {
  ssr: false
})
const SearchOverlay = dynamic(() => import('@/components/shared/search-overlay').then(mod => mod.SearchOverlay), {
  ssr: false
})

import { Logo } from '@/components/layout/logo'
import { useSession } from 'next-auth/react'
import { cn } from '@/lib/utils'
import { useTheme } from '@/providers/theme-provider'
import { TopProgressBar } from '@/components/shared/top-progress-bar'
import { NavratriSearch } from '@/components/home/navratri/navratri-search'
import { useCampaign } from '@/components/home/navratri/use-campaign'
import { toast } from 'sonner'

function getDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371 // Radius of the earth in km
  const dLat = (lat2 - lat1) * (Math.PI / 180)
  const dLon = (lon2 - lon1) * (Math.PI / 180)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c // Distance in km
}

const SEARCH_PLACEHOLDERS = [
  'Search for "milk"',
  'Search for "atta"',
  'Search for "chips"',
  'Search for "maggi"',
  'Search fresh fruits & veggies',
  'Search for "dairy milk"',
]

export function Navbar() {
  const router = useRouter()
  const pathname = usePathname()
  const campaignStoreId = useUIStore(s => s.activeStoreId)
  const campaign = useCampaign(campaignStoreId, pathname === '/')
  const isCategoryPage = pathname?.startsWith('/category/')
  const isCategoryDetail = Boolean(pathname && pathname.startsWith('/category/') && pathname !== '/category')
  const isFocusedPostCart = Boolean(
    pathname?.startsWith('/checkout') ||
    pathname?.startsWith('/order/') ||
    pathname?.startsWith('/order-success/') ||
    pathname?.startsWith('/doorstep-pay/')
  )
  const isStorefrontPage = pathname?.startsWith('/food/') || pathname?.startsWith('/restaurant') || pathname?.startsWith('/cafe') || pathname?.startsWith('/cart') || pathname?.startsWith('/checkout') || pathname?.startsWith('/account') || isCategoryPage
  const [isScrolled, setIsScrolled] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [placeholderIndex, setPlaceholderIndex] = useState(0)
  const [isListening, setIsListening] = useState(false)
  const totalItems = useCartStore((s) => s.getTotalItems())
  const subtotal = useCartStore((s) => s.getSubtotal())
  const toggleCart = useUIStore((s) => s.toggleCart)
  const selectedLocation = useUIStore((s) => s.selectedLocation)
  const userDistanceKm = useUIStore((s) => s.userDistanceKm)
  const isLocationServiceable = useUIStore((s) => s.isLocationServiceable)
  const isLocationPickerOpen = useUIStore((s) => s.isLocationPickerOpen)
  const setLocationPickerOpen = useUIStore((s) => s.setLocationPickerOpen)
  const isSearchOpen = useUIStore((s) => s.isSearchOpen)
  const setSearchOpen = useUIStore((s) => s.setSearchOpen)
  const hydrateLocation = useUIStore((s) => s.hydrateLocation)
  const setStoreStatus = useUIStore((s) => s.setStoreStatus)
  const setSettings = useUIStore((s) => s.setSettings)
  const settings = useUIStore((s) => s.settings) || {}
  const setSelectedLocation = useUIStore((s) => s.setSelectedLocation)
  const setUserCoords = useUIStore((s) => s.setUserCoords)
  const { data: session } = useSession()
  const { theme, toggleTheme } = useTheme()
  const [groceryMartOpen, setGroceryMartOpen] = useState(true)
  const [cafeOpen, setCafeOpen] = useState(true)
  const [restaurantOpen, setRestaurantOpen] = useState(true)
  const [mounted, setMounted] = useState(false)
  const prevGroceryOpenRef = useRef<boolean | null>(null)
  const prevCafeOpenRef = useRef<boolean | null>(null)
  const prevRestaurantOpenRef = useRef<boolean | null>(null)
  const lastFetchRef = useRef(0)

  const getDashboardLink = useCallback(() => {
    if (!session?.user) return '/account'
    const role = session.user.role
    const email = (session.user.email || '').toLowerCase().trim()
    const phone = ((session.user as any).phone || '').replace(/\D/g, '')

    if (
      (role as string) === 'ADMIN' ||
      (role as string) === 'SUPER_ADMIN' ||
      email === 'hardiksachan26@gmail.com' ||
      email === 'yuvrajyadavgtm26@gmail.com'
    ) {
      return '/admin'
    }

    switch (role) {
      case 'RESTAURANT_OWNER': return '/restaurant-kitchen'
      case 'CHEF':
        if (email.startsWith('restaurant')) return '/restaurant-kitchen'
        return '/cafe-kitchen'
      case 'PICKER': return '/picker'
      case 'DELIVERY': return '/delivery'
      default: return '/account'
    }
  }, [session])

  useEffect(() => {
    setMounted(true)
  }, [])





  const fetchStatus = useCallback(() => {
    lastFetchRef.current = Date.now()
    const currentStoreId = useUIStore.getState().activeStoreId
    const storeParam = currentStoreId && currentStoreId !== 'all' ? `?storeId=${encodeURIComponent(currentStoreId)}` : ''
    fetch(`${apiUrl()}/api/store-status${storeParam}`)
      .then(res => res.json())
      .then(data => {
        const gOpen = data.grocery_mart_open !== 'false'
        const cOpen = data.cafe_open !== 'false'
        const rOpen = data.restaurant_open !== 'false'
        const radius = data.delivery_radius ? parseFloat(data.delivery_radius) : 2.0
        const storeLat = data.store_lat ? parseFloat(data.store_lat) : 26.1534185
        const storeLng = data.store_lng ? parseFloat(data.store_lng) : 80.1714024

        // Parse category statuses
        const categoryStatus: Record<string, boolean> = {}
        Object.keys(data).forEach((key) => {
          if (key.startsWith('category_open_')) {
            const slug = key.replace('category_open_', '')
            categoryStatus[slug] = data[key] === 'true'
          }
        })

        // Trigger alerts on opening transition
        if (prevGroceryOpenRef.current !== null && prevGroceryOpenRef.current === false && gOpen === true) {
          triggerHaptic('success')
          toast.success('🏪 Grocery Mart is now OPEN! Order your fresh groceries now.', {
            duration: 6000,
            id: 'grocery-mart-opened-alert',
          })
          playCartPop()
        }

        if (prevCafeOpenRef.current !== null && prevCafeOpenRef.current === false && cOpen === true) {
          triggerHaptic('success')
          toast.success('☕ FastMinute Cafe is now OPEN! Order fresh sandwiches & coffee now.', {
            duration: 6000,
            id: 'cafe-opened-alert',
          })
          playCartPop()
        }

        if (prevRestaurantOpenRef.current !== null && prevRestaurantOpenRef.current === false && rOpen === true) {
          triggerHaptic('success')
          toast.success('🍳 Wedson Restaurant is now OPEN! Order hot meals & combos now.', {
            duration: 6000,
            id: 'restaurant-opened-alert',
          })
          playCartPop()
        }

        // Trigger alerts on closing transition
        if (prevGroceryOpenRef.current !== null && prevGroceryOpenRef.current === true && gOpen === false) {
          triggerHaptic('warning')
          toast.error('🏪 Grocery Mart has been temporarily closed by admin.', {
            duration: 6000,
            id: 'grocery-mart-closed-alert',
          })
        }

        if (prevCafeOpenRef.current !== null && prevCafeOpenRef.current === true && cOpen === false) {
          triggerHaptic('warning')
          toast.error('🍽️ A.S. Restaurant kitchen has been temporarily closed by admin.', {
            id: 'cafe-closed-alert',
            duration: 3000,
          })
        }

        if (prevRestaurantOpenRef.current !== null && prevRestaurantOpenRef.current === true && rOpen === false) {
          triggerHaptic('warning')
          toast.error('🍳 Wedson Restaurant has been temporarily closed by admin.', {
            duration: 6000,
            id: 'restaurant-closed-alert',
          })
        }

        prevGroceryOpenRef.current = gOpen
        prevCafeOpenRef.current = cOpen
        prevRestaurantOpenRef.current = rOpen
        
        setGroceryMartOpen(gOpen)
        setCafeOpen(cOpen)
        setRestaurantOpen(rOpen)
        setStoreStatus(gOpen, cOpen, rOpen, radius, categoryStatus)
        setSettings(data)

        // Automatically set default location if not set, without intrusive geolocation prompts
        const currentLoc = useUIStore.getState().selectedLocation
        if (!currentLoc || currentLoc === 'Select Location') {
          const fallbackArea = "Ghatampur Market"
          setSelectedLocation(fallbackArea)
          setUserCoords({ lat: storeLat, lng: storeLng })
        }
      })
      .catch(err => console.error('Error loading store status/location in navbar:', err))
  }, [setSelectedLocation, setSettings, setStoreStatus, setUserCoords])

  const fetchStatusThrottled = useCallback(() => {
    const now = Date.now()
    if (now - lastFetchRef.current < 60000) return
    lastFetchRef.current = now
    fetchStatus()
  }, [fetchStatus])

  useEffect(() => {
    hydrateLocation()

    // Initial full settings hydration so distance tiers & financial rules are immediately available
    fetch(`${apiUrl()}/api/settings`)
      .then((res) => res.json())
      .then((data) => {
        if (data && typeof data === 'object') {
          setSettings(data)
        }
      })
      .catch((err) => console.error('Error hydrating full settings in navbar:', err))

    // Initial store operational status fetch
    fetchStatus()

    // Background polling (every 180 seconds) only when tab is visible to avoid Vercel resource exhaustion
    const statusInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchStatus()
      }
    }, 180000)

    // Re-fetch status immediately when user refocusses or returns to the window tab
    const handleFocus = () => {
      fetchStatusThrottled()
    }
    window.addEventListener('focus', handleFocus)

    // Re-fetch status immediately when tab becomes visible
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchStatusThrottled()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      clearInterval(statusInterval)
      window.removeEventListener('focus', handleFocus)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }

  }, [hydrateLocation, fetchStatus, fetchStatusThrottled])

  const handleScroll = useCallback(() => {
    setIsScrolled(window.scrollY > 36)
  }, [])

  const [isCartBouncing, setIsCartBouncing] = useState(false)

  useEffect(() => {
    const handleBounce = () => {
      setIsCartBouncing(true)
      setTimeout(() => setIsCartBouncing(false), 350)
    }
    window.addEventListener('cart-bounce', handleBounce)
    return () => window.removeEventListener('cart-bounce', handleBounce)
  }, [])

  useEffect(() => {
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [handleScroll])

  useEffect(() => {
    const interval = setInterval(() => {
      setPlaceholderIndex((prev) => (prev + 1) % SEARCH_PLACEHOLDERS.length)
    }, 3000)
    return () => clearInterval(interval)
  }, [])

  const handleVoiceSearch = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    triggerHaptic('light')
    const SpeechRecognition = (typeof window !== 'undefined') && ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
    if (!SpeechRecognition) {
      setSearchOpen(true)
      return
    }
    try {
      const recognition = new SpeechRecognition()
      recognition.lang = 'en-IN'
      recognition.interimResults = false
      recognition.maxAlternatives = 1
      setIsListening(true)
      toast.info('Listening... Speak what you need', { id: 'voice-search', duration: 4000 })
      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim()
        setIsListening(false)
        if (transcript) {
          toast.dismiss('voice-search')
          const storeId = useUIStore.getState().activeStoreId || 'hub-209206'
          router.push(`/search?q=${encodeURIComponent(transcript)}&storeId=${encodeURIComponent(storeId)}`)
        }
      }
      recognition.onerror = () => {
        setIsListening(false)
        toast.dismiss('voice-search')
        setSearchOpen(true)
      }
      recognition.onend = () => {
        setIsListening(false)
      }
      recognition.start()
    } catch {
      setIsListening(false)
      setSearchOpen(true)
    }
  }, [router, setSearchOpen])

  const displayLocation = (selectedLocation || 'Select Location')
    .replace(/\s+Central\s+Hub/i, '')
    .trim()

  const hasValidDistance =
    mounted &&
    isLocationServiceable &&
    userDistanceKm !== null &&
    userDistanceKm !== undefined &&
    !isNaN(Number(userDistanceKm)) &&
    Number(userDistanceKm) > 0 &&
    Number(userDistanceKm) <= 15

  if (pathname?.startsWith('/food/')) {
    return null
  }

  return (
    <>
      <nav
        data-site-navbar
        className={cn(
          "fixed top-0 left-0 right-0 z-50 transition-colors duration-200 border-b bg-white dark:bg-zinc-950",
          (isCategoryDetail || isFocusedPostCart) && "hidden md:block",
          isScrolled
            ? "border-zinc-200/80 dark:border-zinc-800/90 shadow-[0_2px_10px_rgba(15,23,42,0.04)] py-2"
            : "border-zinc-100 dark:border-zinc-900 py-2"
        )}
      >
        <div className="mx-auto max-w-7xl px-3.5 sm:px-4">
          {/* Mobile Header (App-Matched 2 Rows; Row 1 collapses smoothly on scroll so only Search + Grocery/Food stay pinned) */}
          <div className="flex flex-col md:hidden animate-fade-in">
            <div
              className={cn(
                "flex items-center justify-between w-full gap-2.5 transition-all duration-200 overflow-hidden",
                !isStorefrontPage && isScrolled
                  ? "max-h-0 opacity-0 mb-0 pointer-events-none"
                  : !isStorefrontPage
                  ? "max-h-12 opacity-100 mb-2"
                  : "max-h-12 opacity-100"
              )}
            >
              {/* Left: FastMinute Logo + Delivering To [Location] + Distance Pill */}
              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                <Link href="/" className="flex items-center shrink-0 active:scale-95 transition-transform">
                  <Logo simple={true} showText={false} className="h-9 w-9" />
                </Link>
                <button
                  onClick={() => {
                    triggerHaptic('light')
                    setLocationPickerOpen(true)
                  }}
                  className="flex flex-col items-start text-left cursor-pointer group min-w-0 flex-1"
                >
                  <span className="text-[10.5px] font-extrabold text-[#E11D48] dark:text-rose-400 tracking-tight flex items-center gap-1.5 leading-none">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E11D48] shrink-0" />
                    Delivering to
                  </span>
                  <div className="flex items-center gap-1 mt-0.5 w-full min-w-0">
                    <span className="text-[14.5px] font-black text-[#1A1A2E] dark:text-white leading-tight truncate max-w-[165px]">
                      {displayLocation}
                    </span>
                    <ChevronDown size={15} className="text-[#1A1A2E] dark:text-zinc-300 shrink-0 stroke-[2.5]" />
                    {hasValidDistance && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-[9.5px] font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
                        <Check size={9} className="stroke-[3]" />
                        {Number(userDistanceKm).toFixed(1)} km
                      </span>
                    )}
                  </div>
                </button>
              </div>

              {/* Top Right Actions: Theme Toggle & Quick Account */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => {
                    toggleTheme()
                    triggerHaptic('light')
                  }}
                  className="h-9 w-9 rounded-full bg-white dark:bg-zinc-900 border border-slate-100 dark:border-zinc-800 shadow-[0_2px_8px_rgba(15,23,42,0.05)] flex items-center justify-center active:scale-95 transition-transform shrink-0"
                  aria-label="Toggle theme"
                >
                  {theme === 'dark' ? (
                    <Sun size={16} className="text-amber-500" />
                  ) : (
                    <Moon size={16} className="text-slate-600" />
                  )}
                </button>
                <Link
                  href={getDashboardLink()}
                  onClick={() => triggerHaptic('light')}
                  className="h-9 w-9 rounded-full bg-white dark:bg-zinc-900 border border-slate-100 dark:border-zinc-800 shadow-[0_2px_8px_rgba(15,23,42,0.05)] flex items-center justify-center active:scale-95 transition-transform shrink-0 relative"
                  aria-label="Account"
                >
                  <User size={16} className="text-slate-700 dark:text-zinc-300 stroke-[2.2]" />
                  {session?.user && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#00B140] ring-2 ring-white dark:ring-zinc-900" />
                  )}
                </Link>
              </div>
            </div>

            {/* Bottom Row: App-Style Ambient Search Pill with Red Lens + Rotating Placeholder + Voice Mic */}
            {!isStorefrontPage && (
              pathname === '/' && campaign.enabled ? (
                <NavratriSearch data={campaign} onSearch={() => setSearchOpen(true)} />
              ) : (
                <div
                  onClick={() => {
                    triggerHaptic('light')
                    setSearchOpen(true)
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSearchOpen(true)
                  }}
                  className="w-full h-[44px] px-2.5 rounded-[26px] bg-white dark:bg-zinc-900 border border-zinc-200/85 dark:border-zinc-800 shadow-[0_2px_8px_rgba(15,23,42,0.04)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.28)] flex items-center gap-2.5 cursor-pointer active:scale-[0.99] transition-transform"
                >
                  {/* Circular Ambient Search Lens Badge */}
                  <div className="w-7 h-7 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-100 dark:border-rose-900/60 flex items-center justify-center shrink-0">
                    <Search size={14} className="text-[#E20A22] dark:text-rose-400 stroke-[2.5]" />
                  </div>

                  {/* Animated Cross-Fading Placeholder */}
                  <div className="flex-1 min-w-0 h-5 relative overflow-hidden flex items-center">
                    <AnimatePresence mode="wait">
                      <motion.span
                        key={SEARCH_PLACEHOLDERS[placeholderIndex]}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.22, ease: 'easeOut' }}
                        className="text-[13px] font-medium text-slate-400 dark:text-zinc-400 truncate block w-full text-left"
                      >
                        {SEARCH_PLACEHOLDERS[placeholderIndex]}
                      </motion.span>
                    </AnimatePresence>
                  </div>

                  {/* Circular Ambient Voice Mic Button */}
                  <button
                    type="button"
                    onClick={handleVoiceSearch}
                    aria-label="Voice search"
                    className={cn(
                      "w-7 h-7 rounded-full flex items-center justify-center shrink-0 border transition-all active:scale-90",
                      isListening
                        ? "bg-[#E20A22] border-[#E20A22] text-white animate-pulse"
                        : "bg-rose-50 dark:bg-rose-950/50 border-rose-200/70 dark:border-rose-900/60 text-[#E20A22] dark:text-rose-400"
                    )}
                  >
                    <Mic size={14} className="stroke-[2.4]" />
                  </button>
                </div>
              )
            )}
          </div>

          {/* Desktop Header (1 Row — App Visual Language + Spacious Desktop Ergonomics) */}
          <div className="hidden md:flex items-center justify-between gap-5 h-14 animate-fade-in">
            {/* Left side: Logo & Delivering To Location */}
            <div className="flex items-center gap-3 shrink-0">
              <Link href="/" className="flex items-center shrink-0">
                <Logo />
              </Link>
              <div className="h-8 w-[1px] bg-slate-200 dark:bg-zinc-800 mx-0.5" />
              <button
                onClick={() => setLocationPickerOpen(true)}
                className="flex flex-col items-start hover:opacity-85 transition-opacity text-left cursor-pointer group shrink-0 max-w-[230px]"
              >
                <span className="text-[10.5px] font-extrabold text-[#E11D48] dark:text-rose-400 tracking-tight flex items-center gap-1.5 leading-none">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E11D48] shrink-0" />
                  Delivering to
                </span>
                <span className="text-[13.5px] font-black text-[#1A1A2E] dark:text-white group-hover:text-[#E20A22] transition-colors flex items-center gap-1 mt-0.5 w-full">
                  <span className="truncate max-w-[145px]">
                    {displayLocation}
                  </span>
                  <ChevronDown size={14} className="text-slate-500 shrink-0 group-hover:translate-y-0.5 transition-transform" />
                  {hasValidDistance && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-[9.5px] font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
                      {Number(userDistanceKm).toFixed(1)} km
                    </span>
                  )}
                </span>
              </button>
            </div>

            {/* Center: Ambient Search Pill with Red Lens + Rotating Placeholder + Voice Mic + ⌘K */}
            {pathname === '/' && campaign.enabled ? (
              <div className="flex-1 max-w-xl"><NavratriSearch data={campaign} onSearch={() => setSearchOpen(true)} /></div>
            ) : (
            <div
              onClick={() => setSearchOpen(true)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setSearchOpen(true)
              }}
              className="flex-1 max-w-xl h-[44px] px-2.5 rounded-[26px] bg-white dark:bg-zinc-900/90 border border-zinc-200/85 dark:border-zinc-800 shadow-[0_2px_8px_rgba(15,23,42,0.04)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.28)] hover:border-zinc-300 dark:hover:border-zinc-700 flex items-center gap-2.5 cursor-pointer group transition-all"
            >
              <div className="w-7 h-7 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-100 dark:border-rose-900/60 flex items-center justify-center shrink-0">
                <Search size={14} className="text-[#E20A22] dark:text-rose-400 stroke-[2.5]" />
              </div>
              <div className="flex-1 min-w-0 h-5 relative overflow-hidden flex items-center">
                <AnimatePresence mode="wait">
                  <motion.span
                    key={SEARCH_PLACEHOLDERS[placeholderIndex]}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="text-[13px] font-medium text-slate-400 dark:text-zinc-400 truncate block w-full text-left"
                  >
                    {SEARCH_PLACEHOLDERS[placeholderIndex]}
                  </motion.span>
                </AnimatePresence>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-[9.5px] font-black text-slate-500 dark:text-zinc-400 border border-slate-200/70 dark:border-zinc-700/60 select-none pointer-events-none">
                ⌘K
              </span>
              <button
                type="button"
                onClick={handleVoiceSearch}
                aria-label="Voice search"
                className={cn(
                  "w-7 h-7 rounded-full flex items-center justify-center shrink-0 border transition-all cursor-pointer",
                  isListening
                    ? "bg-[#E20A22] border-[#E20A22] text-white animate-pulse"
                    : "bg-rose-50 dark:bg-rose-950/50 border-rose-200/70 dark:border-rose-900/60 text-[#E20A22] dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60"
                )}
              >
                <Mic size={14} className="stroke-[2.4]" />
              </button>
            </div>
            )}

            <div className="flex items-center gap-3.5 shrink-0">
              <Link
                href="/faq"
                className="hidden lg:flex items-center gap-1.5 px-3 py-2 rounded-full bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-[11px] font-black tracking-tight transition-all duration-300 shadow-2xs hover:scale-105"
                title={`Delivery Fee Tiers: 0-2km ₹${settings.delivery_threshold_tier1 || '149'}+ | 2-3km ₹${settings.delivery_threshold_tier2 || '249'}+ | 3-5km ₹${settings.delivery_threshold_tier3 || '349'}+`}
              >
                <span>⚡</span>
                <span>Free Delivery ₹{settings.delivery_threshold_tier1 || settings.grocery_free_delivery_threshold || '149'}+</span>
              </Link>

              <button
                onClick={() => {
                  toggleTheme()
                  if (typeof window !== 'undefined' && 'vibrate' in navigator) {
                    navigator.vibrate(12)
                  }
                }}
                className="p-2.5 rounded-full border border-zinc-200/60 dark:border-zinc-800/50 bg-zinc-50/30 dark:bg-zinc-900/20 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/50 dark:hover:bg-zinc-900/40 hover:border-zinc-300 dark:hover:border-zinc-700 hover:text-rose-500 transition-all duration-300 shadow-[0_2px_8px_rgba(0,0,0,0.01)]"
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? (
                  <Sun size={17} className="text-amber-500 animate-pulse-gentle" />
                ) : (
                  <Moon size={17} className="text-indigo-600" />
                )}
              </button>
              
              <Link
                href={getDashboardLink()}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full border border-zinc-200/60 dark:border-zinc-800/50 bg-zinc-50/30 dark:bg-zinc-900/20 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100/50 dark:hover:bg-zinc-900/40 hover:border-zinc-300 dark:hover:border-zinc-700 hover:text-rose-500 transition-all duration-300 cursor-pointer group shadow-[0_2px_8px_rgba(0,0,0,0.01)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.03)]"
              >
                <User size={16} className="group-hover:scale-105 transition-transform stroke-[2.2]" />
                <span className="text-xs font-black tracking-tight">
                  {session?.user ? (session.user.role === 'USER' ? 'Account' : 'Console') : 'Login'}
                </span>
              </Link>

              {session?.user?.role && session.user.role !== 'USER' && (
                <Link
                  href="/account"
                  className="flex items-center gap-2 px-4 py-2.5 rounded-full border border-zinc-200/60 dark:border-zinc-800/50 bg-zinc-50/30 dark:bg-zinc-900/20 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100/50 dark:hover:bg-zinc-900/40 hover:border-zinc-300 dark:hover:border-zinc-700 hover:text-rose-500 transition-all duration-300 cursor-pointer group shadow-[0_2px_8px_rgba(0,0,0,0.01)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.03)]"
                >
                  <User size={16} className="group-hover:scale-105 transition-transform stroke-[2.2]" />
                  <span className="text-xs font-black tracking-tight">Account</span>
                </Link>
              )}

              {!mounted || totalItems === 0 ? (
                <button
                  onClick={toggleCart}
                  className="flex items-center gap-2 px-4.5 py-2.5 rounded-full border border-zinc-200/60 dark:border-zinc-800/50 bg-zinc-50/30 dark:bg-zinc-900/20 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100/50 dark:hover:bg-zinc-900/40 hover:border-zinc-300 dark:hover:border-zinc-700 hover:text-rose-500 transition-all duration-300 font-black text-xs cursor-pointer group shadow-[0_2px_8px_rgba(0,0,0,0.01)]"
                >
                  <ShoppingBag size={16} className="group-hover:scale-105 transition-transform stroke-[2.2]" />
                  <span>Cart</span>
                </button>
              ) : (
                <button
                  onClick={toggleCart}
                  className={cn(
                    "flex items-center gap-2 px-4.5 py-2.5 rounded-full bg-[#00b140] hover:bg-[#009b35] text-white font-extrabold text-xs transition-all duration-300 shadow-md shadow-emerald-500/10 hover:shadow-emerald-500/20 cursor-pointer relative",
                    isCartBouncing && "scale-105"
                  )}
                  id="navbar-cart-icon"
                >
                  <ShoppingBag size={16} className="stroke-[2.5]" />
                  <span>Cart</span>
                  <span className="bg-white text-[#00b140] text-[10px] font-black h-5 px-1.5 rounded-full flex items-center justify-center min-w-[20px] ml-1">
                    {totalItems}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>


        <Suspense fallback={null}>
          <TopProgressBar />
        </Suspense>
      </nav>

      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setIsMobileMenuOpen(false)}>
          <div
            className="absolute left-0 top-0 w-72 h-full bg-white dark:bg-zinc-950 border-r border-zinc-100 dark:border-zinc-900/50 shadow-xl p-4 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => { setLocationPickerOpen(true); setIsMobileMenuOpen(false) }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 md:hover:bg-zinc-100 dark:md:hover:bg-zinc-900 active:bg-zinc-100 dark:active:bg-zinc-900/60 transition-colors cursor-pointer"
            >
              <MapPin size={18} className="text-primary" />
              <div className="text-left">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Deliver to</p>
                <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">{selectedLocation}</p>
              </div>
            </button>
            <Link 
              href={getDashboardLink()} 
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 md:hover:bg-zinc-100 dark:md:hover:bg-zinc-900 active:bg-zinc-100 dark:active:bg-zinc-900/60 transition-colors" 
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <User size={18} className="text-zinc-500 dark:text-zinc-400" />
              <span className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
                {session?.user?.role && session.user.role !== 'USER' ? 'My Console' : 'My Account'}
              </span>
            </Link>
            <Link
              href="/account/orders"
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 md:hover:bg-zinc-100 dark:md:hover:bg-zinc-900 active:bg-zinc-100 dark:active:bg-zinc-900/60 transition-colors"
              onClick={() => setIsMobileMenuOpen(false)}
            >
              <ShoppingBag size={18} className="text-zinc-500 dark:text-zinc-400" />
              <span className="text-sm font-bold text-zinc-800 dark:text-zinc-200">My Orders</span>
            </Link>
            {session?.user?.role === 'USER' && (
              <Link
                href="/account/wishlist"
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 md:hover:bg-zinc-100 dark:md:hover:bg-zinc-900 active:bg-zinc-100 dark:active:bg-zinc-900/60 transition-colors"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <Heart size={18} className="text-rose-500" />
                <span className="text-sm font-bold text-zinc-800 dark:text-zinc-200">My Wishlist</span>
              </Link>
            )}
          </div>
        </div>
      )}

      <LocationPicker
        open={isLocationPickerOpen}
        onClose={() => setLocationPickerOpen(false)}
      />

      <SearchOverlay
        open={isSearchOpen}
        onClose={() => setSearchOpen(false)}
      />
    </>
  )
}
