'use client';
import { apiUrl } from '@/lib/api-url';

import React, { useState, useEffect, useRef, useMemo } from 'react'
import { useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { Star, Clock, MapPin, Search, Leaf, ArrowLeft, ShoppingBag, X, ChevronRight, RefreshCw, Moon, Sparkles, Lock, ShieldCheck } from 'lucide-react'
import { ProductCard } from '@/components/product/product-card'
import { cn } from '@/lib/utils'
import { triggerHaptic } from '@/lib/haptic'
import { useCart } from '@/hooks/use-cart'
import { DEFAULT_CAFE_MENU_SECTIONS, DEFAULT_RESTAURANT_MENU_SECTIONS } from '@/lib/constants'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { checkStoreOperatingStatus } from '@/lib/restaurant-schedule'
import { formatDate } from '@/lib/date-helpers'
import { FloatingEmojis } from '@/components/shared/floating-emojis'
import { RestaurantOffersCarousel } from '@/components/food/restaurant-offers-carousel'

const getCafeSectionImage = (rawTag: string) => {
  if (!rawTag) return null
  const tag = rawTag.toLowerCase().replace(/[^a-z0-9]/g, '')
  const mapping: Record<string, string> = {
    'all': '/cafe_all_menu_category.webp',
    'hotbeverage': '/cafe_brews_category.webp',
    'hotbeverages': '/cafe_brews_category.webp',
    'brews': '/cafe_brews_category.webp',
    'brew': '/cafe_brews_category.webp',
    'tea': '/cafe_brews_category.webp',
    'chai': '/cafe_brews_category.webp',
    'coffee': '/cafe_coffee_category.webp',
    'hotbite': '/cafe_snacks_category.webp',
    'hotbites': '/cafe_snacks_category.webp',
    'sandwich': '/cafe_sandwiches_category.webp',
    'sandwiches': '/cafe_sandwiches_category.webp',
    'frankierolls': '/cafe_rolls_category.webp',
    'frankieroll': '/cafe_rolls_category.webp',
    'rolls': '/cafe_rolls_category.webp',
    'roll': '/cafe_rolls_category.webp',
    'wrap': '/cafe_rolls_category.webp',
    'wraps': '/cafe_rolls_category.webp',
    'chinese': '/cafe_chinese_category.webp',
    'noodles': '/cafe_chinese_category.webp',
    'italianpasta': '/cafe_pasta_category.webp',
    'pasta': '/cafe_pasta_category.webp',
    'pastas': '/cafe_pasta_category.webp',
    'bombaybites': '/cafe_bombay_bites_category.webp',
    'ricedishes': '/cafe_rice_category.webp',
    'rice': '/cafe_rice_category.webp',
    'shakes': '/cafe_shakes_category.webp',
    'shake': '/cafe_shakes_category.webp',
    'milkshake': '/cafe_shakes_category.webp',
    'milkshakes': '/cafe_shakes_category.webp',
    'mocktails': '/cafe_mocktails_category.webp',
    'mocktail': '/cafe_mocktails_category.webp',
    'mocktailsshakes': '/cafe_mocktails_category.webp',
    'shakesmocktails': '/cafe_mocktails_category.webp',
    'coldcoffee': '/cafe_coffee_category.webp',
    'southindian': '/cafe_south_indian_category.webp',
    'northindian': '/cafe_south_indian_category.webp',
    'chilled': '/cafe_cold_drinks_category.webp',
    'chilleddrinks': '/cafe_cold_drinks_category.webp',
    'beverages': '/cafe_cold_drinks_category.webp',
    'beverage': '/cafe_cold_drinks_category.webp',
    'drinks': '/cafe_cold_drinks_category.webp',
    'drink': '/cafe_cold_drinks_category.webp',
    'bakery': '/bakery_biscuits_category.webp',
    'pizza': '/cafe_pizza_category.webp',
    'pizzas': '/cafe_pizza_category.webp',
    'calzone': '/cafe_pizza_category.webp',
    'calzones': '/cafe_pizza_category.webp',
    'burgers': '/cafe_burgers_category.webp',
    'burger': '/cafe_burgers_category.webp',
    'garlicbread': '/cafe_garlic_bread_category.webp',
    'garlic': '/cafe_garlic_bread_category.webp',
    'garlicbreads': '/cafe_garlic_bread_category.webp',
    'maggie': '/cafe_snacks_category.webp',
    'maggi': '/cafe_snacks_category.webp',
    'snacks': '/cafe_snacks_category.webp',
    'snack': '/cafe_snacks_category.webp',
    'quickbites': '/cafe_snacks_category.webp',
    'desserts': '/ice_cream_category.webp',
    'dessert': '/ice_cream_category.webp',
    'icecream': '/ice_cream_category.webp',
    'icecreams': '/ice_cream_category.webp',
    'biryani': '/cafe_rice_category.webp',
    'biryanirice': '/cafe_rice_category.webp',
  }
  return mapping[tag] || null
}

function CategoryTabItem({
  cat,
  isActive,
  image,
  onClick,
}: {
  cat: any
  isActive: boolean
  image: string | null
  onClick: (e: React.MouseEvent) => void
}) {
  const [imgError, setImgError] = useState(false)
  const displayImage = !imgError ? image : null

  return (
    <button
      id={`mobile-category-tab-${cat.tag}`}
      onClick={onClick}
      className={cn(
        "group flex flex-col items-center gap-1.5 cursor-pointer shrink-0 snap-start outline-none select-none active:scale-95 transition-all duration-200 py-1 px-1.5 rounded-2xl min-w-[72px] max-w-[76px]",
        isActive ? "scale-105" : "opacity-80 hover:opacity-100"
      )}
    >
      {/* Circle Image Thumbnail */}
      <div 
        className={cn(
          "relative w-12 h-12 rounded-full overflow-hidden shrink-0 border-2 transition-all duration-300 bg-white dark:bg-zinc-900 flex items-center justify-center p-0.5",
          isActive 
            ? "border-orange-500 shadow-md shadow-orange-500/25 ring-2 ring-orange-500/20" 
            : "border-zinc-200 dark:border-zinc-800 hover:border-orange-400/50"
        )}
      >
        <div className="relative w-full h-full rounded-full overflow-hidden bg-zinc-50 dark:bg-zinc-850 flex items-center justify-center">
          {displayImage ? (
            <Image
              src={displayImage}
              alt={cat.title}
              fill
              sizes="48px"
              className="object-cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <span className="text-base select-none">{cat.emoji || '🍽️'}</span>
          )}
        </div>
      </div>

      {/* Category Title - Ample Space, No Overlap */}
      <span 
        className={cn(
          "text-[10px] font-black tracking-tight text-center line-clamp-2 w-full leading-[1.15] min-h-[26px] flex items-center justify-center transition-colors px-0.5",
          isActive ? "text-orange-600 dark:text-orange-400" : "text-zinc-700 dark:text-zinc-300"
        )}
      >
        {cat.title}
      </span>

      {/* Active Underline Pip */}
      <div className={cn(
        "h-0.5 rounded-full transition-all duration-300",
        isActive ? "w-4 bg-orange-500" : "w-0 bg-transparent"
      )} />
    </button>
  )
}

interface RestaurantStorefrontProps {
  restaurant: any
  products: any[]
  recommendedAddons?: any[]
}

export function RestaurantStorefront({ restaurant, products, recommendedAddons = [] }: RestaurantStorefrontProps) {
  const router = useRouter()
  const operatingStatus = useMemo(() => checkStoreOperatingStatus(restaurant), [restaurant])
  const [searchQuery, setSearchQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [isVegOnly, setIsVegOnly] = useState(restaurant.isPureVeg || false)
  const [activeCategoryTag, setActiveCategoryTag] = useState<string>('all')
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set())
  const [showStickyBranding, setShowStickyBranding] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 140) {
        setShowStickyBranding(true)
      } else {
        setShowStickyBranding(false)
      }
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])
  const isClickingTabRef = useRef(false)
  const categoryTabsRef = useRef<HTMLDivElement>(null)
  const { items, getTotalItems, getSubtotal } = useCart()
  const { data: session } = useSession()

  // Reviews states
  const [activeSubTab, setActiveSubTab] = useState<'menu' | 'reviews'>('menu')
  const [reviews, setReviews] = useState<any[]>([])
  const [reviewsLoading, setReviewsLoading] = useState(true)
  const [newRating, setNewRating] = useState(5)
  const [newComment, setNewComment] = useState('')
  const [isSubmittingReview, setIsSubmittingReview] = useState(false)


  const fetchReviews = async () => {
    try {
      const targetIdentifier = restaurant.id || restaurant.slug
      const res = await fetch(`${apiUrl()}/api/restaurants/${targetIdentifier}/reviews?slug=${restaurant.slug || ''}`)
      if (res.ok) {
        const data = await res.json()
        setReviews(data.reviews || [])
      }
    } catch (err) {
      console.error(err)
    } finally {
      setReviewsLoading(false)
    }
  }

  useEffect(() => {
    fetchReviews()
  }, [restaurant.id, restaurant.slug])

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newRating < 1 || newRating > 5) return
    if (!session?.user) {
      toast.error('Please log in with your FastMinute account to submit a review.')
      return
    }
    setIsSubmittingReview(true)
    try {
      const targetIdentifier = restaurant.id || restaurant.slug
      const finalName = session.user.name?.trim() || (session.user as any)?.phone || 'Verified Customer'
      const res = await fetch(`${apiUrl()}/api/restaurants/${targetIdentifier}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: newRating,
          comment: newComment,
          userId: session.user.id,
          userName: finalName,
        }),
      })
      const data = await res.json()
      if (res.ok) {
        toast.success('Review submitted successfully!')
        setNewComment('')
        setNewRating(5)
        fetchReviews()
      } else {
        toast.error(data.error || 'Failed to submit review')
      }
    } catch (err) {
      toast.error('Failed to submit review')
    } finally {
      setIsSubmittingReview(false)
    }
  }

  const isCafe = useMemo(() => {
    const slug = (restaurant.slug || '').toLowerCase()
    const name = (restaurant.name || '').toLowerCase()
    let tags: string[] = []
    if (Array.isArray(restaurant.cuisineTags)) {
      tags = restaurant.cuisineTags.map((t: string) => t.toLowerCase())
    } else if (typeof restaurant.cuisineTags === 'string') {
      try {
        tags = (JSON.parse(restaurant.cuisineTags) as string[]).map(t => t.toLowerCase())
      } catch {
        tags = [restaurant.cuisineTags.toLowerCase()]
      }
    }

    return slug.includes('cafe') || slug.includes('as-') || name.includes('cafe') || name.includes('a.s') || tags.some(t => t.includes('cafe'))
  }, [restaurant.slug, restaurant.name, restaurant.cuisineTags])

  const hasNonVegItems = useMemo(() => {
    if (restaurant.isPureVeg) return false
    const rName = (restaurant.name || '').toLowerCase()
    const rTags = (restaurant.cuisineTags || []).map((t: string) => t.toLowerCase())
    if (rName.includes('non veg') || rName.includes('non-veg') || rTags.includes('non-veg') || rTags.includes('nonveg')) {
      return true
    }
    return products.some((p: any) => {
      const pTags = (p.tags || []).map((t: string) => t.toLowerCase())
      const pName = (p.name || '').toLowerCase()
      const nonVegKeywords = ['chicken', 'mutton', 'egg', 'fish', 'meat', 'non-veg', 'nonveg', 'kebab', 'prawn', 'keema']
      return pTags.some((t: string) => nonVegKeywords.some(kw => t.includes(kw))) || nonVegKeywords.some(kw => pName.includes(kw))
    })
  }, [restaurant.isPureVeg, restaurant.name, restaurant.cuisineTags, products])

  // Generate categories from products and menu sections (strictly restaurant-defined)
  const categories = useMemo(() => {
    let sections: any[] = restaurant.menuSections
      ? (typeof restaurant.menuSections === 'string' ? JSON.parse(restaurant.menuSections) : restaurant.menuSections)
      : []

    // Filter out disabled sections
    sections = Array.isArray(sections) ? sections.filter((s: any) => !s.disabled) : []

    if (!sections || sections.length === 0) {
      const isCafe = (restaurant.slug || '').includes('cafe') || (restaurant.slug || '').includes('as-')
      sections = isCafe ? [...DEFAULT_CAFE_MENU_SECTIONS] : [...DEFAULT_RESTAURANT_MENU_SECTIONS]
    }

    // Filter products — attach restaurant info
    let filteredProducts = products.map((p: any) => ({
      ...p,
      restaurantId: p.restaurantId || restaurant.id,
      restaurantName: p.restaurantName || restaurant.name,
      restaurant: p.restaurant || {
        id: restaurant.id,
        name: restaurant.name,
        slug: restaurant.slug,
        address: restaurant.address,
        ownerPhone: restaurant.ownerPhone,
        isOpen: restaurant.isOpen
      }
    }))

    if (isVegOnly) {
      filteredProducts = filteredProducts.filter(p => {
        const pTags = (p.tags || []).map((t: string) => t.toLowerCase())
        const pName = (p.name || '').toLowerCase()
        const nonVegKeywords = ['non-veg', 'nonveg', 'chicken', 'mutton', 'fish', 'egg', 'meat', 'prawn', 'keema']
        const isNonVeg =
          pTags.some((t: string) => nonVegKeywords.some(kw => t.includes(kw))) ||
          nonVegKeywords.some(kw => pName.includes(kw))
        return !isNonVeg
      })
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      filteredProducts = filteredProducts.filter(p =>
        p.name.toLowerCase().includes(q) ||
        p.description?.toLowerCase().includes(q) ||
        p.tags?.some((t: string) => t.toLowerCase().includes(q))
      )
    }

    const assignedIds = new Set<string>()

    const catsWithProducts = sections.map((sec: any) => {
      const secTagLower = (sec.tag || '').toLowerCase()
      const secTitleLower = (sec.title || '').toLowerCase()
      const secIdLower = (sec.id || '').toLowerCase()

      const secProducts = filteredProducts.filter((p: any) => {
        const pTags = (p.tags || []).map((t: string) => t.toLowerCase())
        const pCatSlug = (p.category?.slug || '').toLowerCase()
        const pCatName = (p.category?.name || '').toLowerCase()
        const pMenuSec = (p.menuSection || '').toLowerCase()

        // Match Cold Drinks
        if (['chilled', 'beverages', 'shakes-beverages', 'sec_chilled_drinks'].includes(secTagLower) || secTagLower === 'chilled') {
          if (pCatSlug === 'beverages' || pCatSlug === 'chilled' || pTags.includes('beverages') || pTags.includes('cold-drink') || pTags.includes('chilled')) {
            assignedIds.add(p.id)
            return true
          }
        }

        // Match Desserts & Ice Cream
        if (['desserts', 'ice-cream', 'sec_ice_creams'].includes(secTagLower) || secTagLower === 'desserts') {
          if (pCatSlug === 'ice-cream' || pCatSlug === 'desserts' || pTags.includes('ice-cream') || pTags.includes('desserts') || pTags.includes('kulfi')) {
            assignedIds.add(p.id)
            return true
          }
        }

        const matched = 
          (sec.matchTags || []).some((tag: string) => {
            const t = tag.toLowerCase()
            return pTags.includes(t) || pCatSlug.includes(t) || pCatName.includes(t) || pMenuSec === t
          }) || 
          pTags.includes(secTagLower) || 
          pCatSlug === secTagLower || 
          pCatName === secTitleLower || 
          (pMenuSec && pMenuSec === secTagLower) ||
          pTags.includes(secIdLower)

        if (matched) assignedIds.add(p.id)
        return matched
      })
      return { ...sec, products: secProducts }
    }).filter((c: any) => c.products.length > 0)

    // Unassigned products smartly auto-grouped by category name
    const unassigned = filteredProducts.filter(p => !assignedIds.has(p.id))
    if (unassigned.length > 0) {
      const categoryGroups: Record<string, { title: string; products: any[] }> = {}

      unassigned.forEach((p: any) => {
        const groupTitle = p.category?.name || 'Other Items'
        if (!categoryGroups[groupTitle]) {
          categoryGroups[groupTitle] = { title: groupTitle, products: [] }
        }
        categoryGroups[groupTitle].products.push(p)
      })

      Object.entries(categoryGroups).forEach(([title, grp]) => {
        const tag = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
        const tLower = title.toLowerCase()
        let emoji = '🍳'
        if (tLower.includes('drink') || tLower.includes('beverage') || tLower.includes('cold') || tLower.includes('soda')) emoji = '🥤'
        else if (tLower.includes('ice') || tLower.includes('cream') || tLower.includes('dessert') || tLower.includes('sweet') || tLower.includes('kulfi')) emoji = '🍦'

        const firstImg = grp.products.find((p: any) => p.imageUrl || p.image)?.imageUrl || grp.products[0]?.imageUrl || grp.products[0]?.image || null

        catsWithProducts.push({
          tag: `custom-${tag}`,
          title: grp.title,
          emoji,
          description: `Delicious ${grp.title} from our kitchen`,
          products: grp.products,
          imageUrl: firstImg,
        })
      })
    }

    return [
      { tag: 'all', title: 'All Items', emoji: '🍽️', products: filteredProducts },
      ...catsWithProducts,
    ]
  }, [products, isVegOnly, searchQuery, restaurant.menuSections])



  const toggleCategoryExpand = (tag: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev)
      if (next.has(tag)) next.delete(tag)
      else next.add(tag)
      return next
    })
  }

  const [isScrolledPastHero, setIsScrolledPastHero] = useState(false)

  // ScrollSpy for active category on window scroll
  useEffect(() => {
    if (categories.length === 0) return

    const handleScroll = () => {
      setIsScrolledPastHero(window.scrollY > 150)
      if (isClickingTabRef.current) return

      const scrollPos = window.scrollY + 180

      const sectionEls = categories
        .filter(c => c.tag !== 'all')
        .map(c => ({
          tag: c.tag,
          el: document.getElementById(`section-${c.tag}`),
        }))
        .filter(s => s.el)

      let activeTag = 'all'
      for (const section of sectionEls) {
        if (section.el && section.el.offsetTop <= scrollPos) {
          activeTag = section.tag
        }
      }

      setActiveCategoryTag(activeTag)
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [categories])

  // Smoothly center the active pill in the horizontal strip on scroll
  useEffect(() => {
    if (!activeCategoryTag) return
    const mobileSidebar = document.getElementById('mobile-cafe-sidebar')
    const activeMobileTabEl = document.getElementById(`mobile-category-tab-${activeCategoryTag}`)
    if (mobileSidebar && activeMobileTabEl) {
      const containerWidth = mobileSidebar.clientWidth
      const maxScroll = mobileSidebar.scrollWidth - containerWidth
      if (maxScroll > 0) {
        const btnOffsetLeft = activeMobileTabEl.offsetLeft
        const btnWidth = activeMobileTabEl.clientWidth
        const targetScrollLeft = btnOffsetLeft - (containerWidth / 2) + (btnWidth / 2)

        mobileSidebar.scrollTo({
          left: Math.max(0, Math.min(targetScrollLeft, maxScroll)),
          behavior: 'smooth'
        })
      }
    }
  }, [activeCategoryTag])

  const scrollToSection = (tag: string) => {
    triggerHaptic('light')
    setActiveCategoryTag(tag)
    isClickingTabRef.current = true

    if (tag === 'all') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } else {
      const el = document.getElementById(`section-${tag}`)
      if (el) {
        const yOffset = -145
        const y = el.getBoundingClientRect().top + window.pageYOffset + yOffset
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' })
      }
    }
    setTimeout(() => { isClickingTabRef.current = false }, 800)
  }

  const totalItems = getTotalItems()
  const subtotal = getSubtotal()

  const activeProducts = activeCategoryTag === 'all'
    ? categories.find(c => c.tag === 'all')?.products || []
    : null

  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#09090b] pb-20 relative">
      <FloatingEmojis type={isCafe ? 'cafe' : 'food'} />
      {/* Sticky Top Header (Back Button, Name & Search) */}
      <div className="sticky top-0 z-50 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-xl border-b border-zinc-200/60 dark:border-zinc-800/60">
        <div className={cn("mx-auto px-4 h-12 sm:h-14 flex items-center justify-between", isCafe ? "max-w-4xl" : "max-w-3xl")}>
          <button
            onClick={() => router.back()}
            className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
            <span className="text-xs font-bold hidden sm:inline">Back</span>
          </button>

          <h1 className={cn(
            "text-sm font-black text-zinc-900 dark:text-zinc-100 truncate max-w-[200px] transition-opacity duration-300",
            isScrolledPastHero ? "opacity-100" : "opacity-0"
          )}>
            {restaurant.name}
          </h1>

          <button
            onClick={() => { setShowSearch(!showSearch); triggerHaptic('light') }}
            className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            {showSearch ? <X className="h-5 w-5 text-zinc-500" /> : <Search className="h-5 w-5 text-zinc-500" />}
          </button>
        </div>

        {/* Search Bar */}
        <AnimatePresence>
          {showSearch && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden border-t border-zinc-100 dark:border-zinc-800"
            >
              <div className={cn("mx-auto px-4 py-2", isCafe ? "max-w-4xl" : "max-w-3xl")}>
                <div className="relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    placeholder={`Search in ${restaurant.name}...`}
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-9 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                    autoFocus
                  />
                  {searchQuery && (
                    <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400">
                      <X size={16} />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Restaurant Hero Banner */}
      <div className="relative w-full aspect-[16/8.5] sm:aspect-auto sm:h-[220px] overflow-hidden">
        {(() => {
          const effectiveBanner = restaurant.bannerUrl || 
            (restaurant.slug?.includes('as-') || restaurant.name?.toLowerCase().includes('a.s') 
              ? '/as_restaurant_banner.webp' 
              : restaurant.slug?.includes('wedson') 
                ? '/wedson_restaurant_banner.webp' 
                : null);

          return effectiveBanner ? (
            <Image
              src={effectiveBanner}
              alt={restaurant.name}
              fill
              className="object-cover"
              sizes="100vw"
              priority
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-orange-500 via-red-500 to-pink-500" />
          )
        })()}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

        {/* Restaurant Info Overlay */}
        <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-6">
          <div className={cn("mx-auto flex items-end gap-3", isCafe ? "max-w-4xl" : "max-w-3xl")}>
            {/* Logo */}
            {restaurant.logoUrl && (
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border-2 border-white/30 overflow-hidden flex-shrink-0 bg-white shadow-lg">
                <Image src={restaurant.logoUrl} alt={restaurant.name} width={64} height={64} className="object-cover w-full h-full" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <h2 className="text-lg sm:text-2xl font-black text-white drop-shadow-lg leading-tight">
                {restaurant.name}
              </h2>
              <p className="text-xs sm:text-sm font-bold text-white/95 drop-shadow-md line-clamp-2 mt-0.5 leading-snug">
                {restaurant.description || (restaurant.cuisineTags && restaurant.cuisineTags.length > 0 ? `${restaurant.cuisineTags.join(' • ')} Specials` : 'Delicious North Indian Curries, Gravies & Fast Food Specials')}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                {restaurant.cuisineTags?.slice(0, 4).map((tag: string) => (
                  <span key={tag} className="text-[9px] font-extrabold uppercase tracking-wider text-white bg-black/40 backdrop-blur-xs border border-white/20 px-2 py-0.5 rounded-full shadow-2xs">
                    {tag}
                  </span>
                ))}
                {restaurant.isPureVeg && (
                  <span className="flex items-center gap-0.5 text-[9.5px] font-black text-emerald-400 bg-emerald-950/70 backdrop-blur-xs border border-emerald-500/40 px-2 py-0.5 rounded-full shadow-2xs">
                    <Leaf size={10} /> Pure Veg
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Discount Badge */}
        {restaurant.discountOffer && (
          <div className="absolute top-3 right-3 bg-blue-600 text-white px-2.5 py-1 rounded-lg shadow-lg">
            <span className="text-[10px] font-black">{restaurant.discountOffer}</span>
          </div>
        )}
      </div>

      {/* Mobile SLA Info Strip */}
      <div className={cn("mx-auto px-4 py-3 flex items-center justify-between gap-2", isCafe ? "max-w-4xl" : "max-w-3xl")}>
        <div className="flex items-center gap-3 overflow-x-auto scrollbar-hide">
          {/* Rating Badge */}
          {restaurant.rating && (
            <button
              onClick={() => {
                const el = document.getElementById('restaurant-reviews-section')
                if (el) el.scrollIntoView({ behavior: 'smooth' })
                triggerHaptic('light')
              }}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 rounded-lg shrink-0 cursor-pointer transition-all active:scale-95 shadow-xs"
              title="Click to view reviews"
            >
              <Star size={12} className="fill-white" />
              <span className="text-xs font-black tabular-nums">{Number(restaurant.rating).toFixed(1)}</span>
              <span className="text-[10px] opacity-90 font-bold">({reviews.length} reviews)</span>
            </button>
          )}
          {/* Delivery Time */}
          <div className="flex items-center gap-1 text-xs font-bold text-zinc-600 dark:text-zinc-400 shrink-0">
            <Clock size={13} className="text-zinc-400" />
            <span>30-40 min</span>
          </div>
        </div>
      </div>

      {/* Closed Kitchen Operating Hours Banner */}
      {(() => {
        const operatingStatus = checkStoreOperatingStatus(restaurant)
        if (!operatingStatus.isOpen) {
          return (
            <div className="bg-rose-500/10 border-b border-rose-500/20 px-4 py-2.5 text-center text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center justify-center gap-2">
              <Moon className="h-4 w-4 shrink-0" />
              <span>🌙 Kitchen Currently Closed — {operatingStatus.formattedScheduleStr || 'Not accepting orders right now.'}</span>
            </div>
          )
        }
        return null
      })()}

      {/* Menu / Reviews Sub-tabs */}
      <div className={cn("mx-auto px-4 pt-3 pb-1.5 flex gap-5 border-b border-zinc-200 dark:border-zinc-800", isCafe ? "max-w-4xl" : "max-w-3xl")}>
        <button
          onClick={() => { setActiveSubTab('menu'); triggerHaptic('light') }}
          className={cn(
            "pb-1.5 text-xs font-black uppercase tracking-wider transition-all border-b-2 cursor-pointer",
            activeSubTab === 'menu'
              ? "border-orange-500 text-orange-500"
              : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          )}
        >
          Menu
        </button>
        <button
          onClick={() => { setActiveSubTab('reviews'); triggerHaptic('light') }}
          className={cn(
            "pb-1.5 text-xs font-black uppercase tracking-wider transition-all border-b-2 cursor-pointer",
            activeSubTab === 'reviews'
              ? "border-orange-500 text-orange-500"
              : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          )}
        >
          Reviews ({reviews.length})
        </button>
      </div>

      {/* Horizontal Visual Category Menu (Rendered Directly Below MENU, Sticks to Top on Scroll, Centers Active Category) */}
      {activeSubTab === 'menu' && (
        <div className="sticky top-[48px] sm:top-[56px] z-40 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-xl border-b border-zinc-200/80 dark:border-zinc-800/80 shadow-[0_4px_16px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.35)] py-2">
          <div className={cn("mx-auto px-4", isCafe ? "max-w-4xl" : "max-w-3xl")}>
            <div 
              id="mobile-cafe-sidebar"
              className="flex items-center gap-3 overflow-x-auto scrollbar-hide snap-x snap-mandatory py-0.5 scroll-smooth"
            >
              {categories.map((cat: any) => {
                const isActive = activeCategoryTag === cat.tag
                const fallbackProductImage =
                  cat.products?.find((p: any) => p.imageUrl || p.image)?.imageUrl ||
                  cat.products?.[0]?.imageUrl ||
                  cat.products?.[0]?.image ||
                  null

                const image =
                  cat.tag === 'all'
                    ? (restaurant.logoUrl || '/cafe_all_menu_category.webp')
                    : (cat.imageUrl || cat.image || getCafeSectionImage(cat.tag) || fallbackProductImage || null)

                return (
                  <CategoryTabItem
                    key={cat.tag}
                    cat={cat}
                    isActive={isActive}
                    image={image}
                    onClick={(e) => {
                      e.preventDefault()
                      scrollToSection(cat.tag)
                    }}
                  />
                )
              })}
            </div>
          </div>
        </div>
      )}

      {activeSubTab === 'menu' ? (
        <>
          {/* Swiggy/Zepto-style Restaurant Offers Carousel */}
          <div className={cn("mx-auto px-4 pt-1", isCafe ? "max-w-4xl" : "max-w-3xl")}>
            <RestaurantOffersCarousel
              restaurantId={restaurant.id}
              restaurantName={restaurant.name}
            />
          </div>

          {/* Veg Toggle + Info Bar */}
          <div className={cn("mx-auto px-4 py-2 flex items-center justify-between bg-zinc-100/60 dark:bg-zinc-900/60 rounded-2xl border border-zinc-200/50 dark:border-zinc-800/50 my-2", isCafe ? "max-w-4xl" : "max-w-3xl")}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2.5 py-1 bg-orange-500/10 text-orange-600 dark:text-orange-400 rounded-lg text-[10px] font-black uppercase tracking-wider shrink-0">
                {products.length} ITEMS
              </span>
              <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 hidden sm:inline">
                Fresh & Fast Delivery
              </span>
            </div>
            {hasNonVegItems ? (
              <button
                onClick={() => { setIsVegOnly(!isVegOnly); triggerHaptic('light') }}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95",
                  isVegOnly
                    ? "bg-emerald-600 text-white shadow-emerald-500/20"
                    : "bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
                )}
              >
                <Leaf size={12} className={isVegOnly ? "text-white" : "text-emerald-600"} />
                <span>Veg Only</span>
              </button>
            ) : restaurant.isPureVeg ? (
              <span className="flex items-center gap-1 text-[10px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20 shrink-0">
                <Leaf size={12} className="text-emerald-500" /> 100% Pure Veg Kitchen
              </span>
            ) : (
              <span className="flex items-center gap-1 text-[10px] font-black text-rose-600 dark:text-rose-400 bg-rose-500/10 px-2.5 py-1 rounded-full border border-rose-500/20 shrink-0">
                🍗 Non-Veg Kitchen
              </span>
            )}
          </div>

          {/* Menu Content */}
          <div className={cn("mx-auto px-4", isCafe ? "max-w-4xl" : "max-w-3xl")}>
            {products.length === 0 ? (
              /* Empty state */
              <div className="flex flex-col items-center justify-center py-20 gap-3">
                <span className="text-5xl">🍽️</span>
                <p className="text-sm font-bold text-zinc-500">Menu not available yet</p>
                <p className="text-[11px] text-zinc-400">Check back soon!</p>
              </div>
            ) : searchQuery && categories[0]?.products?.length === 0 ? (
              /* Empty search state */
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <span className="text-4xl">🔍</span>
                <p className="text-sm font-bold text-zinc-500">No items found for &quot;{searchQuery}&quot;</p>
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-[11px] font-bold text-orange-500"
                >
                  Clear search
                </button>
              </div>
            ) : (
              <div className="w-full space-y-8 mt-2">
                {categories.filter(c => c.tag !== 'all').map(cat => {
                  const isCollapsed = expandedCategories.has(cat.tag)
                  const isExpanded = !isCollapsed || searchQuery !== ''

                  return (
                    <div 
                      key={cat.tag} 
                      id={`section-${cat.tag}`}
                      className="space-y-3 pt-3 border-t border-zinc-200/50 dark:border-zinc-800/40 first:border-t-0 scroll-mt-24"
                    >
                      <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider text-text-primary">
                            {cat.title} Specials
                          </h4>
                          <span className="text-[10px] font-bold text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-full">
                            {cat.products.length} items
                          </span>
                        </div>
                        <button
                          onClick={() => {
                            triggerHaptic('light')
                            toggleCategoryExpand(cat.tag)
                          }}
                          className="text-[11px] font-black text-orange-600 hover:opacity-85 flex items-center gap-0.5 select-none cursor-pointer"
                        >
                          <span>{isExpanded ? 'Collapse' : `See All (${cat.products.length})`}</span>
                          <ChevronRight size={12} strokeWidth={3} className={cn("transition-transform duration-200", isExpanded && "rotate-90")} />
                        </button>
                      </div>

                      {isExpanded ? (
                        /* Expanded: Full Grid Layout (Top to Bottom) */
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                          {cat.products.map((product: any) => (
                            <div key={product.id} className="w-full">
                              <ProductCard
                                product={{
                                  ...product,
                                  menuSection: product.menuSection || cat.tag || cat.title,
                                  restaurant,
                                  restaurantIsOpen: operatingStatus.isOpen,
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        /* Collapsed: Horizontal Slider Layout */
                        <div className="flex gap-3.5 md:gap-4 overflow-x-auto pb-3 pt-1.5 scrollbar-hide snap-x snap-mandatory scroll-smooth px-1">
                          {cat.products.map((product: any) => (
                            <div key={product.id} className="w-[140px] min-[375px]:w-[160px] sm:w-[180px] md:w-[200px] shrink-0 snap-start">
                              <ProductCard
                                product={{
                                  ...product,
                                  menuSection: product.menuSection || cat.tag || cat.title,
                                  restaurant,
                                  restaurantIsOpen: operatingStatus.isOpen,
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {/* Darkstore Chilled Drinks & Ice Cream Recommendations */}
            {recommendedAddons && recommendedAddons.length > 0 && (
              <div className="w-full mt-10 pt-6 border-t border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xl">🥤🍦</span>
                      <h3 className="text-base sm:text-lg font-black text-zinc-900 dark:text-zinc-50">
                        Frequently Ordered Together
                      </h3>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Chilled cold drinks & sweet desserts from FastMinute Darkstore
                    </p>
                  </div>
                  <span className="text-[11px] font-bold text-orange-500 hidden sm:inline">
                    Slide for more →
                  </span>
                </div>

                <div className="flex gap-3.5 md:gap-4 overflow-x-auto pb-4 pt-1 scrollbar-hide snap-x snap-mandatory scroll-smooth px-1">
                  {recommendedAddons.map((addon: any) => (
                    <div key={addon.id} className="w-[140px] min-[375px]:w-[160px] sm:w-[180px] md:w-[200px] shrink-0 snap-start">
                      <ProductCard
                        product={{
                          ...addon,
                          restaurantIsOpen: operatingStatus.isOpen,
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Reviews Panel (Shown ONLY when Reviews Tab is active) */
        <div 
          id="restaurant-reviews-section" 
          className={cn(
            "mx-auto px-4 py-6 space-y-6 animate-fade-in", 
            isCafe ? "max-w-4xl" : "max-w-3xl"
          )}
        >
          {/* Average Rating Stats Card */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800/60 rounded-3xl p-6 flex flex-col sm:flex-row items-center gap-6 shadow-sm">
            <div className="text-center sm:border-r border-zinc-200 dark:border-zinc-850 sm:pr-8 flex-shrink-0">
              <h4 className="text-4xl font-black text-zinc-900 dark:text-zinc-50">{restaurant.rating?.toFixed(1) || '4.0'}</h4>
              <div className="flex items-center justify-center gap-0.5 my-1.5 text-yellow-400">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star key={s} size={16} className={cn("fill-current", s <= Math.round(restaurant.rating || 4) ? "text-yellow-400" : "text-zinc-200 dark:text-zinc-700")} />
                ))}
              </div>
              <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">{reviews.length} ratings</p>
            </div>
            
            {/* Add Review Form */}
            <form onSubmit={handleSubmitReview} className="flex-1 w-full space-y-3">
              <h5 className="text-xs font-black uppercase tracking-tight text-zinc-800 dark:text-zinc-200">Write a Review</h5>
              
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => { setNewRating(s); triggerHaptic('light') }}
                    className="text-yellow-400 p-0.5"
                  >
                    <Star size={20} className={cn("transition-colors", s <= newRating ? "fill-yellow-400 text-yellow-400" : "text-zinc-300 dark:text-zinc-700")} />
                  </button>
                ))}
              </div>

              <div className="space-y-2.5">
                {session?.user ? (
                  <div className="flex items-center justify-between px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700/80 rounded-xl">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-orange-500/10 text-orange-600 dark:text-orange-400 font-bold text-xs flex items-center justify-center">
                        {(session.user.name || 'U').charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                          <span>{session.user.name || 'Verified User'}</span>
                          <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                            <ShieldCheck className="w-2.5 h-2.5" />
                            Verified Account
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400">Reviewing from your registered account</p>
                      </div>
                    </div>
                    <Lock className="w-3.5 h-3.5 text-zinc-400" />
                  </div>
                ) : (
                  <div className="flex items-center justify-between p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs">
                    <div className="text-amber-800 dark:text-amber-300 font-medium">
                      Log in to your FastMinute account to submit a review
                    </div>
                    <button
                      type="button"
                      onClick={() => router.push('/login')}
                      className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold shrink-0"
                    >
                      Log In
                    </button>
                  </div>
                )}
                <textarea
                  placeholder="Tell us about your experience (food quality, packaging, delivery)..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-750 rounded-2xl focus:outline-none focus:ring-2 focus:ring-orange-500/40 min-h-[70px] resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingReview || !session?.user}
                className="w-full sm:w-auto px-4 py-2 bg-orange-500 text-white rounded-xl text-xs font-black shadow-md shadow-orange-500/25 active:scale-95 transition-all flex items-center justify-center gap-1 disabled:opacity-50"
              >
                {isSubmittingReview ? 'Submitting...' : session?.user ? 'Submit Review' : 'Sign in to Review'}
              </button>
            </form>
          </div>

          {/* Reviews List */}
          <div className="space-y-4">
            <h4 className="text-[13px] font-black uppercase tracking-wider text-zinc-900 dark:text-zinc-100">Customer Feedback</h4>
            {reviewsLoading ? (
              <div className="flex justify-center items-center py-10">
                <RefreshCw className="h-6 w-6 text-orange-500 animate-spin" />
              </div>
            ) : reviews.length === 0 ? (
              <div className="text-center py-12 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-3xl">
                <span className="text-3xl">💬</span>
                <p className="text-xs font-bold text-zinc-400 mt-2">No reviews yet for this restaurant.</p>
                <p className="text-[10px] text-zinc-400/80 mt-0.5">Be the first to review after your order is delivered!</p>
              </div>
            ) : (
              <div className="space-y-3">
                {reviews.map((rev) => {
                  const rawName = rev.user?.name || ''
                  const displayName = (!rawName || rawName.includes('Guest Shopper') || rawName.toLowerCase().startsWith('guest'))
                    ? 'Verified Customer'
                    : rawName

                  return (
                    <div key={rev.id} className="bg-white dark:bg-zinc-900 border border-zinc-200/50 dark:border-zinc-800/50 rounded-2xl p-4 space-y-2.5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {rev.user?.image ? (
                            <div className="w-8 h-8 rounded-full overflow-hidden relative">
                              <Image src={rev.user.image} alt={displayName} fill className="object-cover" />
                            </div>
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 flex items-center justify-center text-xs font-black">
                              {displayName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <p className="text-xs font-black text-zinc-900 dark:text-zinc-100">{displayName}</p>
                            <p className="text-[9px] font-bold text-zinc-400">{formatDate(rev.createdAt, 'dd MMM yyyy')}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 text-yellow-400 bg-yellow-400/5 dark:bg-yellow-400/10 px-2 py-0.5 rounded-full border border-yellow-400/10">
                          <Star size={11} className="fill-current" />
                          <span className="text-[10px] font-black">{rev.rating}</span>
                        </div>
                      </div>

                      {rev.comment && (
                        <p className="text-xs font-bold text-zinc-700 dark:text-zinc-300 leading-relaxed pl-1">
                          {rev.comment}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
