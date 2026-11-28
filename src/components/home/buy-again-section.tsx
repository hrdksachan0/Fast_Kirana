'use client';

import { useState, useEffect, useRef, useMemo } from 'react'
import { ChevronLeft, ChevronRight, History } from 'lucide-react'
import { catalogApiUrl } from '@/lib/api-url'
import { useUIStore } from '@/stores/ui-store'
import { ProductCard } from '@/components/product/product-card'

interface BuyAgainItem {
  id: string
  name: string
  slug: string
  imageUrl: string | null
  price: number
  mrp: number
  unit: string
  lastOrderedDays: number
  categorySlug: string
  stock?: number
  isAvailable?: boolean
  restaurantId?: string | null
  restaurantName?: string | null
  restaurant?: any
  category?: any
  tags?: string[]
  variants?: any[]
}

export function BuyAgainSection() {
  const scrollRef = useRef<HTMLDivElement>(null)
  const activeStoreId = useUIStore((s) => s.activeStoreId)
  const [items, setItems] = useState<BuyAgainItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function fetchItems() {
      const storeParam = activeStoreId ? `?storeId=${encodeURIComponent(activeStoreId)}` : ''
      const primaryUrl = `${catalogApiUrl()}/api/products/buy-again${storeParam}`
      const localUrl = `/api/products/buy-again${storeParam}`

      try {
        let res = await fetch(primaryUrl).catch(() => null)
        if (!res && primaryUrl !== localUrl) {
          res = await fetch(localUrl).catch(() => null)
        }
        if (!cancelled && res && res.ok) {
          const data = await res.json()
          if (Array.isArray(data)) {
            setItems(data)
          }
        }
      } catch {
        // Silent fallback on transient network hiccup
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchItems()
    return () => {
      cancelled = true
    }
  }, [activeStoreId])

  // Exclude all out-of-stock / unavailable items & map to exact ProductCard shape
  const inStockProducts = useMemo(() => {
    if (!Array.isArray(items)) return []
    return items
      .filter((item) => {
        if (!item || item.isAvailable === false) return false
        const isRestaurant = Boolean(
          item.restaurantId || item.restaurant || item.categorySlug === 'cafe'
        )
        if (!isRestaurant && typeof item.stock === 'number' && item.stock <= 0) {
          return false
        }
        return true
      })
      .map((item) => {
        const isRestaurant = Boolean(
          item.restaurantId || item.restaurant || item.categorySlug === 'cafe'
        )
        const resolvedStock =
          typeof item.stock === 'number' ? item.stock : isRestaurant ? 999 : 50
        const mrp = Number(item.mrp || item.price || 0)
        const price = Number(item.price || 0)
        const discount = mrp > price && mrp > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0

        return {
          id: item.id,
          name: item.name,
          slug: item.slug || item.id,
          description: null,
          imageUrl: item.imageUrl,
          mrp,
          price,
          discount,
          unit: item.unit || '1 unit',
          stock: resolvedStock,
          isAvailable: true,
          tags: Array.isArray(item.tags) ? item.tags : [],
          category: item.category || (item.categorySlug ? { slug: item.categorySlug } : undefined),
          restaurantId: item.restaurantId || item.restaurant?.id,
          restaurantName: item.restaurantName || item.restaurant?.name,
          restaurant: item.restaurant,
          variants: item.variants,
        }
      })
  }, [items])

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const { scrollLeft, clientWidth } = scrollRef.current
      const scrollTo =
        direction === 'left'
          ? scrollLeft - clientWidth * 0.65
          : scrollLeft + clientWidth * 0.65
      scrollRef.current.scrollTo({ left: scrollTo, behavior: 'smooth' })
    }
  }

  if (loading || inStockProducts.length === 0) return null

  return (
    <section className="py-1.5">
      <div className="rounded-[24px] overflow-hidden bg-white dark:bg-zinc-900 border border-slate-200/70 dark:border-zinc-800 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
        {/* Soft-Tinted Header Band (Matches HomeCategoryFolderShelf) */}
        <div className="bg-[#F1F5F9]/90 dark:bg-zinc-800/75 px-3.5 sm:px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex-shrink-0 flex items-center justify-center w-8 h-8 rounded-[11px] bg-[#FFF1F2] dark:bg-rose-950/50 border border-[#FDA4AF]/70 dark:border-rose-800 text-[#E20A22] dark:text-rose-400">
              <History className="h-4 w-4 stroke-[2.4]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[16.5px] sm:text-[19px] font-black text-[#0F172A] dark:text-white tracking-[-0.025em] leading-tight">
                Buy It Again
              </h2>
              <p className="text-[11px] sm:text-[12px] font-medium text-slate-500 dark:text-zinc-400 truncate mt-0.5 leading-snug">
                Your favorites, one tap away
              </p>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scroll('left')}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 transition-colors shadow-xs cursor-pointer"
              aria-label="Scroll left"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => scroll('right')}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 transition-colors shadow-xs cursor-pointer"
              aria-label="Scroll right"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Pure White Grocery ProductCard Shelf */}
        <div className="bg-white dark:bg-zinc-900 px-3 pt-3 pb-3.5">
          <div
            ref={scrollRef}
            className="flex gap-2.5 sm:gap-3 overflow-x-auto pb-1 scrollbar-none scroll-smooth snap-x snap-mandatory"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {inStockProducts.map((product) => (
              <div
                key={product.id}
                className="w-[calc((100%-16px)/2.5)] sm:w-[158px] flex-shrink-0 snap-start"
              >
                <ProductCard product={product} isCompact />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
