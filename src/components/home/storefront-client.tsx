'use client'
import { apiUrl, catalogApiUrl } from '@/lib/api-url';

import { useState, useEffect, useMemo, useRef } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { cn } from '@/lib/utils'
import { Category, Product } from '@/types'
import { CategoryGrid } from '@/components/home/category-grid'
import { HeroBanner } from '@/components/home/hero-banner'
import { SpeedStrip } from '@/components/home/speed-strip'
import { CafeSection } from '@/components/home/cafe-section'
import { RestaurantListing } from '@/components/home/restaurant-listing'
import { DealsCurationHub } from '@/components/home/deals-curation-hub'
import { DeliveryBanner } from '@/components/home/delivery-banner'
import { BuyAgainSection } from '@/components/home/buy-again-section'
import { ShoppingBag, Utensils, Zap, Percent, Loader2 } from 'lucide-react'
import { triggerHaptic } from '@/lib/haptic'
import { FloatingEmojis } from '@/components/shared/floating-emojis'

import { FoodEditorialCuration } from '@/components/home/food-editorial-curation'
import { HubComingSoon } from '@/components/home/hub-coming-soon'
import { CuratedBrandOffersCarousel } from '@/components/home/curated-brand-offers-carousel'
import { useUIStore } from '@/stores/ui-store'
import { NavratriSection } from '@/components/home/navratri/navratri-section'
import { InteractiveCampaignBento } from '@/components/home/interactive-campaign-bento'
import { useCampaign } from '@/components/home/navratri/use-campaign'
import type { CampaignConfig } from '@/lib/campaign-config'
import type { CampaignBentoConfig } from '@/lib/campaign-bento-config'

interface StorefrontClientProps {
  categories: Category[]
  promoBanners: any[]
  allGroceryProducts?: Product[]
  flashDeals: Product[]
  bestSellers: Product[]
  topPicks: Product[]
  breakfastProducts: Product[]
  lunchProducts: Product[]
  teaProducts: Product[]
  nightProducts: Product[]
  settingsMap: Record<string, string>
  restaurants?: any[]
  sortRules?: Record<string, string>
  initialCampaign?: CampaignConfig | null
  initialBentoCampaign?: CampaignBentoConfig | null
}

// ─── Cute High-Definition Premium SVGs for Grocery & Food ───
function CuteGroceryIcon({ className }: { className?: string }) {
  return (
    <svg className={cn("w-7 h-7 sm:w-9 sm:h-9 drop-shadow-md shrink-0 transition-transform duration-300 group-hover:scale-110", className)} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 24C14 20.6863 16.6863 18 20 18H44C47.3137 18 50 20.6863 50 24V52C50 56.4183 46.4183 60 42 60H22C17.5817 60 14 56.4183 14 52V24Z" fill="url(#bagGradMain)" />
      <path d="M22 20V13C22 8.58172 25.5817 5 30 5H34C38.4183 5 42 8.58172 42 13V20" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
      <circle cx="27" cy="14" r="5" fill="#EF4444" />
      <path d="M27 9C27 9 28 6.5 30 6.5" stroke="#15803D" strokeWidth="2" strokeLinecap="round" />
      <rect x="36" y="8" width="8" height="12" rx="2.5" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.5" />
      <path d="M14 28H50" stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
      <defs>
        <linearGradient id="bagGradMain" x1="14" y1="18" x2="50" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F97316" />
          <stop offset="1" stopColor="#EA580C" />
        </linearGradient>
      </defs>
    </svg>
  )
}

function CuteBurgerIcon({ className }: { className?: string }) {
  return (
    <svg className={cn("w-7 h-7 sm:w-9 sm:h-9 drop-shadow-md shrink-0 transition-transform duration-300 group-hover:scale-110", className)} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 26C12 16.0589 20.0589 8 30 8H34C43.9411 8 52 16.0589 52 26V28H12V26Z" fill="url(#bunTopGradMain)" />
      <ellipse cx="22" cy="17" rx="1.8" ry="2.8" transform="rotate(-20 22 17)" fill="#FEF08A" />
      <ellipse cx="32" cy="14" rx="1.8" ry="2.8" fill="#FEF08A" />
      <ellipse cx="42" cy="18" rx="1.8" ry="2.8" transform="rotate(20 42 18)" fill="#FEF08A" />
      <path d="M10 29H54L50 35H44L41 32L36 36H28L24 32L19 36H14L10 29Z" fill="#FACC15" />
      <rect x="10" y="35" width="44" height="8" rx="4" fill="#78350F" />
      <path d="M8 43C10 43 11 45 13 45C15 45 16 43 18 43C20 43 21 45 23 45C25 45 26 43 28 43C30 43 31 45 33 45C35 45 36 43 38 43C40 43 41 45 43 45C45 45 46 43 48 43C50 43 52 45 54 43" stroke="#22C55E" strokeWidth="4" strokeLinecap="round" />
      <path d="M12 47H52V51C52 54.3137 49.3137 57 46 57H18C14.6863 57 12 54.3137 12 51V47Z" fill="#EAB308" />
      <defs>
        <linearGradient id="bunTopGradMain" x1="12" y1="8" x2="52" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
      </defs>
    </svg>
  )
}

export function StorefrontClient({
  categories,
  promoBanners,
  allGroceryProducts = [],
  flashDeals,
  bestSellers,
  topPicks,
  breakfastProducts,
  lunchProducts,
  teaProducts,
  nightProducts,
  settingsMap,
  restaurants = [],
  sortRules = {},
  initialCampaign = null,
  initialBentoCampaign = null,
}: StorefrontClientProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const modeParam = searchParams.get('mode')
  const [activeTab, setActiveTab] = useState<'grocery' | 'food'>('grocery')

  // Live dark store hub isolation & coordinates
  const activeStoreId = useUIStore((s) => s.activeStoreId)
  const campaign = useCampaign(activeStoreId, true, initialCampaign)
  const isLocationServiceable = useUIStore((s) => s.isLocationServiceable)
  const activeCity = useUIStore((s) => s.activeCity)

  // Scoped store state
  const [currentGroceryProducts, setCurrentGroceryProducts] = useState<Product[]>(allGroceryProducts)
  const [currentPromoBanners, setCurrentPromoBanners] = useState<any[]>(promoBanners)
  const [currentRestaurants, setCurrentRestaurants] = useState<any[]>(restaurants)
  const [isLoadingStoreData, setIsLoadingStoreData] = useState(false)
  const [onlineAlert, setOnlineAlert] = useState<string | null>(null)
  const lastFetchedStoreIdRef = useRef<string | null>(null)
  const prevStoreOpenRef = useRef<boolean | null>(null)

  // Real-time store status transitions — read from Zustand store that navbar already polls (every 180s)
  // instead of making a duplicate /api/settings fetch every 25s
  const groceryMartOpen = useUIStore((s) => s.groceryMartOpen)
  useEffect(() => {
    // React to store going from closed -> open (navbar updates Zustand)
    if (prevStoreOpenRef.current === false && groceryMartOpen) {
      triggerHaptic('medium')
      setOnlineAlert('FastMinute Store is now ONLINE! Fresh delivery active.')

      // Smoothly refresh current products & banners
      fetch(`${catalogApiUrl()}/api/products?limit=2000&excludeRestaurant=true`)
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d?.products)) {
            setCurrentGroceryProducts(d.products)
          }
        })
        .catch(() => {})

      setTimeout(() => {
        setOnlineAlert(null)
      }, 5000)
    }

    prevStoreOpenRef.current = groceryMartOpen
  }, [groceryMartOpen])

  // Reactively fetch products, banners, and restaurants when active dark store hub changes
  // Or lazy-load full catalog (limit=500) for the initial default hub in background
  useEffect(() => {
    // If activeStoreId is null or default initial hub ('hub-209206') and we haven't fetched another hub yet
    if (!activeStoreId || activeStoreId === 'hub-209206') {
      if (lastFetchedStoreIdRef.current && lastFetchedStoreIdRef.current !== 'hub-209206' && lastFetchedStoreIdRef.current !== 'hub-209206-full') {
        setCurrentGroceryProducts(allGroceryProducts)
        setCurrentPromoBanners(promoBanners)
        setCurrentRestaurants(restaurants)
        lastFetchedStoreIdRef.current = 'hub-209206'
      }

      // Silently sync latest banners on client mount once
      if (!lastFetchedStoreIdRef.current) {
        lastFetchedStoreIdRef.current = 'hub-209206'
        fetch(`${catalogApiUrl()}/api/banners?storeId=hub-209206&_t=${Date.now()}`, {
          cache: 'no-store',
        })
          .then((r) => r.json())
          .then((banners) => {
            if (Array.isArray(banners)) {
              setCurrentPromoBanners(banners)
            }
          })
          .catch(() => {})

        // Lazy-load complete catalog in background once if initial SSR slice was small
        if (allGroceryProducts.length < 350) {
          fetch(`${catalogApiUrl()}/api/products?storeId=hub-209206&limit=2000&excludeRestaurant=true`)
            .then((r) => r.json())
            .then((d) => {
              if (Array.isArray(d?.products) && d.products.length > 0) {
                setCurrentGroceryProducts(d.products)
                lastFetchedStoreIdRef.current = 'hub-209206-full'
              }
            })
            .catch(() => {})
        }
      }
      return
    }

    if (lastFetchedStoreIdRef.current === activeStoreId) return
    lastFetchedStoreIdRef.current = activeStoreId

    let isMounted = true
    setIsLoadingStoreData(true)

    Promise.all([
      fetch(`${catalogApiUrl()}/api/products?storeId=${encodeURIComponent(activeStoreId)}&limit=2000&excludeRestaurant=true`).then((r) => r.json()).catch(() => ({ products: [] })),
      fetch(`${catalogApiUrl()}/api/banners?storeId=${encodeURIComponent(activeStoreId)}`).then((r) => r.json()).catch(() => []),
      fetch(`${catalogApiUrl()}/api/restaurants?storeId=${encodeURIComponent(activeStoreId)}`).then((r) => r.json()).catch(() => []),
    ])
      .then(([prodRes, bannerRes, restRes]) => {
        if (!isMounted) return
        const prods = Array.isArray(prodRes?.products) ? prodRes.products : []
        const banners = Array.isArray(bannerRes) ? bannerRes : []
        const rests = Array.isArray(restRes) ? restRes : []

        setCurrentGroceryProducts(prods)
        setCurrentPromoBanners(banners)
        setCurrentRestaurants(rests)
      })
      .catch((err) => {
        console.error('Error fetching hub data:', err)
      })
      .finally(() => {
        if (isMounted) setIsLoadingStoreData(false)
      })

    return () => {
      isMounted = false
    }
  }, [activeStoreId])

  // Derive hub-scoped category & curation lists
  const currentFlashDeals = useMemo(() => {
    if (activeStoreId && activeStoreId !== 'hub-209206') {
      return currentGroceryProducts.filter((p) => p.isFlashDeal || (p.discount && p.discount > 0))
    }
    return flashDeals
  }, [currentGroceryProducts, activeStoreId, flashDeals])

  const currentBestSellers = useMemo(() => {
    if (activeStoreId && activeStoreId !== 'hub-209206') {
      return currentGroceryProducts.filter((p) => p.isBestSeller)
    }
    return bestSellers
  }, [currentGroceryProducts, activeStoreId, bestSellers])

  const currentTopPicks = useMemo(() => {
    if (activeStoreId && activeStoreId !== 'hub-209206') {
      return currentGroceryProducts.filter((p) => p.isTopPick)
    }
    return topPicks
  }, [currentGroceryProducts, activeStoreId, topPicks])

  const currentBreakfast = useMemo(() => {
    if (activeStoreId && activeStoreId !== 'hub-209206') {
      return currentGroceryProducts.filter((p) => p.category?.slug === 'dairy-breakfast' || p.category?.slug === 'tea-coffee')
    }
    return breakfastProducts
  }, [currentGroceryProducts, activeStoreId, breakfastProducts])

  const currentLunch = useMemo(() => {
    if (activeStoreId && activeStoreId !== 'hub-209206') {
      return currentGroceryProducts.filter((p) => p.category?.slug === 'staples' || p.category?.slug === 'vegetables-fruits')
    }
    return lunchProducts
  }, [currentGroceryProducts, activeStoreId, lunchProducts])

  const currentTea = useMemo(() => {
    if (activeStoreId && activeStoreId !== 'hub-209206') {
      return currentGroceryProducts.filter((p) => p.category?.slug === 'snacks-munchies' || p.category?.slug === 'biscuits-cookies')
    }
    return teaProducts
  }, [currentGroceryProducts, activeStoreId, teaProducts])

  const currentNight = useMemo(() => {
    if (activeStoreId && activeStoreId !== 'hub-209206') {
      return currentGroceryProducts.filter((p) => p.category?.slug === 'instant-food' || p.category?.slug === 'cold-drinks-juices')
    }
    return nightProducts
  }, [currentGroceryProducts, activeStoreId, nightProducts])

  const currentCategories = useMemo(() => {
    if (!activeStoreId || activeStoreId === 'hub-209206') {
      return categories
    }
    const catIdSet = new Set(currentGroceryProducts.map((p) => p.categoryId).filter(Boolean))
    return categories.filter((c) => catIdSet.has(c.id))
  }, [categories, currentGroceryProducts, activeStoreId])

  const [isScrolled, setIsScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 36)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (modeParam === 'food' || modeParam === 'grocery') {
      setActiveTab(modeParam as any)
    }
  }, [modeParam])

  const handleTabChange = (tab: 'grocery' | 'food') => {
    triggerHaptic('selection')
    setActiveTab(tab)
    router.replace(`/?mode=${tab}`, { scroll: false })
  }

  return (
    <div className="flex flex-col relative pb-12">
      {/* Floating Online Transition Alert */}
      <AnimatePresence>
        {onlineAlert && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-emerald-600 text-white px-5 py-2.5 rounded-2xl shadow-2xl flex items-center gap-3 border border-emerald-400/30 text-xs font-black backdrop-blur-md"
          >
            <span className="flex h-2.5 w-2.5 relative shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white"></span>
            </span>
            <span>{onlineAlert}</span>
            <button
              onClick={() => setOnlineAlert(null)}
              className="ml-2 text-white/80 hover:text-white font-bold text-xs"
            >
              ✕
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dynamic Celebration Floating Emojis */}
      <FloatingEmojis type={activeTab === 'food' ? 'food' : 'grocery'} />

      {/* Sticky Top Store Mode Switcher (App-Matched Vector SVG Toggle; shifts up when Location row collapses on scroll) */}
      <div
        className={cn(
          "sticky md:top-[72px] z-30 w-full flex items-center justify-center pt-1.5 pb-2 px-3.5 sm:px-4 bg-white dark:bg-zinc-950 border-b border-slate-100 dark:border-zinc-800/80 shadow-[0_2px_10px_rgba(15,23,42,0.03)] pointer-events-auto transition-[top,background-color] duration-200",
          isScrolled ? "top-[60px]" : "top-[104px] sm:top-[106px]"
        )}
      >
        <div 
          className="relative flex items-center w-full max-w-[400px] sm:max-w-[430px] h-[46px] sm:h-[50px] p-1 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-[0_2px_10px_rgba(15,23,42,0.05)]" 
          role="tablist" 
          aria-label="Store mode"
        >
          {/* 1. Grocery Tab */}
          <motion.button
            onClick={() => handleTabChange('grocery')}
            whileTap={{ scale: 0.96 }}
            className={cn(
              "relative z-10 flex items-center justify-center rounded-full cursor-pointer outline-none transition-all duration-300 h-full flex-1 select-none border-none bg-transparent px-3 group",
              activeTab === 'grocery' ? "" : "hover:text-slate-900 dark:hover:text-white"
            )}
            role="tab"
            aria-selected={activeTab === 'grocery'}
          >
            {activeTab === 'grocery' && (
              <motion.div
                layoutId="activePillClean"
                className="absolute inset-0 rounded-full bg-gradient-to-r from-[#E20A22] via-[#F42038] to-[#FF4D62] shadow-[0_4px_14px_rgba(226,10,34,0.35),inset_0_1px_1px_rgba(255,255,255,0.28)]"
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              />
            )}
            <div className={cn("relative z-10 flex items-center gap-2 transition-colors duration-300", activeTab === 'grocery' ? "text-white" : "text-slate-700 dark:text-zinc-300")}>
              <CuteGroceryIcon className="w-6 h-6 sm:w-6.5 sm:h-6.5 shrink-0" />
              <div className="flex flex-col items-start leading-none">
                <span className="text-[13.5px] sm:text-[14.5px] font-black tracking-tight">Grocery</span>
                <span className={cn("text-[8px] sm:text-[8.5px] font-extrabold tracking-[0.06em] uppercase mt-0.5", activeTab === 'grocery' ? "text-white/90" : "text-slate-400 dark:text-zinc-500")}>
                  FAST DELIVERY
                </span>
              </div>
            </div>
          </motion.button>

          {/* 2. Food Tab */}
          <motion.button
            onClick={() => handleTabChange('food')}
            whileTap={{ scale: 0.96 }}
            className={cn(
              "relative z-10 flex items-center justify-center rounded-full cursor-pointer outline-none transition-all duration-300 h-full flex-1 select-none border-none bg-transparent px-3 group",
              activeTab === 'food' ? "" : "hover:text-slate-900 dark:hover:text-white"
            )}
            role="tab"
            aria-selected={activeTab === 'food'}
          >
            {activeTab === 'food' && (
              <motion.div
                layoutId="activePillClean"
                className="absolute inset-0 rounded-full bg-gradient-to-r from-[#EA580C] via-[#F97316] to-[#FB923C] shadow-[0_4px_14px_rgba(234,88,12,0.35),inset_0_1px_1px_rgba(255,255,255,0.28)]"
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              />
            )}
            <div className={cn("relative z-10 flex items-center gap-2 transition-colors duration-300", activeTab === 'food' ? "text-white" : "text-slate-700 dark:text-zinc-300")}>
              <CuteBurgerIcon className="w-6 h-6 sm:w-6.5 sm:h-6.5 shrink-0" />
              <div className="flex flex-col items-start leading-none">
                <span className="text-[13.5px] sm:text-[14.5px] font-black tracking-tight">Food</span>
                <span className={cn("text-[8px] sm:text-[8.5px] font-extrabold tracking-[0.06em] uppercase mt-0.5", activeTab === 'food' ? "text-white/90" : "text-slate-400 dark:text-zinc-500")}>
                  RESTAURANTS
                </span>
              </div>
            </div>
          </motion.button>
        </div>
      </div>

      {/* Tab Content Views */}
      <AnimatePresence initial={false}>
        {/* Tab 1: GROCERY */}
        {activeTab === 'grocery' && (
          <motion.div
            key="grocery-content"
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="container mx-auto px-3 sm:px-4 pt-1 flex flex-col gap-3 sm:gap-4 md:gap-6 max-w-7xl relative z-10 min-h-[50vh]"
          >
            {campaign.enabled && isLocationServiceable && (
              <div className="-mx-4 sm:mx-0">
                <NavratriSection
                  data={campaign}
                  products={!isLoadingStoreData ? currentGroceryProducts : []}
                  loading={isLoadingStoreData}
                  storeId={activeStoreId}
                  resolveLinkedProducts={isLocationServiceable}
                />
              </div>
            )}
            {isLoadingStoreData ? (
              <div className="w-full py-20 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
                <p className="text-xs font-bold text-slate-500">Checking inventory for {activeCity}...</p>
              </div>
            ) : !isLocationServiceable || currentGroceryProducts.length === 0 ? (
              <HubComingSoon hubName={activeCity} city={activeCity} />
            ) : (
              <>
                {/* 1. Hero Banners */}
                <div>
                  <HeroBanner initialBanners={currentPromoBanners} mode="grocery" />
                </div>

                {/* 2. Explore by Category Bento */}
                <div>
                  <CategoryGrid categories={currentCategories} />
                </div>

                {/* 2.5 Buy It Again Quick Reorder Shelf (for returning customers) */}
                <div>
                  <BuyAgainSection />
                </div>

                {/* 3. Speed Strip */}
                <div>
                  <SpeedStrip
                    avgDelivery={settingsMap.avg_delivery_time}
                    deliveredCount={settingsMap.delivered_today}
                    freshStock={settingsMap.fresh_stock_loaded}
                    happyFamilies={settingsMap.happy_families}
                  />
                </div>

                {/* 3.5 Dynamic Bento Campaign Deals Hub (Hidden per admin request) */}
                {/* <div className="section-lazy-render">
                  <InteractiveCampaignBento
                    initialConfig={initialBentoCampaign}
                    products={!isLoadingStoreData ? currentGroceryProducts : []}
                    storeId={activeStoreId}
                  />
                </div> */}

                {/* 4. Deals & Curations Hub (Products & Curated For You) */}
                <div className="section-lazy-render">
                  <DealsCurationHub
                    categories={currentCategories}
                    allProducts={currentGroceryProducts}
                    flashDeals={currentFlashDeals}
                    bestSellers={currentBestSellers}
                    topPicks={currentTopPicks}
                    breakfastProducts={currentBreakfast}
                    lunchProducts={currentLunch}
                    teaProducts={currentTea}
                    nightProducts={currentNight}
                    sortRules={sortRules}
                  />
                </div>

                {/* 5. Value Proposition Banner */}
                <div className="section-lazy-render">
                  <DeliveryBanner />
                </div>
              </>
            )}
          </motion.div>
        )}

        {/* Tab 2: FOOD */}
        {activeTab === 'food' && (
          <motion.div
            key="food-content"
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="container mx-auto px-3 sm:px-4 pt-1 flex flex-col gap-3 sm:gap-4 md:gap-6 max-w-7xl relative z-10 min-h-[50vh]"
          >
            <CuratedBrandOffersCarousel initialBanners={currentPromoBanners} mode="food" sectionTitle="Trending Restaurant & Cafe Specials" />
            {isLoadingStoreData ? (
              <div className="w-full py-20 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
                <p className="text-xs font-bold text-slate-500">Connecting to {activeCity} partner kitchens...</p>
              </div>
            ) : !isLocationServiceable || !currentRestaurants || currentRestaurants.length === 0 ? (
              <HubComingSoon city={`${activeCity} Partner Kitchens`} />
            ) : (
              <RestaurantListing initialRestaurants={currentRestaurants} />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function FoodBanner() {
  return (
    <div className="w-full overflow-hidden rounded-[24px] border border-white/10 dark:border-white/5 bg-gradient-to-r from-amber-500 via-primary to-rose-700 text-white px-4.5 py-4 sm:px-6 sm:py-5 relative shadow-[0_12px_36px_-12px_rgba(226,10,34,0.18)] select-none">
      {/* Dynamic Glass Glow Layers */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_30%,rgba(255,255,255,0.15),transparent_45%)] pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_75%,rgba(251,191,36,0.15),transparent_40%)] pointer-events-none" />
      
      {/* Decorative clean line accents */}
      <div className="absolute -top-10 -left-10 w-24 h-24 rounded-full border border-white/10 pointer-events-none" />
      <div className="absolute -bottom-10 -right-10 w-32 h-32 rounded-full border border-white/5 pointer-events-none" />

      <div className="flex items-center justify-between gap-4 relative z-10">
        <div className="flex items-center gap-3.5 min-w-0">
          {/* Glowing hot food badge */}
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/20 backdrop-blur-md border border-white/25 flex items-center justify-center shrink-0 shadow-md">
            <span className="text-xl sm:text-2xl">🍔</span>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="bg-amber-400 text-amber-950 text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md shadow-xs">
                ⚡ SPECIAL CAFE
              </span>
              <span className="text-[10px] font-bold text-orange-100 flex items-center gap-1">
                • FastMinute Kitchen
              </span>
            </div>
            <h3 className="text-sm sm:text-[16px] font-black text-white tracking-tight mt-1 leading-snug drop-shadow-xs">
              Tasty &amp; delicious food delivered by FastMinute
            </h3>
            <p className="text-[10.5px] text-orange-50/90 font-medium mt-0.5">
              “Good food is good mood” • Freshly prepared &amp; delivered in minutes
            </p>
          </div>
        </div>

        {/* Explore Button */}
        <div className="shrink-0 hidden min-[440px]:flex items-center gap-1.5 bg-white text-primary hover:bg-orange-50 px-4 py-2.5 rounded-2xl text-[10.5px] font-black uppercase tracking-wider shadow-md transition-all active:scale-95 cursor-pointer select-none">
          <span>Explore</span>
          <span>→</span>
        </div>
      </div>
    </div>
  )
}
