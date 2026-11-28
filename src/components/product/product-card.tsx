'use client';
import { apiUrl } from '@/lib/api-url';

import { useState, useCallback, useMemo, useRef, useEffect, memo, type ReactNode } from 'react'
import Link from 'next/link'
import { Plus, Minus, Check, Zap, Heart, Store } from 'lucide-react'
import { useProductQuantity, useCartActions } from '@/hooks/use-cart'
import { Button } from '@/components/ui/button'
import { Product } from '@/types'
import { useUIStore } from '@/stores/ui-store'
import { ProductImage } from '@/components/product/product-image'
import { BlinkitBatteryMeter } from '@/components/product/blinkit-battery-meter'
import { motion, AnimatePresence } from 'framer-motion'
import { usePushNotification } from '@/hooks/use-push-notification'
import { toast } from 'sonner'
import { triggerHaptic } from '@/lib/haptic'

interface ProductCardProps {
  product: Product
  isCompact?: boolean
  renderArtwork?: (artwork: ReactNode) => ReactNode
}

import { useRouter } from 'next/navigation'
import { isCafeProduct, cn, getProductLimit, getProductType, isProductStoreClosed } from '@/lib/utils'
import { useLiveStock } from '@/components/providers/live-stock-provider'
import { checkDishTimeAvailability } from '@/lib/dish-timing'
import { getOutletName } from '@/lib/constants'

function ProductCardComponent({ product, isCompact = false, renderArtwork }: ProductCardProps) {
  const router = useRouter()
  const groceryMartOpen = useUIStore((s) => s.groceryMartOpen)
  const cafeOpen = useUIStore((s) => s.cafeOpen)
  const restaurantOpen = useUIStore((s) => s.restaurantOpen)
  const categoryStatus = useUIStore((s) => s.categoryStatus) || {}
  const setActiveVariantProduct = useUIStore((s) => s.setActiveVariantProduct)

  const [wishlistLoading, setWishlistLoading] = useState(false)
  const [isWishlisted, setIsWishlisted] = useState(false)

  const timingStatus = useMemo(() => {
    return checkDishTimeAvailability(
      (product as any).availableStartTime,
      (product as any).availableEndTime
    )
  }, [(product as any).availableStartTime, (product as any).availableEndTime])
  
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])
  
  const normalizedVariants = useMemo(() => {
    if (!product.variants) return []
    let list: any[] = []
    if (Array.isArray(product.variants)) {
      list = product.variants
    } else if (typeof product.variants === 'string') {
      try {
        const parsed = JSON.parse(product.variants)
        if (Array.isArray(parsed)) list = parsed
      } catch {}
    }
    return list.filter((v) => v && typeof v === 'object')
  }, [product.variants])

  const normalizedAddons = useMemo(() => {
    const raw = (product as any).addons
    if (!raw) return []
    let list: any[] = []
    if (Array.isArray(raw)) {
      list = raw
    } else if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) list = parsed
      } catch {}
    }
    return list.filter((a) => a && typeof a === 'object' && Array.isArray(a.items) && a.items.length > 0)
  }, [(product as any).addons])

  const hasVariants = normalizedVariants.length > 0
  const hasAddons = normalizedAddons.length > 0
  const hasOptions = hasVariants || hasAddons
  const variantsList = normalizedVariants
  
  // Calculate starting price for variant display
  const startingPrice = useMemo(() => {
    if (!hasVariants) return product.price
    return Math.min(...variantsList.map((v) => Number(v.price) || 0))
  }, [hasVariants, variantsList, product.price])

  const startingMrp = useMemo(() => {
    if (!hasVariants) return product.mrp
    const startVar = variantsList.find(v => (Number(v.price) || 0) === startingPrice)
    return startVar ? (Number(startVar.mrp) || Number(startVar.price) || product.mrp) : product.mrp
  }, [hasVariants, variantsList, startingPrice, product.mrp])

  const liveState = useLiveStock(product.id)

  const resolvedPrice = useMemo(() => {
    if (liveState !== null) return liveState.price
    return startingPrice
  }, [liveState, startingPrice])

  const resolvedMrp = useMemo(() => {
    if (liveState !== null) return liveState.mrp
    return startingMrp
  }, [liveState, startingMrp])

  // Fine-grained cart operations — only re-renders when this item's quantity changes
  const { addItem, updateQuantity } = useCartActions()
  const totalQuantity = useProductQuantity(product.id, hasOptions)
  const quantity = totalQuantity
  const resolvedQuantity = mounted ? quantity : 0
  const [showAdded, setShowAdded] = useState(false)
  const imageRef = useRef<HTMLDivElement>(null)

  const { subscribe } = usePushNotification()
  const [isNotifySubscribed, setIsNotifySubscribed] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsNotifySubscribed(localStorage.getItem(`notify-stock-${product.id}`) === 'true')
    }
  }, [product.id])

  const handleNotifyMe = useCallback((e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    
    if (isNotifySubscribed) {
      toast.success(`You are already subscribed to stock alerts for ${product.name}.`)
      return
    }

    subscribe(() => {
      localStorage.setItem(`notify-stock-${product.id}`, 'true')
      setIsNotifySubscribed(true)
      toast.success(`🔔 Alert saved! We'll notify you when ${product.name} is back in stock.`, {
        id: `notify-stock-alert-${product.id}`,
      })
    })
  }, [isNotifySubscribed, product.id, product.name, subscribe])

  const toggleWishlist = useCallback(async () => {
    if (wishlistLoading) return

    setWishlistLoading(true)
    try {
      const res = await fetch(`${apiUrl()}/api/wishlist`, {
        method: isWishlisted ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: product.id }),
      })

      if (!res.ok) {
        if (res.status === 401) {
          toast.error('Please log in to save items to your wishlist', {
            action: {
              label: 'Login',
              onClick: () => router.push('/login?callbackUrl=/account/wishlist'),
            },
          })
          return
        }
        throw new Error('Failed to update wishlist')
      }

      setIsWishlisted(!isWishlisted)
      toast.success(isWishlisted ? 'Removed from wishlist' : 'Added to wishlist')
    } catch {
      toast.error('Failed to update wishlist')
    } finally {
      setWishlistLoading(false)
    }
  }, [isWishlisted, product.id, wishlistLoading])

  const productType = getProductType(product)
  const isCafe = productType === 'CAFE'
  const isRestaurant = productType === 'RESTAURANT' || Boolean(product.restaurantId) || Boolean((product as any).restaurantId)
  const isNonVeg = useMemo(() => {
    const pTags = (product.tags || []).map((t: string) => String(t).toLowerCase())
    if (pTags.some((t: string) => t === 'non-veg' || t === 'nonveg' || t.includes('non-veg') || t.includes('nonveg') || t === 'egg' || t.includes('chicken') || t.includes('mutton') || t.includes('fish'))) {
      return true
    }
    const pName = (product.name || '').toLowerCase()
    const nonVegKeywords = ['chicken', 'mutton', 'egg', 'fish', 'meat', 'non-veg', 'nonveg', 'seekh kebab', 'shami kebab', 'prawn', 'keema']
    if (nonVegKeywords.some(kw => pName.includes(kw))) {
      return true
    }
    return false
  }, [product.tags, product.name])
  const categorySlug = product.category?.slug || (product as any).categorySlug || ''
  const isCategoryOpen = categoryStatus[categorySlug] !== false
  const isStoreClosed = isProductStoreClosed(
    product,
    { groceryMartOpen, cafeOpen, restaurantOpen },
    categoryStatus
  )

  // Map of category slug to emoji representation
  const emojiMap: Record<string, string> = {
    'fruits-vegetables': '🥬',
    'dairy-breakfast': '🥛',
    'snacks-munchies': '🍿',
    'beverages': '🥤',
    'personal-care': '🧴',
    'household': '🏠',
    'bakery-biscuits': '🍞',
    'atta-rice-dal': '🌾',
  }

  const categoryEmoji = emojiMap[categorySlug] || '🛒'

  // Total stock across all variants
  const totalStock = useMemo(() => {
    if (!hasVariants) return (typeof product.stock === 'number' ? product.stock : 0)
    return variantsList.reduce((sum, v) => sum + (Number(v.stock) || 0), 0)
  }, [hasVariants, variantsList, product.stock])

  const resolvedIsAvailable = useMemo(() => {
    if (liveState !== null && typeof liveState.isAvailable === 'boolean') {
      return liveState.isAvailable
    }
    return product.isAvailable !== false
  }, [liveState, product.isAvailable])

  const resolvedStock = useMemo(() => {
    if (liveState !== null && typeof liveState.stock === 'number') {
      return liveState.stock
    }
    if (!resolvedIsAvailable) {
      return 0
    }
    if (isRestaurant || isCafe || Boolean(product.restaurantId) || Boolean((product as any).restaurantId)) {
      return (typeof product.stock === 'number' && product.stock > 0) ? product.stock : 999
    }
    if (hasVariants) {
      return totalStock
    }
    if (typeof product.stock === 'number') {
      return product.stock
    }
    return 0
  }, [liveState, resolvedIsAvailable, isRestaurant, isCafe, product.restaurantId, hasVariants, totalStock, product.stock])

  // Calculate discount dynamically if price/mrp changed
  const resolvedDiscount = useMemo(() => {
    if (resolvedMrp <= resolvedPrice) return 0
    return Math.max(0, Math.round(((resolvedMrp - resolvedPrice) / resolvedMrp) * 100))
  }, [resolvedMrp, resolvedPrice])

  const restaurantOffer = (product as any).restaurant?.discountOffer || (product as any).restaurant?.discountBadge
  const bogoOfferText = useMemo(() => {
    // 1. Direct server/rule-attached badge takes highest precedence
    if ((product as any).bogoBadge) return (product as any).bogoBadge

    // 2. Direct product tag match
    const pTags = (product.tags || []).map((t: string) => String(t).toLowerCase())
    if (pTags.includes('bogo') || pTags.some((t: string) => t.includes('bogo'))) {
      return 'BOGO'
    }

    // 3. Fallback: Only if restaurantOffer explicitly specifies this item's section/category
    if (!restaurantOffer) return null
    const up = String(restaurantOffer).toUpperCase()
    if (up.includes('BOGO') || up.includes('BUY 1') || up.includes('BUY LARGE') || up.includes('CHEAPEST')) {
      const pName = (product.name || '').toLowerCase()
      const pSec = String((product as any).menuSection || '').toLowerCase()
      const pSlug = (product.slug || '').toLowerCase()

      // If offer explicitly specifies pizza or large pizza
      if (up.includes('PIZZA') || up.includes('BUY LARGE')) {
        const isPizza = pTags.includes('pizza') || pSec.includes('pizza') || pName.includes('pizza') || pSlug.includes('pizza')
        const hasLarge = variantsList.some(v => (v.name || '').toLowerCase().includes('large'))
        if (isPizza || hasLarge) {
          return up.includes('BUY LARGE') ? 'BUY 1 GET 1' : (up.includes('CHEAPEST') ? 'BUY 2 GET 1' : 'BOGO DEAL')
        }
      }

      // If offer explicitly specifies other specific sections
      if (up.includes('BURGER') && (pTags.includes('burger') || pSec.includes('burger') || pName.includes('burger'))) {
        return up.includes('CHEAPEST') ? 'BUY 2 GET 1' : 'BOGO DEAL'
      }
      if (up.includes('SANDWICH') && (pTags.includes('sandwich') || pSec.includes('sandwich') || pName.includes('sandwich'))) {
        return up.includes('CHEAPEST') ? 'BUY 2 GET 1' : 'BOGO DEAL'
      }
      if (up.includes('PASTA') && (pTags.includes('pasta') || pSec.includes('pasta') || pName.includes('pasta'))) {
        return up.includes('CHEAPEST') ? 'BUY 2 GET 1' : 'BOGO DEAL'
      }

      // Do NOT blindly show BOGO on all items for generic strings like "BUY 2 GET CHEAPEST FREE"
      return null
    }
    return null
  }, [product, restaurantOffer, variantsList])

  const handleAdd = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    triggerHaptic('light')
    
    if (hasOptions) {
      setActiveVariantProduct({ ...product, variants: variantsList })
    } else {
      addItem({
        id: product.id,
        name: product.name,
        slug: product.slug,
        imageUrl: product.imageUrl,
        mrp: resolvedMrp,
        price: resolvedPrice,
        discount: resolvedDiscount,
        unit: product.unit,
        stock: resolvedStock,
        isAvailable: resolvedIsAvailable,
        category: product.category,
        tags: product.tags,
        menuSection: (product as any).menuSection || null,
        restaurantId: (product as any).restaurantId || (product as any).restaurant?.id,
        restaurantName: (product as any).restaurantName || (product as any).restaurant?.name,
        restaurant: (product as any).restaurant,
      })
      setShowAdded(true)
      setTimeout(() => setShowAdded(false), 600)
    }
  }, [hasOptions, product, variantsList, resolvedMrp, resolvedPrice, resolvedDiscount, resolvedStock, resolvedIsAvailable, addItem, setActiveVariantProduct])

  const handleIncrement = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    triggerHaptic('light')
    if (hasOptions) {
      setActiveVariantProduct({ ...product, variants: variantsList })
    } else {
      updateQuantity(product.id, product.name, quantity + 1)
    }
  }

  const handleDecrement = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    triggerHaptic('medium')
    if (hasOptions) {
      setActiveVariantProduct({ ...product, variants: variantsList })
    } else {
      updateQuantity(product.id, product.name, quantity - 1)
    }
  }

  const savings = resolvedMrp - resolvedPrice

  const isLowStock = product.category?.slug !== 'cafe' && !product.tags?.includes('cafe') && resolvedStock > 0 && resolvedStock <= (product.minStock ?? 10)

  const artwork = (
    <ProductImage
      src={product.imageUrl}
      alt={product.name}
      categorySlug={categorySlug}
      isBestseller={product.tags?.includes('popular')}
      width={300}
      className="h-full w-full object-contain p-0.5 scale-[1.04] transition-transform duration-300 ease-out md:group-hover:scale-110 group-active:scale-[0.98]"
    />
  )

  const isFoodCard = isRestaurant || isCafe

  // Shared ADD / Stepper button renderer (Unified size across single-item, multi-option & stepper states)
  const renderActionButton = (floating = false) => {
    const showTwoTierOptions = floating && !isFoodCard && hasOptions && resolvedQuantity === 0 && resolvedStock > 0 && resolvedIsAvailable && !isStoreClosed && timingStatus.isAvailableNow

    return (
      <div
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className={cn(
          "relative shrink-0",
          floating
            ? "h-[32px] sm:h-[34px] w-[56px] sm:w-[68px]"
            : isCompact
            ? "h-7 w-[54px] sm:w-14"
            : "h-7 sm:h-8 w-[58px] sm:w-16"
        )}
      >
        <AnimatePresence mode="wait">
          {resolvedQuantity === 0 ? (
            <motion.button
              key="product-card-add-button"
              whileTap={resolvedStock <= 0 || !resolvedIsAvailable ? undefined : { scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 400, damping: 15 }}
              type="button"
              onClick={(e) => {
                if (resolvedStock <= 0 || !resolvedIsAvailable) {
                  e.preventDefault()
                  e.stopPropagation()
                  toast.error(`Sorry, ${product.name} is currently out of stock!`)
                } else {
                  handleAdd(e)
                }
              }}
              disabled={resolvedStock <= 0 || !resolvedIsAvailable || (isStoreClosed && resolvedStock > 0) || !timingStatus.isAvailableNow}
              className={cn(
                "w-full h-full min-h-[32px] sm:min-h-[34px] font-black rounded-[9px] transition-all duration-200 overflow-hidden outline-none",
                showTwoTierOptions
                  ? "flex flex-col items-stretch justify-between border-[1.5px] border-[#16A34A] dark:border-emerald-500 bg-white dark:bg-zinc-900 shadow-[0_3px_10px_rgba(22,163,74,0.18)] cursor-pointer p-0"
                  : cn(
                      "flex items-center justify-center gap-0.5 px-1 tracking-wide",
                      isCompact ? "text-[9.5px] sm:text-[10px]" : "text-[10px] sm:text-[11px]",
                      resolvedStock <= 0 || !resolvedIsAvailable
                        ? "border border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-800/80 text-slate-400 dark:text-zinc-500 cursor-not-allowed"
                        : !timingStatus.isAvailableNow
                        ? "border border-amber-500/50 bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 cursor-not-allowed"
                        : isStoreClosed && resolvedStock > 0
                        ? "border border-slate-200 dark:border-zinc-700 bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 cursor-not-allowed"
                        : isCafe
                        ? "border-[1.5px] border-orange-500 bg-white dark:bg-zinc-900 text-orange-600 dark:text-orange-400 hover:bg-orange-500 hover:text-white cursor-pointer shadow-[0_2px_6px_rgba(234,88,12,0.14)]"
                        : isRestaurant
                        ? "border-[1.5px] border-[#E20A22] bg-white dark:bg-zinc-900 text-[#E20A22] dark:text-rose-400 hover:bg-[#E20A22] hover:text-white cursor-pointer shadow-[0_2px_6px_rgba(226,10,34,0.14)]"
                        : "border-[1.5px] border-[#16A34A] dark:border-emerald-500 bg-white dark:bg-zinc-900 text-[#15803D] dark:text-emerald-400 hover:bg-[#16A34A] hover:text-white cursor-pointer shadow-[0_2px_8px_rgba(22,163,74,0.16)]"
                    )
              )}
            >
              {showTwoTierOptions ? (
                <>
                  <span className="flex-1 flex items-center justify-center text-[10.5px] font-black text-[#15803D] dark:text-emerald-400 tracking-wide leading-none pt-0.5">
                    ADD
                  </span>
                  <span className="w-full py-[2px] bg-[#ECFDF5] dark:bg-emerald-950/60 border-t border-emerald-200/70 dark:border-emerald-800/60 text-[7.5px] sm:text-[8.5px] font-extrabold text-[#15803D] dark:text-emerald-300 leading-none text-center whitespace-nowrap px-0.5 sm:px-1">
                    {hasVariants ? `${variantsList.length} options` : 'customise'}
                  </span>
                </>
              ) : resolvedStock <= 0 || !resolvedIsAvailable ? (
                'Sold Out'
              ) : !timingStatus.isAvailableNow ? (
                `Next @ ${timingStatus.nextAvailableTimeStr || 'Slot'}`
              ) : isStoreClosed ? (
                'Closed'
              ) : (
                <>
                  ADD
                  {hasOptions && <Plus className="h-2.5 w-2.5 stroke-[3]" />}
                </>
              )}
            </motion.button>
          ) : (
            <motion.div
              key="product-card-stepper"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.14 }}
              className={cn(
                "flex h-full w-full items-center justify-between rounded-[9px] text-white font-black shadow-[0_3px_10px_rgba(22,163,74,0.28)] overflow-hidden",
                isCafe
                  ? "bg-gradient-to-r from-[#EA580C] to-[#F97316]"
                  : isRestaurant
                  ? "bg-gradient-to-r from-[#E20A22] to-[#F43F5E]"
                  : "bg-gradient-to-r from-[#15803D] to-[#16A34A]"
              )}
            >
              <motion.button
                type="button"
                whileTap={{ scale: 0.85 }}
                transition={{ type: 'spring', stiffness: 400, damping: 15 }}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  handleDecrement(e)
                }}
                className="flex-1 min-w-[20px] flex h-full items-center justify-center hover:bg-black/15 active:bg-black/20 transition-all cursor-pointer"
                aria-label="Decrease quantity"
              >
                <Minus className="h-3 w-3 stroke-[3]" />
              </motion.button>
              <span className="shrink-0 flex items-center justify-center font-black select-none text-[10.5px] sm:text-[11px] tabular-nums px-0.5">
                {quantity}
              </span>
              <motion.button
                type="button"
                whileTap={{ scale: 0.85 }}
                transition={{ type: 'spring', stiffness: 400, damping: 15 }}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  handleIncrement(e)
                }}
                disabled={(resolvedStock > 0 && quantity >= resolvedStock) || isStoreClosed}
                className="flex-1 min-w-[20px] flex h-full items-center justify-center hover:bg-black/15 active:bg-black/20 transition-all disabled:opacity-50 cursor-pointer"
                aria-label="Increase quantity"
              >
                <Plus className="h-3 w-3 stroke-[3]" />
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )
  }

  // ─── GROCERY CARD (BLINKIT / FLUTTER SIGNATURE UNBOXED DESIGN) ───
  if (!isFoodCard) {
    return (
      <div
        className={cn(
          "group relative flex flex-col cursor-pointer select-none transition-transform duration-200 active:scale-[0.98]",
          isCompact ? "w-full" : "w-full"
        )}
      >
        {/* Cart Add Success Flash */}
        <AnimatePresence>
          {showAdded && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="absolute inset-0 z-30 flex items-center justify-center bg-emerald-500/10 rounded-[14px] pointer-events-none"
            >
              <motion.div
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.6, opacity: 0 }}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#16A34A] text-white shadow-lg"
              >
                <Check className="h-4 w-4" strokeWidth={3} />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 1. UPPER ENCLOSED SLATE BOX WITH INTEGRATED WEIGHT ROW & FLOATING ADD BUTTON */}
        <div className="relative pb-[10px] pr-[2px]">
          <div className="rounded-[13px] bg-[#F1F5F9] dark:bg-zinc-900 border border-[#E2E8F0] dark:border-zinc-800 overflow-hidden transition-colors group-hover:border-emerald-400/60 dark:group-hover:border-emerald-700/60">
            {/* Crisp White Inset Photo Box */}
            <Link href={`/product/${product.slug}`} prefetch={false} className="block p-[2px]">
              <div
                ref={imageRef}
                className={cn(
                  "relative w-full rounded-[11px] bg-white dark:bg-zinc-950 overflow-hidden flex items-center justify-center",
                  isCompact
                    ? "h-[126px] min-[375px]:h-[138px] sm:h-[152px]"
                    : "h-[146px] min-[375px]:h-[160px] sm:h-[176px] md:h-[190px]"
                )}
              >
                {renderArtwork ? renderArtwork(artwork) : artwork}

                {/* Top-Left Clean Badge: Blinkit Green Discount >= 10% OR Blue BESTSELLER */}
                {resolvedDiscount >= 10 ? (
                  <div className="absolute left-1.5 top-1.5 z-10 rounded-[5px] bg-[#0C831F] px-1.5 py-[2.5px] text-[8.5px] sm:text-[9px] font-black text-white shadow-[0_1.5px_4px_rgba(12,131,31,0.28)] tracking-wide leading-none pointer-events-none">
                    {resolvedDiscount}% OFF
                  </div>
                ) : (product.tags?.includes('popular') || product.isBestSeller) ? (
                  <div className="absolute left-1.5 top-1.5 z-10 rounded-[5px] bg-[#2563EB] px-1.5 py-[2.5px] text-[8px] sm:text-[8.5px] font-black text-white shadow-[0_1.5px_4px_rgba(37,99,235,0.28)] tracking-wide leading-none pointer-events-none">
                    BESTSELLER
                  </div>
                ) : null}

                {/* Top-Right Wishlist Button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    toggleWishlist()
                  }}
                  disabled={wishlistLoading}
                  aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
                  className={cn(
                    "absolute top-1.5 right-1.5 z-20 flex items-center justify-center rounded-full w-6.5 h-6.5 transition-all duration-200 cursor-pointer active:scale-90",
                    isWishlisted
                      ? "opacity-100 bg-rose-500 text-white shadow-sm scale-105"
                      : "opacity-85 sm:opacity-0 sm:group-hover:opacity-100 bg-white/90 dark:bg-zinc-800/90 text-slate-400 hover:text-rose-500 border border-slate-200/70 dark:border-zinc-700",
                    wishlistLoading && "opacity-70 cursor-wait"
                  )}
                >
                  <Heart
                    className={cn("h-3 w-3 transition-all", isWishlisted && "fill-current")}
                    strokeWidth={isWishlisted ? 0 : 2.4}
                  />
                </button>

                {/* Bottom-Left Blinkit 3-Bar Stock Battery Meter (stock 1-3) */}
                {resolvedStock > 0 && resolvedStock <= 3 && (
                  <div className="absolute bottom-1.5 left-1.5 z-10">
                    <BlinkitBatteryMeter stock={resolvedStock} />
                  </div>
                )}

                {/* Out of Stock Overlay */}
                {(resolvedStock <= 0 || !resolvedIsAvailable) && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 backdrop-blur-[1px] rounded-[11px] pointer-events-none">
                    <span className="rounded-full bg-zinc-950/90 px-2.5 py-0.5 text-[9px] font-black text-rose-400 border border-rose-500/40 tracking-wider uppercase">
                      Out of Stock
                    </span>
                  </div>
                )}
              </div>
            </Link>

            {/* Thin Seam Divider Line */}
            <div className="h-[1px] bg-[#E2E8F0] dark:bg-zinc-800" />

            {/* Integrated Weight / Variant Pill Row inside Grey Box (Shows pack weight like "500 ml ⌄") */}
            <div className="h-[28px] pl-1.5 sm:pl-2 pr-[58px] sm:pr-[74px] flex items-center">
              {hasOptions ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    if (resolvedStock <= 0 || !resolvedIsAvailable) {
                      toast.error(`Sorry, ${product.name} is currently out of stock!`)
                      return
                    }
                    setActiveVariantProduct({ ...product, variants: variantsList })
                  }}
                  className={cn(
                    "inline-flex items-center gap-0.5 text-[9.5px] sm:text-[10.5px] font-bold truncate max-w-full leading-[1.35] cursor-pointer",
                    resolvedStock <= 0 || !resolvedIsAvailable
                      ? "text-slate-400 cursor-not-allowed"
                      : "text-slate-700 dark:text-zinc-200 hover:text-[#16A34A]"
                  )}
                >
                  <span className="truncate">{(hasVariants && variantsList[0]?.name) || product.unit || 'Select'}</span>
                  <span className="text-[9px] opacity-70 shrink-0">⌄</span>
                </button>
              ) : (
                <span className="text-[9.5px] sm:text-[10.5px] font-bold text-slate-600 dark:text-zinc-400 truncate block leading-[1.35]">
                  {product.unit}
                </span>
              )}
            </div>
          </div>

          {/* Floating Overlapping ADD / Stepper Button Anchored Bottom-Right (generous touch halo prevents accidental card click) */}
          <div
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="absolute bottom-[4px] right-0 z-30 p-1.5 -m-1.5"
          >
            {renderActionButton(true)}
          </div>
        </div>

        {/* 2. UNBOXED BOTTOM AREA (Price Row + 2-Line Title on Clean Canvas) */}
        <Link href={`/product/${product.slug}`} prefetch={false} className="flex flex-col px-0.5 pt-0.5 min-w-0">
          <div className="flex items-baseline gap-1.5 flex-wrap leading-none mb-1">
            <span className={cn(
              "font-black text-[#0F172A] dark:text-white tracking-tight tabular-nums",
              isCompact ? "text-[13px] sm:text-[14px]" : "text-[14px] sm:text-[15.5px]"
            )}>
              ₹{resolvedPrice}
            </span>
            {resolvedMrp > resolvedPrice && (
              <span className="text-[10px] sm:text-[11px] text-slate-400 dark:text-zinc-500 line-through font-medium tabular-nums">
                ₹{resolvedMrp}
              </span>
            )}
          </div>

          <h3 className={cn(
            "font-bold text-[#0F172A] dark:text-zinc-100 line-clamp-3 leading-[1.24] group-hover:text-[#16A34A] dark:group-hover:text-emerald-400 transition-colors",
            isCompact
              ? "text-[11px] sm:text-[11.5px] min-h-[27px]"
              : "text-[11.5px] sm:text-[12.5px] min-h-[30px]"
          )}>
            {product.name}
          </h3>
        </Link>
      </div>
    )
  }

  // ─── FOOD / RESTAURANT / CAFE CARD (WARM CULINARY WHITE CARD) ───
  return (
    <div
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-[14px] transition-all duration-300 ease-out cursor-pointer skipper-tap",
        "bg-white dark:bg-[#141210] border border-[#FFEDD5] dark:border-orange-900/40 hover:border-orange-400/70 shadow-[0_2px_10px_rgba(15,23,42,0.04)] hover:shadow-[0_10px_24px_-4px_rgba(234,88,12,0.16)] hover:-translate-y-0.5",
        isCompact 
          ? "h-[215px] min-[375px]:h-[235px] sm:h-[255px]" 
          : "h-[250px] min-[375px]:h-[272px] sm:h-[294px]"
      )}
    >
      <div className="flex flex-col h-full w-full p-2 sm:p-2.5 relative overflow-hidden">
      {/* Cart Add Success Animation Overlay */}
      <AnimatePresence>
        {showAdded && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-0 z-30 flex items-center justify-center bg-orange-500/10 rounded-[14px] pointer-events-none backdrop-blur-[1px]"
          >
            <motion.div
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ duration: 0.12, ease: 'easeOut' }}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-600 text-white shadow-lg"
            >
              <Check className="h-4 w-4" strokeWidth={3} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Link href={`/product/${product.slug}`} prefetch={false} className="relative block shrink-0">
        {resolvedDiscount > 0 && (
          <div className={cn(
            "absolute left-1.5 top-1.5 z-10 rounded-md bg-gradient-to-r from-[#e8153a] to-[#ff3b30] px-1.5 py-0.5 font-black text-white shadow-[0_2px_6px_rgba(232,21,58,0.3)] tracking-wider whitespace-nowrap pointer-events-none select-none",
            isCompact ? "text-[7.5px]" : "text-[8px] min-[375px]:text-[8.5px]"
          )}>
            {resolvedDiscount}% OFF
          </div>
        )}

        {bogoOfferText && (
          <div className={cn(
            "absolute left-1.5 z-10 rounded-md bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 px-1.5 py-0.5 font-black text-white shadow-[0_2px_6px_rgba(245,158,11,0.4)] tracking-wider whitespace-nowrap pointer-events-none select-none flex items-center gap-0.5",
            resolvedDiscount > 0 ? "top-7" : "top-1.5",
            isCompact ? "text-[7.5px]" : "text-[8px] min-[375px]:text-[8.5px]"
          )}>
            <span>🔥</span>
            <span>{bogoOfferText}</span>
          </div>
        )}

        <div
          ref={imageRef}
          className={cn(
            "relative w-full overflow-hidden rounded-[12px] bg-gradient-to-b from-orange-50/40 via-zinc-50 to-white dark:from-zinc-900/80 dark:to-zinc-900/40 flex items-center justify-center shrink-0 border border-orange-100/70 dark:border-zinc-800/40",
            isCompact
              ? "h-[92px] min-[375px]:h-[108px] sm:h-[122px]"
              : "h-[120px] min-[375px]:h-[135px] sm:h-[150px] md:h-[168px]"
          )}
        >
          {renderArtwork ? renderArtwork(artwork) : artwork}

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              toggleWishlist()
            }}
            disabled={wishlistLoading}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
            className={cn(
              "absolute top-1.5 right-1.5 z-20 flex items-center justify-center rounded-full w-6.5 h-6.5 transition-all duration-200 cursor-pointer active:scale-90",
              isWishlisted
                ? "opacity-100 bg-rose-500 text-white shadow-md scale-105"
                : "opacity-80 sm:opacity-0 sm:group-hover:opacity-100 bg-white/90 dark:bg-zinc-800/90 text-zinc-500 dark:text-zinc-400 shadow-xs hover:text-rose-500 border border-zinc-200/50 dark:border-zinc-700/50",
              wishlistLoading && "opacity-70 cursor-wait"
            )}
          >
            <Heart className={cn("h-3.5 w-3.5 transition-all", isWishlisted && "fill-current")} strokeWidth={isWishlisted ? 0 : 2.5} />
          </button>

          {!timingStatus.isAvailableNow && timingStatus.formattedTimeSlot && (
            <div className="absolute top-1.5 left-1.5 z-20 flex items-center gap-1 rounded-full bg-amber-500/95 backdrop-blur-md px-2 py-0.5 text-[8px] font-black text-white shadow-xs pointer-events-none select-none">
              ⏰ {timingStatus.formattedTimeSlot}
            </div>
          )}

          {(resolvedStock <= 0 || !resolvedIsAvailable) && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 backdrop-blur-[1px] rounded-[12px] pointer-events-none select-none">
              <span className="rounded-full bg-zinc-950/90 px-2 py-0.5 text-[8.5px] font-black text-rose-400 border border-rose-500/40 shadow-lg tracking-wider uppercase">
                Out of Stock
              </span>
            </div>
          )}
        </div>
      </Link>

        <div className="relative z-10 pointer-events-auto flex items-center justify-between gap-1 mt-2 mb-1 shrink-0 w-full min-w-0">
          <div className="min-w-0 flex-1 overflow-hidden">
            {hasOptions ? (
              <span 
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  if (resolvedStock <= 0 || !resolvedIsAvailable) {
                    toast.error(`Sorry, ${product.name} is currently out of stock!`)
                    return
                  }
                  setActiveVariantProduct({ ...product, variants: variantsList })
                }}
                className="inline-flex items-center gap-0.5 text-[8.5px] font-extrabold px-1.5 py-0.5 rounded-md border border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-400 cursor-pointer truncate max-w-full"
              >
                {hasVariants ? `${variantsList.length} Options ▾` : 'Customise ▾'}
              </span>
            ) : (
              <span className="text-[9.5px] sm:text-[10.5px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-tight leading-none truncate block">
                {product.unit}
              </span>
            )}
          </div>
          {renderActionButton(false)}
        </div>

        <Link href={`/product/${product.slug}`} prefetch={false} className="flex flex-col flex-1 min-h-0 min-w-0 justify-between">
          <div className="flex items-baseline gap-1.5 flex-wrap leading-none mb-1">
            <span className={cn(
              "font-black text-zinc-950 dark:text-white block tracking-tight tabular-nums",
              isCompact ? "text-[12.5px] sm:text-[14px]" : "text-[13.5px] sm:text-[15.5px]"
            )}>
              ₹{resolvedPrice}
            </span>
            {resolvedMrp > resolvedPrice && (
              <span className="text-[10px] text-zinc-400 dark:text-zinc-500 line-through font-medium tabular-nums">
                ₹{resolvedMrp}
              </span>
            )}
          </div>

          <div className="flex items-start gap-1 mb-0.5 min-w-0">
            {isRestaurant && (
              isNonVeg ? (
                <div className="mt-0.5 shrink-0 flex items-center justify-center h-3 w-3 rounded-2xs border border-rose-600 bg-white dark:bg-zinc-900" title="Non-Veg Dish">
                  <div className="h-1.5 w-1.5 rounded-full bg-rose-600" />
                </div>
              ) : (
                <div className="mt-0.5 shrink-0 flex items-center justify-center h-3 w-3 rounded-2xs border border-emerald-600 bg-white dark:bg-zinc-900" title="Pure Veg Dish">
                  <div className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                </div>
              )
            )}
            <h3 className={cn(
              "font-bold text-zinc-900 dark:text-zinc-100 line-clamp-3 leading-[1.28] flex-1 min-w-0 group-hover:text-orange-600 dark:group-hover:text-orange-400",
              isCompact ? "text-[10.5px] min-h-[26px]" : "text-[11.5px] sm:text-[12.5px] min-h-[30px]"
            )}>
              {product.name}
            </h3>
          </div>

          {(isRestaurant || Boolean(product.restaurantId) || Boolean((product as any).restaurantId)) && (
            <div className={cn(
              "inline-flex items-center gap-1 text-[8px] sm:text-[8.5px] font-extrabold px-1.5 py-0.5 rounded-md mt-auto min-w-0 leading-tight border w-fit max-w-full",
              getOutletName(product).includes('Wedson')
                ? "text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/30"
                : getOutletName(product).includes('Bal Udyan')
                ? "text-purple-700 dark:text-purple-300 bg-purple-500/10 border-purple-500/30"
                : getOutletName(product).includes('Pizza')
                ? "text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/30"
                : "text-amber-800 dark:text-amber-300 bg-amber-500/15 border-amber-500/30"
            )}>
              <Store className="h-2.5 w-2.5 shrink-0 opacity-80" />
              <span className="truncate tracking-tight">{getOutletName(product)}</span>
            </div>
          )}
        </Link>
      </div>
    </div>
  )
}

export const ProductCard = memo(ProductCardComponent)

