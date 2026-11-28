'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import Link from 'next/link'
import { ProductCard } from '@/components/product/product-card'
import { Category, Product } from '@/types'
import { cn, isProductInStock, getProductPrice } from '@/lib/utils'
import { ShoppingBag, Search, X, ChevronRight, ArrowLeft } from 'lucide-react'
import { useSearchParams, useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { useUIStore } from '@/stores/ui-store'
import { triggerHaptic } from '@/lib/haptic'

import { DEFAULT_CAFE_MENU_SECTIONS, DEFAULT_RESTAURANT_MENU_SECTIONS } from '@/lib/constants'

interface Subcategory {
  id: string
  name: string
  emoji: string
  imageUrl?: string | null
  filterFn: (p: Product) => boolean
}



function getSubcategories(
  categorySlug: string,
  products: Product[],
  settings: Record<string, any> = {},
  categoryStatus: Record<string, boolean> = {},
  allCategories: Category[] = [],
  activeCategory?: Category
): Subcategory[] {
  const list: Subcategory[] = [
    {
      id: 'all',
      name: 'All Items',
      emoji: '✨',
      filterFn: () => true
    }
  ]

  const normSlug = (categorySlug || '').toLowerCase().trim()

  // 1. Check if Admin has created/edited custom DB subcategories under activeCategory
  // If activeCategory is a subcategory itself, its sibling subcategories share the same parentId
  const parentId = activeCategory?.parentId
  const dbChildCategories = activeCategory && allCategories.length > 0
    ? (parentId
        ? allCategories.filter((c) => c.parentId && c.parentId === parentId)
        : allCategories.filter((c) => c.parentId && (c.parentId === activeCategory.id || c.parentId === activeCategory.slug)))
    : []

  if (dbChildCategories.length > 0) {
    dbChildCategories.forEach((child) => {
      const hasImage = Boolean(child.imageUrl && (child.imageUrl.startsWith('http') || child.imageUrl.startsWith('/')))
      list.push({
        id: child.id,
        name: child.name,
        emoji: child.imageUrl && !child.imageUrl.startsWith('http') && child.imageUrl.length < 5 ? child.imageUrl : '🏷️',
        imageUrl: hasImage ? child.imageUrl : null,
        filterFn: (p) =>
          Boolean(
            p.categoryId === child.id ||
            (p.category && (p.category.id === child.id || p.category.slug === child.slug))
          )
      })
    })
    return list
  }

  return list
}

const CATEGORY_THEMES: Record<string, {
  primaryText: string
  activeBg: string
  glow: string
  border: string
  indicatorBg: string
}> = {
  'fruits-vegetables': {
    primaryText: 'text-emerald-600 dark:text-emerald-400',
    activeBg: 'bg-emerald-50/50 dark:bg-emerald-950/10',
    glow: 'shadow-[0_0_12px_rgba(16,185,129,0.25)]',
    border: 'border-emerald-500/50 dark:border-emerald-500/30',
    indicatorBg: 'bg-emerald-500'
  },
  'dairy-breakfast': {
    primaryText: 'text-blue-600 dark:text-blue-400',
    activeBg: 'bg-blue-50/50 dark:bg-blue-950/10',
    glow: 'shadow-[0_0_12px_rgba(59,130,246,0.25)]',
    border: 'border-blue-500/50 dark:border-blue-500/30',
    indicatorBg: 'bg-blue-500'
  },
  'snacks-munchies': {
    primaryText: 'text-amber-600 dark:text-amber-400',
    activeBg: 'bg-amber-50/50 dark:bg-amber-950/10',
    glow: 'shadow-[0_0_12px_rgba(245,158,11,0.25)]',
    border: 'border-amber-500/50 dark:border-amber-500/30',
    indicatorBg: 'bg-amber-500'
  },
  'beverages': {
    primaryText: 'text-slate-700 dark:text-zinc-300',
    activeBg: 'bg-zinc-100/50 dark:bg-zinc-800/20',
    glow: 'shadow-[0_0_12px_rgba(113,113,122,0.2)]',
    border: 'border-zinc-400/50 dark:border-zinc-700/50',
    indicatorBg: 'bg-zinc-600'
  },
  'personal-care': {
    primaryText: 'text-pink-600 dark:text-pink-400',
    activeBg: 'bg-pink-50/50 dark:bg-pink-950/10',
    glow: 'shadow-[0_0_12px_rgba(236,72,153,0.25)]',
    border: 'border-pink-500/50 dark:border-pink-500/30',
    indicatorBg: 'bg-pink-500'
  },
  'household': {
    primaryText: 'text-teal-600 dark:text-teal-400',
    activeBg: 'bg-teal-50/50 dark:bg-teal-950/10',
    glow: 'shadow-[0_0_12px_rgba(20,184,166,0.25)]',
    border: 'border-teal-500/50 dark:border-teal-500/30',
    indicatorBg: 'bg-teal-500'
  },
  'bakery-biscuits': {
    primaryText: 'text-amber-800 dark:text-amber-400',
    activeBg: 'bg-amber-50/40 dark:bg-amber-950/10',
    glow: 'shadow-[0_0_12px_rgba(217,119,6,0.25)]',
    border: 'border-amber-500/50 dark:border-amber-500/30',
    indicatorBg: 'bg-amber-600'
  },
  'atta-rice-dal': {
    primaryText: 'text-yellow-600 dark:text-yellow-400',
    activeBg: 'bg-yellow-50/50 dark:bg-yellow-950/10',
    glow: 'shadow-[0_0_12px_rgba(234,179,8,0.25)]',
    border: 'border-yellow-500/50 dark:border-yellow-500/30',
    indicatorBg: 'bg-yellow-500'
  },
  'ice-cream': {
    primaryText: 'text-cyan-600 dark:text-cyan-400',
    activeBg: 'bg-cyan-50/50 dark:bg-cyan-950/10',
    glow: 'shadow-[0_0_12px_rgba(6,182,212,0.25)]',
    border: 'border-cyan-500/50 dark:border-cyan-500/30',
    indicatorBg: 'bg-cyan-500'
  }
}

const DEFAULT_THEME = {
  primaryText: 'text-[#FF2E55] dark:text-rose-400',
  activeBg: 'bg-rose-50/50 dark:bg-rose-950/10',
  glow: 'shadow-[0_0_12px_rgba(255,46,85,0.25)]',
  border: 'border-[#FF2E55]/50 dark:border-rose-500/30',
  indicatorBg: 'bg-[#FF2E55]'
}

interface CategoryPageClientProps {
  categories: Category[]
  initialProducts: Product[]
  activeCategory: Category
  countsMap: Record<string, number>
}

export function CategoryPageClient({
  categories,
  initialProducts,
  activeCategory,
  countsMap,
}: CategoryPageClientProps) {
  const router = useRouter()
  const settings = useUIStore((s) => s.settings) || {}
  const categoryStatus = useUIStore((s) => s.categoryStatus) || {}
  const searchParams = useSearchParams()
  const subcatParam = searchParams.get('subcat')
  const theme = useMemo(() => CATEGORY_THEMES[activeCategory.slug] || DEFAULT_THEME, [activeCategory.slug])
  const [searchQuery, setSearchQuery] = useState('')
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false)
  const [sort, setSort] = useState<string>('popularity')
  const [vegFilter, setVegFilter] = useState<'all' | 'veg' | 'nonveg'>('all')
  const [showPriceFilter, setShowPriceFilter] = useState(false)
  const [activeSubcategoryId, setActiveSubcategoryId] = useState('all')

  const maxPriceOfCategory = useMemo(() => {
    if (initialProducts.length === 0) return 1000
    return Math.max(...initialProducts.map((p) => p.price))
  }, [initialProducts])

  const [maxPrice, setMaxPrice] = useState<number>(1000)

  const [columns, setColumns] = useState<2 | 3>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('category_layout_columns')
      if (saved === '3') return 3
    }
    return 2
  })
  const [visibleCount, setVisibleCount] = useState(24)

  const toggleColumns = () => {
    const newCols = columns === 2 ? 3 : 2
    setColumns(newCols)
    localStorage.setItem('category_layout_columns', String(newCols))
  }

  // Reset visibleCount when filters change
  useEffect(() => {
    setVisibleCount(24)
  }, [searchQuery, activeSubcategoryId, sort, vegFilter, maxPrice])


  const subcategories = useMemo(() => {
    return getSubcategories(activeCategory.slug, initialProducts, settings, categoryStatus, categories, activeCategory)
  }, [activeCategory, initialProducts, settings, categoryStatus, categories])

  // Reset maxPrice & subcategory when switching categories
  useEffect(() => {
    setMaxPrice(maxPriceOfCategory)
    if (subcatParam) {
      const matched = subcategories.find(
        (s) => s.id.toLowerCase() === subcatParam.toLowerCase() ||
               (categories.find(c => c.id === s.id)?.slug.toLowerCase() === subcatParam.toLowerCase())
      )
      setActiveSubcategoryId(matched ? matched.id : subcatParam)
    } else if (activeCategory.parentId) {
      setActiveSubcategoryId(activeCategory.id)
    } else {
      setActiveSubcategoryId('all')
    }
  }, [maxPriceOfCategory, activeCategory.slug, activeCategory.id, activeCategory.parentId, subcatParam, subcategories, categories])

  const desktopSentinelRef = useRef<HTMLDivElement>(null)
  const mobileSentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const desktopSentinel = desktopSentinelRef.current
    const mobileSentinel = mobileSentinelRef.current

    const observer = new IntersectionObserver((entries) => {
      const entry = entries[0]
      if (entry.isIntersecting) {
        setVisibleCount((prev) => prev + 12)
      }
    }, {
      rootMargin: '200px',
    })

    if (desktopSentinel) observer.observe(desktopSentinel)
    if (mobileSentinel) observer.observe(mobileSentinel)

    return () => {
      observer.disconnect()
    }
  }, [])

  // Center active category tab on mobile horizontal scroll bar on mount
  useEffect(() => {
    const activeTabEl = document.getElementById(`category-tab-${activeCategory.slug}`)
    const containerEl = document.getElementById('mobile-category-scrollbar')
    if (activeTabEl && containerEl) {
      const timer = setTimeout(() => {
        const containerWidth = containerEl.clientWidth
        const tabOffsetLeft = activeTabEl.offsetLeft
        const tabWidth = activeTabEl.clientWidth
        const targetScrollLeft = tabOffsetLeft - (containerWidth / 2) + (tabWidth / 2)
        
        containerEl.scrollTo({
          left: targetScrollLeft,
          behavior: 'auto'
        })
      }, 50)
      return () => clearTimeout(timer)
    }
  }, [activeCategory.slug])

  const sortOptions = [
    { label: 'Popularity', value: 'popularity' },
    { label: 'Price: Low to High', value: 'price-asc' },
    { label: 'Price: High to Low', value: 'price-desc' },
    { label: 'Big Discounts', value: 'discount-desc' },
  ]


  // Filter and sort products in memory
  const processedProducts = useMemo(() => {
    let result = [...initialProducts]

    // 0. Filter by subcategory
    const activeSub = subcategories.find((s) => s.id === activeSubcategoryId)
    if (activeSub && activeSub.id !== 'all') {
      const filtered = result.filter(activeSub.filterFn)
      if (filtered.length > 0) {
        result = filtered
      }
    }

    // 1. Filter by search query
    if (searchQuery.trim()) {
      const words = searchQuery.toLowerCase().trim().split(/\s+/).filter(Boolean)
      result = result.filter((p) =>
        words.every((word) =>
          p.name.toLowerCase().includes(word) ||
          (p.description && p.description.toLowerCase().includes(word)) ||
          p.tags.some((t) => t.toLowerCase().includes(word))
        )
      )
    }

    // 2. Filter by Veg/Non-Veg
    if (vegFilter === 'veg') {
      result = result.filter((p) => {
        const tags = p.tags?.map((t) => t.toLowerCase()) || []
        const isNonVeg = tags.includes('nonveg') || tags.includes('non-veg') || tags.includes('chicken') || tags.includes('egg') || tags.includes('mutton') || tags.includes('meat')
        return !isNonVeg
      })
    } else if (vegFilter === 'nonveg') {
      result = result.filter((p) => {
        const tags = p.tags?.map((t) => t.toLowerCase()) || []
        return tags.includes('nonveg') || tags.includes('non-veg') || tags.includes('chicken') || tags.includes('egg') || tags.includes('mutton') || tags.includes('meat')
      })
    }

    // 3. Filter by Price Limit
    result = result.filter((p) => p.price <= maxPrice)

    // 4. Sort results
    if (sort === 'price-asc') {
      result.sort((a, b) => getProductPrice(a) - getProductPrice(b))
    } else if (sort === 'price-desc') {
      result.sort((a, b) => getProductPrice(b) - getProductPrice(a))
    } else if (sort === 'discount-desc') {
      result.sort((a, b) => b.discount - a.discount)
    }

    // Stable sort: keep out-of-stock items at the bottom
    result.sort((a, b) => {
      const aInStock = isProductInStock(a)
      const bInStock = isProductInStock(b)
      if (aInStock && !bInStock) return -1
      if (!aInStock && bInStock) return 1
      return 0
    })

    return result
  }, [initialProducts, searchQuery, vegFilter, maxPrice, sort, activeSubcategoryId, subcategories])

  const categoryBanners: Record<string, { gradient: string; title: string; subtitle: string; emoji: string }> = {
    'fruits-vegetables': {
      gradient: 'from-[#EAFDF4] via-white to-[#F0FDF4] dark:from-emerald-950/15 dark:to-zinc-950 border-emerald-100/10 dark:border-emerald-950/10',
      title: 'FARM DIRECT',
      subtitle: '100% Farm-Fresh Organic',
      emoji: '🥬',
    },
    'dairy-breakfast': {
      gradient: 'from-[#EEF2FF] via-white to-[#EFF6FF] dark:from-blue-950/15 dark:to-zinc-950 border-blue-100/10 dark:border-blue-950/10',
      title: 'FRESH DAILY',
      subtitle: 'Chilled Dairy & Bread Essentials',
      emoji: '🥛',
    },
    'snacks-munchies': {
      gradient: 'from-[#FFF7ED] via-white to-[#FFFBEB] dark:from-orange-950/15 dark:to-zinc-950 border-orange-100/10 dark:border-orange-950/10',
      title: 'SNACK TIME',
      subtitle: 'Crunchy & Sweet Treats',
      emoji: '🍿',
    },
    'beverages': {
      gradient: 'from-[#FAF5FF] via-white to-[#FDF2F8] dark:from-purple-950/15 dark:to-zinc-950 border-purple-100/10 dark:border-purple-950/10',
      title: 'STAY HYDRATED',
      subtitle: 'Cool Drinks & Juices',
      emoji: '🥤',
    },
  }

  const activeBanner = categoryBanners[activeCategory.slug] || {
    gradient: 'from-[#fafafa] via-white to-[#f4f4f5] dark:from-zinc-900 dark:via-zinc-900/80 dark:to-zinc-950 border-border/20 dark:border-zinc-800/10',
    title: activeCategory.name.toUpperCase(),
    subtitle: 'Fresh Deals in Ghatampur',
    emoji: '🛒',
  }

  const activeSubcategory = subcategories.find((s) => s.id === activeSubcategoryId) || subcategories[0]

  return (
    <div className="container mx-auto px-2 min-h-[calc(100vh-140px)] py-4 max-w-7xl">
      {/* -------------------- DESKTOP LAYOUT -------------------- */}
      <div className="hidden md:flex flex-col gap-6">
        {/* Desktop Breadcrumbs */}
        <nav className="flex items-center gap-1.5 text-[9px] font-black text-zinc-450 dark:text-zinc-500 uppercase tracking-widest select-none bg-zinc-50 dark:bg-zinc-900/30 px-3 py-1.5 rounded-full w-fit border border-zinc-150/40 dark:border-zinc-800/20 mb-3">
          <Link href="/" className="hover:text-primary transition-colors">Home</Link>
          <ChevronRight size={10} className="text-zinc-350 dark:text-zinc-700" />
          {activeSubcategoryId && activeSubcategoryId !== 'all' ? (
            <>
              <Link href={`/category/${activeCategory.slug}`} className="hover:text-primary transition-colors">
                {activeCategory.name}
              </Link>
              <ChevronRight size={10} className="text-zinc-350 dark:text-zinc-700" />
              <span className="text-[#FF2E55] font-extrabold">{activeSubcategory.name}</span>
            </>
          ) : (
            <span className="text-[#FF2E55] font-extrabold">{activeCategory.name}</span>
          )}
        </nav>

        <div className="flex gap-6">
          {/* Desktop Left Sidebar: Categories Navigation */}
          <aside className="w-64 flex-shrink-0 border border-border bg-card p-4 rounded-2xl h-fit sticky top-[96px] shadow-sm">
            <h3 className="font-bold text-text-primary text-base mb-4 px-2">Categories</h3>
            <div className="space-y-1.5">
              {categories.filter((cat) => !cat.parentId).map((cat) => {
                const isActive = cat.slug === activeCategory.slug
                return (
                  <Link
                    key={cat.id}
                    href={`/category/${cat.slug}`}
                    prefetch={false}
                    className={cn(
                      'flex items-center gap-3 w-full px-3 py-2 text-sm font-semibold rounded-xl transition-all duration-200 group',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-sm scale-[1.02]'
                        : 'text-text-secondary hover:bg-muted hover:text-text-primary'
                    )}
                  >
                    <span className="h-5 w-5 flex items-center justify-center shrink-0 overflow-hidden" role="img" aria-label={cat.name}>
                      {cat.imageUrl && (cat.imageUrl.startsWith('data:image/') || cat.imageUrl.startsWith('/') || cat.imageUrl.startsWith('http')) ? (
                        <img src={cat.imageUrl} alt={cat.name} className="h-full w-full object-cover rounded" loading="lazy" />
                      ) : (
                        <span className="text-base leading-none">{cat.imageUrl || '🛒'}</span>
                      )}
                    </span>
                    <span className="truncate">{cat.name}</span>
                    <span
                      className={cn(
                        'ml-auto text-[10px] font-extrabold px-1.5 py-0.5 rounded-full border transition-colors shrink-0',
                        isActive
                          ? 'bg-primary-foreground/20 text-primary-foreground border-primary-foreground/10'
                          : 'bg-muted text-text-secondary border-border group-hover:bg-background group-hover:text-text-primary'
                      )}
                    >
                      {countsMap[cat.id] || 0}
                    </span>
                  </Link>
                )
              })}
            </div>
          </aside>

          {/* Desktop Right Section: Header and Product Grid */}
          <main className="flex-grow space-y-6">
            {/* Category Header */}
            <div className="flex items-center justify-between border-b border-border/60 pb-4">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 flex items-center justify-center shrink-0 overflow-hidden" role="img" aria-label={activeCategory.name}>
                  {activeCategory.imageUrl && (activeCategory.imageUrl.startsWith('data:image/') || activeCategory.imageUrl.startsWith('/') || activeCategory.imageUrl.startsWith('http')) ? (
                    <img src={activeCategory.imageUrl} alt={activeCategory.name} className="h-full w-full object-cover rounded-lg" loading="lazy" />
                  ) : (
                    <span className="text-3xl leading-none">{activeCategory.imageUrl || '🛒'}</span>
                  )}
                </span>
                <div>
                  <h1 className="text-lg md:text-2xl font-extrabold text-text-primary tracking-tight">
                    {activeCategory.name}
                  </h1>
                  <p className="text-xs text-text-secondary mt-0.5">
                    Showing {processedProducts.length} of {initialProducts.length} products
                  </p>
                </div>
              </div>

              {/* Sorting Actions */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-text-secondary">Sort By:</span>
                <div className="flex gap-1 bg-muted p-1 rounded-xl">
                  {sortOptions.map((opt) => {
                    const isActive = sort === opt.value
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setSort(opt.value)}
                        className={cn(
                          'transparent px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer border-0 outline-none',
                          isActive
                            ? 'bg-card text-text-primary shadow-sm'
                            : 'text-text-secondary hover:text-text-primary'
                        )}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Desktop Subcategory Pills */}
            {subcategories.length > 1 && (
              <div className="flex flex-wrap gap-2 select-none">
                {subcategories.map((subcat) => {
                  const isActive = subcat.id === activeSubcategoryId
                  return (
                    <button
                      key={subcat.id}
                      onClick={() => {
                        if (activeCategory.parentId) {
                          if (subcat.id === 'all') {
                            const parentCat = categories.find(c => c.id === activeCategory.parentId)
                            if (parentCat) {
                              window.location.href = `/category/${parentCat.slug}`
                              return
                            }
                          } else if (subcat.id !== activeCategory.id) {
                            const targetCat = categories.find(c => c.id === subcat.id)
                            if (targetCat) {
                              window.location.href = `/category/${targetCat.slug}`
                              return
                            }
                          }
                        }
                        setActiveSubcategoryId(subcat.id)
                      }}
                      className={cn(
                        'flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-full transition-all duration-300 border cursor-pointer select-none active:scale-95 outline-none',
                        isActive
                          ? cn('bg-white dark:bg-zinc-900', theme.border, theme.glow, theme.primaryText)
                          : 'bg-card hover:bg-muted text-zinc-500 dark:text-zinc-400 border-zinc-200/80 dark:border-zinc-800/85 hover:border-zinc-300 dark:hover:border-zinc-700'
                      )}
                    >
                      {subcat.imageUrl ? (
                        <img
                          src={subcat.imageUrl}
                          alt={subcat.name}
                          className="w-4 h-4 rounded-full object-cover shrink-0 select-none"
                          onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none' }}
                        />
                      ) : (
                        <span className="text-sm filter drop-shadow-sm select-none leading-none">{subcat.emoji}</span>
                      )}
                      <span>{subcat.name}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {/* Search Bar and Dynamic Filters */}
            <div className="flex gap-3 items-center">
              <div className="relative flex-1 max-w-md bg-card rounded-xl border border-border shadow-sm overflow-hidden group">
                <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-text-muted" />
                <input
                  type="text"
                  placeholder={`Search in ${activeCategory.name}...`}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-transparent border-0 pl-10 pr-10 py-3 text-xs focus:outline-none focus:ring-0 font-semibold text-text-primary"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-3 p-0.5 hover:bg-muted text-text-secondary rounded-full"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowPriceFilter(!showPriceFilter)}
                className={cn(
                  'px-3.5 py-2 rounded-full border text-xs font-black flex items-center gap-1.5 transition-all select-none cursor-pointer',
                  maxPrice < maxPriceOfCategory
                    ? 'bg-primary/10 border-primary/30 text-primary font-extrabold'
                    : 'bg-card border-border hover:bg-muted text-text-secondary'
                )}
              >
                <span>Under ₹{maxPrice}</span>
                <span className={cn('text-[9px] transition-transform duration-200', showPriceFilter ? 'rotate-180' : '')}>▼</span>
              </button>
            </div>

            {showPriceFilter && (
              <div className="bg-card border border-border/60 p-4 rounded-2xl shadow-sm space-y-3 max-w-xs text-left animate-slide-down">
                <div className="flex justify-between text-[10px] font-black text-text-muted uppercase tracking-wider">
                  <span>Min: ₹0</span>
                  <span>Max: ₹{maxPriceOfCategory}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={maxPriceOfCategory}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-full accent-primary h-1 bg-muted rounded-lg appearance-none cursor-pointer"
                />
              </div>
            )}

            {processedProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 border border-dashed border-border bg-card rounded-2xl text-center p-6 shadow-sm">
                <ShoppingBag className="h-8 w-8 text-muted-foreground mb-4 animate-pulse-gentle" />
                <h2 className="text-base font-bold text-text-primary">No products found</h2>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 lg:grid-cols-4 gap-4">
                  {processedProducts.slice(0, visibleCount).map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
                {/* Desktop Sentinel */}
                <div ref={desktopSentinelRef} className="h-8 w-full flex items-center justify-center text-[10px] text-text-muted font-bold py-1 pointer-events-none select-none">
                  {visibleCount < processedProducts.length ? 'Loading more products...' : 'All products loaded'}
                </div>
              </>
            )}
          </main>
        </div>
      </div>

      {/* -------------------- MOBILE LAYOUT (FLUTTER APP BLINKIT/ZEPTO SPLIT RAIL) -------------------- */}
      <div className="md:hidden flex flex-col -mx-2 min-[375px]:-mx-4 -mt-4 min-h-screen bg-white dark:bg-zinc-950">
        {/* 1. Clean App-Style Top Bar: Back + Category Name + Expandable In-Category Search */}
        <div className="sticky top-0 z-30 bg-white dark:bg-zinc-950 border-b border-slate-100 dark:border-zinc-800/80 px-2.5 h-[52px] flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light')
              if (isMobileSearchOpen) {
                setIsMobileSearchOpen(false)
                setSearchQuery('')
              } else {
                router.back()
              }
            }}
            aria-label="Go back"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#0F172A] dark:text-white active:scale-90 transition-transform shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-[19px] h-[19px] stroke-[2.4]" />
          </button>

          {isMobileSearchOpen ? (
            <div className="flex-1 h-[36px] rounded-full bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-3 flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                placeholder={`Search in ${activeCategory.name}...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 bg-transparent border-0 text-[13px] font-semibold text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none min-w-0"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex-1 min-w-0">
                <h1 className="text-[16px] font-black text-[#0F172A] dark:text-white tracking-[-0.02em] truncate leading-tight">
                  {activeCategory.name}
                </h1>
                <p className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 leading-none mt-0.5">
                  {processedProducts.length} items {activeSubcategoryId !== 'all' ? `• ${activeSubcategory.name}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light')
                  setIsMobileSearchOpen(true)
                }}
                aria-label="Search in category"
                className="w-8 h-8 rounded-full bg-slate-100/90 dark:bg-zinc-900 border border-slate-200/70 dark:border-zinc-800 flex items-center justify-center text-[#0F172A] dark:text-white active:scale-90 transition-transform shrink-0 cursor-pointer"
              >
                <Search className="w-[16px] h-[16px] stroke-[2.3]" />
              </button>
            </>
          )}
        </div>

        {/* 2. Main Split Area: Left 76px Subcategory Rail (Soft Lavender Active Pill) + Right 2-Col Product Grid */}
        <div className="flex flex-1 min-h-0">
          {subcategories.length > 1 && (
            <aside className="w-[84px] min-[390px]:w-[90px] shrink-0 border-r border-[#E2E8F0] dark:border-zinc-800/80 bg-white dark:bg-zinc-950 py-2 px-1 space-y-1 overflow-y-auto max-h-[calc(100vh-108px)] scrollbar-none sticky top-[52px] self-start">
              {subcategories.map((subcat) => {
                const isActive = subcat.id === activeSubcategoryId
                const formattedName =
                  subcat.id === 'all'
                    ? 'All'
                    : subcat.name
                        .toLowerCase()
                        .split(' ')
                        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                        .join(' ')

                return (
                  <button
                    key={subcat.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection')
                      if (activeCategory.parentId) {
                        if (subcat.id === 'all') {
                          const parentCat = categories.find((c) => c.id === activeCategory.parentId)
                          if (parentCat) {
                            router.push(`/category/${parentCat.slug}`)
                            return
                          }
                        } else if (subcat.id !== activeCategory.id) {
                          const targetCat = categories.find((c) => c.id === subcat.id)
                          if (targetCat) {
                            router.push(`/category/${targetCat.slug}`)
                            return
                          }
                        }
                      }
                      setActiveSubcategoryId(subcat.id)
                    }}
                    className={cn(
                      'w-full flex flex-col items-center text-center py-2 px-1 rounded-[16px] transition-all cursor-pointer select-none outline-none active:scale-95',
                      isActive
                        ? 'bg-[#F3E8FF] dark:bg-purple-950/50'
                        : 'bg-transparent hover:bg-slate-50 dark:hover:bg-zinc-900'
                    )}
                  >
                    <div className="w-[52px] h-[52px] rounded-[14px] flex items-center justify-center overflow-hidden shrink-0 bg-slate-50/70 dark:bg-zinc-900/60">
                      {subcat.imageUrl ? (
                        <img
                          src={subcat.imageUrl}
                          alt={subcat.name}
                          className="w-[50px] h-[50px] object-contain scale-[1.04]"
                          onError={(e) => {
                            ;(e.currentTarget as HTMLElement).style.display = 'none'
                          }}
                        />
                      ) : (
                        <span className="text-[24px] leading-none select-none">
                          {subcat.id === 'all' ? '🧺' : subcat.emoji}
                        </span>
                      )}
                    </div>
                    <span
                      className={cn(
                        'text-[10px] leading-[1.15] tracking-[-0.02em] mt-1 line-clamp-2 w-full',
                        isActive
                          ? 'font-extrabold text-[#9333EA] dark:text-purple-300'
                          : 'font-semibold text-[#334155] dark:text-zinc-400'
                      )}
                    >
                      {formattedName}
                    </span>
                  </button>
                )
              })}
            </aside>
          )}

          {/* Right Product Feed (2-Col Blinkit Cards Immediately Visible Above the Fold) */}
          <div className="flex-1 min-w-0 bg-white dark:bg-zinc-950 px-2.5 py-2.5 space-y-2.5">
            {/* Compact Sort Pills Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
              {sortOptions.slice(0, 4).map((opt) => {
                const isActive = sort === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light')
                      setSort(opt.value)
                    }}
                    className={cn(
                      'px-2.5 py-1 rounded-full text-[10px] font-bold transition-all cursor-pointer shrink-0 border',
                      isActive
                        ? 'bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] border-[#0F172A] dark:border-white'
                        : 'bg-slate-50 dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 border-slate-200 dark:border-zinc-800'
                    )}
                  >
                    {opt.label.replace('Price: ', '')}
                  </button>
                )
              })}
            </div>

            {/* Smooth Fluid Crossfade Product Grid */}
            <AnimatePresence mode="wait">
              <motion.div
                key={`feed-${activeSubcategoryId}-${sort}-${searchQuery}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                {processedProducts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center px-4">
                    <ShoppingBag className="h-9 w-9 text-slate-300 dark:text-zinc-700 mb-3" />
                    <h2 className="text-[14px] font-extrabold text-slate-800 dark:text-zinc-200">
                      {searchQuery ? `No items matching "${searchQuery}"` : 'Fresh stock arriving soon!'}
                    </h2>
                    <p className="text-[11.5px] text-slate-500 dark:text-zinc-400 mt-1">
                      {searchQuery
                        ? `Try another keyword in ${activeCategory.name}`
                        : 'Check back in a few minutes.'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2.5 pb-24">
                      {processedProducts.slice(0, visibleCount).map((product) => (
                        <ProductCard key={product.id} product={product} isCompact={subcategories.length > 1} />
                      ))}
                    </div>
                    <div
                      ref={mobileSentinelRef}
                      className="h-6 w-full flex items-center justify-center text-[10px] text-slate-400 font-semibold pointer-events-none select-none"
                    >
                      {visibleCount < processedProducts.length ? 'Loading more...' : ''}
                    </div>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  )
}
