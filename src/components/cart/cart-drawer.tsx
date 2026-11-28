'use client';
import { apiUrl, catalogApiUrl } from '@/lib/api-url';

import { ArrowLeft, ShoppingBag, Minus, Plus, ArrowRight, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { useRouter, usePathname } from 'next/navigation'
import { useCart } from '@/hooks/use-cart'
import { useUIStore } from '@/stores/ui-store'
import { formatPrice, formatTime12h } from '@/lib/utils'
import { GROCERY_FREE_DELIVERY_THRESHOLD, CAFE_FREE_DELIVERY_THRESHOLD, COMBINED_FREE_DELIVERY_THRESHOLD, FREE_DELIVERY_THRESHOLD, DELIVERY_FEE, getOutletName } from '@/lib/constants'
import Link from 'next/link'
import { useState, useEffect, useRef, useMemo } from 'react'
import { ProductImage } from '@/components/product/product-image'
import { isCafeProduct, cn, getProductLimit, isProductStoreClosed } from '@/lib/utils'
import { getDeliveryRules } from '@/lib/distance'
import { motion, AnimatePresence } from 'framer-motion'

import { useCartStore } from '@/stores/cart-store'
import { toast } from 'sonner'
import { triggerHaptic } from '@/lib/haptic'
import { BogoCartGiftCard } from '@/components/cart/bogo-cart-gift-card'
import { isProductEligibleForCoupon } from '@/lib/coupon-rules'
import { CartBillBreakdown } from '@/components/cart/cart-bill-summary'
import { CartCouponSection } from '@/components/cart/cart-coupon-section'
import { CartDrawerItem } from '@/components/cart/cart-drawer-item'
import { useSwipeBack } from '@/components/shared/swipe-back-wrapper'

export function CartDrawer() {
  const isOpen = useUIStore((s) => s.isCartOpen)
  const setCartOpen = useUIStore((s) => s.setCartOpen)
  const setActiveVariantProduct = useUIStore((s) => s.setActiveVariantProduct)

  const groceryMartOpen = useUIStore((s) => s.groceryMartOpen)
  const cafeOpen = useUIStore((s) => s.cafeOpen)
  const restaurantOpen = useUIStore((s) => s.restaurantOpen)
  const categoryStatus = useUIStore((s) => s.categoryStatus) || {}
  const isLocationServiceable = useUIStore((s) => s.isLocationServiceable)
  const activeStoreId = useUIStore((s) => s.activeStoreId)
  const setLocationPickerOpen = useUIStore((s) => s.setLocationPickerOpen)
  
  const {
    items,
    addItem,
    updateQuantity,
    removeItem,
    getSubtotal,
    getSavings,
    updateItemNotes
  } = useCart()

  const router = useRouter()
  const pathname = usePathname()
  const [recommendations, setRecommendations] = useState<any[]>([])
  const [showBillDetails, setShowBillDetails] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [isProceeding, setIsProceeding] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setIsProceeding(false)
      router.prefetch('/checkout')
      router.prefetch('/login')
    }
  }, [isOpen, router])

  useEffect(() => {
    if (isOpen && (pathname?.startsWith('/checkout') || pathname?.startsWith('/login'))) {
      setIsProceeding(false)
      setCartOpen(false)
    }
  }, [pathname, isOpen, setCartOpen])

  const appliedCouponCode = useCartStore((s) => s.appliedCouponCode)
  const setAppliedCouponCode = useCartStore((s) => s.setAppliedCouponCode)
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<any>(null)
  const [isCouponLoading, setIsCouponLoading] = useState(false)

  const recScrollRef = useRef<HTMLDivElement>(null)
  const couponInputRef = useRef<HTMLInputElement>(null)

  const scrollRecommendations = (direction: 'left' | 'right') => {
    if (recScrollRef.current) {
      const scrollOffset = direction === 'left' ? -180 : 180
      recScrollRef.current.scrollBy({ left: scrollOffset, behavior: 'smooth' })
    }
  }

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!couponInput.trim()) return

    setIsCouponLoading(true)
    try {
      const payloadItems = (items as any[]).map((i: any) => {
        const p = i.product || {}
        return {
          id: p.id || i.productId || i.id,
          productId: p.id || i.productId || i.id,
          name: p.name || i.name,
          price: Number(p.price) || Number(i.price) || 0,
          categoryId: p.category?.id || p.categoryId || i.categoryId,
          restaurantId: p.restaurantId || p.restaurant?.id || i.restaurantId || null,
          menuSection: p.menuSection || i.menuSection || null,
          tags: p.tags || i.tags || [],
          quantity: i.quantity || 1,
          selectedVariant: p.selectedVariant || i.selectedVariant || p.unit || i.unit || null,
          variant: p.variant || i.variant || p.unit || i.unit || null,
          unit: p.unit || i.unit || null,
        }
      })

      const res = await fetch(`${apiUrl()}/api/coupons/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: couponInput.trim().toUpperCase(),
          subtotal,
          items: payloadItems,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        toast.error(data.detail || data.error || data.message || 'Failed to apply coupon')
      } else {
        const couponObj = {
          code: data.coupon.code,
          discountAmount: data.coupon.discountAmount,
          discountType: data.coupon.discountType,
          bogoType: data.coupon.bogoType,
          badgeText: data.coupon.badgeText,
          freeGiftDetails: data.coupon.freeGiftDetails,
          nudgeMessage: data.coupon.nudgeMessage,
          freeItems: data.coupon.freeItems || [],
          rewardVariant: data.coupon.rewardVariant,
          triggerVariant: data.coupon.triggerVariant,
          bogoDishId: data.coupon.bogoDishId,
        }
        setAppliedCoupon(couponObj)
        setAppliedCouponCode(data.coupon.code)

        if (data.coupon.nudgeMessage) {
          toast.info(data.coupon.nudgeMessage, { icon: '🎁', duration: 4000 })
        } else {
          toast.success(`Coupon "${data.coupon.code}" applied! You saved ₹${data.coupon.discountAmount.toFixed(0)}`)
        }
      }
    } catch (err) {
      toast.error('Failed to validate coupon code')
    } finally {
      setIsCouponLoading(false)
    }
  }

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null)
    setAppliedCouponCode(null)
    setCouponInput('')
    toast.success('Coupon removed')
  }

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640)
    }
    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const safeItems = useMemo(
    () => (Array.isArray(items) ? items.filter((i) => i && i.product && i.product.id) : []),
    [items]
  )

  const cartProductIdsKey = useMemo(() => safeItems.map((i) => i.product.id).sort().join(','), [safeItems])

  useEffect(() => {
    if (!isOpen || !cartProductIdsKey) {
      setRecommendations([])
      return
    }
    
    const storeParam = activeStoreId ? `&storeId=${encodeURIComponent(activeStoreId)}` : ''
    fetch(`${catalogApiUrl()}/api/products/upsell?productIds=${cartProductIdsKey}${storeParam}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.products) {
          setRecommendations(data.products)
        }
      })
      .catch((err) => console.error('Failed to fetch upsell products:', err))
  }, [isOpen, cartProductIdsKey, activeStoreId])

  const groceryItems = safeItems.filter((item) => !isCafeProduct(item.product))
  const cafeItems = safeItems.filter((item) => isCafeProduct(item.product))

  const subtotal = getSubtotal()

  const cartHash = useMemo(
    () => safeItems.map((i) => `${i.product.id}:${i.quantity}:${i.product.price}`).join('|'),
    [safeItems]
  )

  // Auto-validate or auto-apply coupon on cart drawer load or item updates
  useEffect(() => {
    if (safeItems.length === 0) {
      setAppliedCoupon(null)
      setAppliedCouponCode(null)
      return
    }

    const payloadItems = (safeItems as any[]).map((i: any) => {
      const p = i.product || {}
      return {
        id: p.id || i.productId || i.id,
        productId: p.id || i.productId || i.id,
        name: p.name || i.name,
        price: Number(p.price) || Number(i.price) || 0,
        categoryId: p.category?.id || p.categoryId || i.categoryId,
        restaurantId: p.restaurantId || p.restaurant?.id || i.restaurantId || null,
        menuSection: p.menuSection || i.menuSection || null,
        tags: p.tags || i.tags || [],
        quantity: i.quantity || 1,
        selectedVariant: p.selectedVariant || i.selectedVariant || p.unit || i.unit || null,
        variant: p.variant || i.variant || p.unit || i.unit || null,
        unit: p.unit || i.unit || null,
      }
    })

    if (appliedCouponCode) {
      // Immediate client-side check: If BOGO offer is applied, ensure cart still has enough qualifying items
      if (appliedCoupon?.discountType === 'BOGO') {
        const qualifying = safeItems.filter((it) => isProductEligibleForCoupon(it.product, appliedCoupon))
        const qQty = qualifying.reduce((sum, it) => sum + (it.quantity || 1), 0)
        if (appliedCoupon.bogoType === 'CHEAPEST_FREE' && qQty < 2) {
          setAppliedCoupon(null)
          setAppliedCouponCode(null)
          return
        }
        if (appliedCoupon.bogoType === 'SAME_ITEM' && !qualifying.some((it) => (it.quantity || 1) >= 2)) {
          setAppliedCoupon(null)
          setAppliedCouponCode(null)
          return
        }
      }

      fetch(`${apiUrl()}/api/coupons/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: appliedCouponCode,
          subtotal,
          items: payloadItems,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.coupon && (data.coupon.discountAmount > 0 || data.coupon.nudgeMessage)) {
            setAppliedCoupon({
              code: data.coupon.code,
              discountAmount: data.coupon.discountAmount,
              discountType: data.coupon.discountType,
              bogoType: data.coupon.bogoType,
              badgeText: data.coupon.badgeText,
              freeGiftDetails: data.coupon.freeGiftDetails,
              nudgeMessage: data.coupon.nudgeMessage,
              freeItems: data.coupon.freeItems || [],
              rewardVariant: data.coupon.rewardVariant,
              triggerVariant: data.coupon.triggerVariant,
              bogoDishId: data.coupon.bogoDishId,
            })
          } else {
            setAppliedCouponCode(null)
            setAppliedCoupon(null)
          }
        })
        .catch(() => {
          setAppliedCouponCode(null)
          setAppliedCoupon(null)
        })
      return
    }

    // Auto-apply if no coupon code manually set
    const restId = payloadItems.find((it) => it.restaurantId)?.restaurantId || null
    const url = restId ? `/api/coupons?restaurantId=${restId}` : '/api/coupons'

    fetch(url)
      .then((res) => (res.ok ? res.json() : []))
      .then(async (coupons: any[]) => {
        const autoCoupons = (coupons || []).filter((c: any) => c.autoApply && c.isActive)
        for (const c of autoCoupons) {
          // Pre-check: only test coupons whose basic item requirements are present
          const qualifying = items.filter((it) => isProductEligibleForCoupon(it.product, c))
          const qQty = qualifying.reduce((sum, it) => sum + (it.quantity || 1), 0)
          if (c.discountType === 'BOGO') {
            if (c.bogoType === 'CHEAPEST_FREE' && qQty < 2) continue
            if (c.bogoType === 'SAME_ITEM' && !qualifying.some((it) => (it.quantity || 1) >= 2)) continue
          }

          try {
            const valRes = await fetch(`${apiUrl()}/api/coupons/validate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                code: c.code,
                subtotal,
                items: payloadItems,
              }),
            })
            if (valRes.ok) {
              const data = await valRes.json()
              if (data.coupon && (data.coupon.discountAmount > 0 || data.coupon.nudgeMessage)) {
                setAppliedCouponCode(data.coupon.code)
                setAppliedCoupon({
                  code: data.coupon.code,
                  discountAmount: data.coupon.discountAmount,
                  discountType: data.coupon.discountType,
                  bogoType: data.coupon.bogoType,
                  badgeText: data.coupon.badgeText,
                  freeGiftDetails: data.coupon.freeGiftDetails,
                  nudgeMessage: data.coupon.nudgeMessage,
                  freeItems: data.coupon.freeItems || [],
                  rewardVariant: data.coupon.rewardVariant,
                  triggerVariant: data.coupon.triggerVariant,
                  bogoDishId: data.coupon.bogoDishId,
                })
                break
              }
            }
          } catch {}
        }
      })
      .catch(() => {})
  }, [appliedCouponCode, cartHash, subtotal])
  const savings = getSavings()

  const grocerySubtotal = groceryItems.reduce((sum, item) => sum + item.product.price * item.quantity, 0)
  const cafeSubtotal = cafeItems.reduce((sum, item) => sum + item.product.price * item.quantity, 0)

  const groceryAdjustedSubtotal = grocerySubtotal
  const cafeAdjustedSubtotal = cafeSubtotal
  const combinedAdjustedSubtotal = groceryAdjustedSubtotal + cafeAdjustedSubtotal
  const settings = useUIStore((s) => s.settings) || {}
  const userDistanceKm = useUIStore((s) => s.userDistanceKm)
  const deliveryRules = getDeliveryRules(userDistanceKm ?? 1.0, { settings })

  const activeThreshold = deliveryRules.isServiceable
    ? deliveryRules.freeDeliveryThreshold
    : (settings.delivery_threshold_tier1
        ? parseFloat(settings.delivery_threshold_tier1)
        : (settings.grocery_free_delivery_threshold
            ? parseFloat(settings.grocery_free_delivery_threshold)
            : GROCERY_FREE_DELIVERY_THRESHOLD))

  const deliveryFeeVal = deliveryRules.isServiceable
    ? deliveryRules.deliveryFee
    : (settings.delivery_fee ? parseFloat(settings.delivery_fee) : (settings.delivery_fee_tier1 ? parseFloat(settings.delivery_fee_tier1) : DELIVERY_FEE))

  const isCombinedCart = groceryItems.length > 0 && cafeItems.length > 0
  const miscFee = isCombinedCart
    ? (settings.combined_misc_fee ? parseFloat(settings.combined_misc_fee) : (settings.misc_fee ? parseFloat(settings.misc_fee) : 0))
    : (settings.misc_fee ? parseFloat(settings.misc_fee) : 0)
  const miscFeeLabel = isCombinedCart
    ? (settings.combined_misc_fee_label || 'Combined Packaging Charge')
    : (settings.misc_fee_label || 'Handling & Packaging Charge')

  const couponDiscount = appliedCoupon ? appliedCoupon.discountAmount : 0
  const activeSubtotal = Math.max(0, combinedAdjustedSubtotal - couponDiscount)
  const deliveryFee = activeSubtotal < activeThreshold ? deliveryFeeVal : 0
  const total = activeSubtotal + deliveryFee + miscFee

  const hasInventoryIssues = items.some((item) => {
    return (item.product.stock > 0 && item.quantity > item.product.stock) || item.product.stock <= 0 || item.product.isAvailable === false
  })
  
  const isItemClosed = (product: any) => {
    return isProductStoreClosed(
      product,
      { groceryMartOpen, cafeOpen, restaurantOpen, ...settings },
      categoryStatus
    )
  }

  const hasClosedGroceryItems = groceryItems.some(item => isItemClosed(item.product))
  const hasClosedCafeItems = cafeItems.some(item => isItemClosed(item.product))
  const minOrderValue = settings.min_order_value ? parseFloat(settings.min_order_value) : 20
  const isBelowMinOrder = minOrderValue > 0 && subtotal < minOrderValue
  const isCheckoutBlocked = hasClosedGroceryItems || hasClosedCafeItems || hasInventoryIssues || isBelowMinOrder

  const handleRemoveClosedItems = () => {
    let count = 0
    items.forEach((item) => {
      if (isItemClosed(item.product)) {
        removeItem(item.product.id, item.product.name)
        count++
      }
    })
    if (count > 0) {
      toast.success(`${count} closed item(s) removed`)
    }
  }

  const handleAutoAdjust = () => {
    let adjustedCount = 0
    items.forEach((item) => {
      if (item.product.isAvailable === false || item.product.stock <= 0) {
        removeItem(item.product.id, item.product.name)
        adjustedCount++
      } else if (item.product.stock > 0 && item.quantity > item.product.stock) {
        updateQuantity(item.product.id, item.product.name, item.product.stock)
        adjustedCount++
      }
    })
  }

  // Resolve free items from coupon
  const freeItemsMap = useMemo(() => {
    const map = new Map<string, { freeQty: number; badgeText?: string }>()
    if (!appliedCoupon || appliedCoupon.discountAmount <= 0) return map

    // 1. If server explicitly returned freeItems
    if (Array.isArray(appliedCoupon.freeItems) && appliedCoupon.freeItems.length > 0) {
      for (const f of appliedCoupon.freeItems) {
        const targetId = f.productId || f.id
        const matchedItem = items.find((it) => it.product.id === targetId || it.product.id.startsWith(`${targetId}_`) || it.product.name === f.name)
        const key = matchedItem ? matchedItem.product.id : targetId
        if (key) {
          map.set(key, {
            freeQty: f.freeQty || 1,
            badgeText: appliedCoupon.badgeText || (appliedCoupon.discountType === 'BOGO' ? '100% FREE (BOGO)' : 'FREE ITEM'),
          })
        }
      }
    }

    // 2. Fallback client-side matching if server freeItems wasn't received yet or BOGO is active
    if (map.size === 0 && appliedCoupon.discountType === 'BOGO') {
      const qualifyingCafeItems = cafeItems.filter((it) => isProductEligibleForCoupon(it.product, appliedCoupon))
      const totalQualifyingQty = qualifyingCafeItems.reduce((acc, it) => acc + (it.quantity || 1), 0)

      if (appliedCoupon.bogoType === 'BUY_LARGE_GET_SMALL') {
        const rewardVar = (appliedCoupon.rewardVariant || 'small').toLowerCase()
        const smallItems = qualifyingCafeItems.filter((it) => {
          const text = `${it.product.unit || ''} ${it.product.name || ''} ${(it.product as any).selectedVariant || ''}`.toLowerCase()
          return text.includes(rewardVar)
        })
        if (smallItems.length > 0) {
          const sorted = [...smallItems].sort((a, b) => a.product.price - b.product.price)
          map.set(sorted[0].product.id, {
            freeQty: 1,
            badgeText: appliedCoupon.badgeText || '100% FREE (BOGO)',
          })
        }
      } else if (appliedCoupon.bogoType === 'CHEAPEST_FREE' && totalQualifyingQty >= 2) {
        const sorted = [...qualifyingCafeItems].sort((a, b) => a.product.price - b.product.price)
        map.set(sorted[0].product.id, {
          freeQty: 1,
          badgeText: appliedCoupon.badgeText || 'CHEAPEST FREE',
        })
      } else if (appliedCoupon.bogoType === 'SAME_ITEM' || !appliedCoupon.bogoType) {
        for (const it of qualifyingCafeItems) {
          if (appliedCoupon.bogoDishId && (it.product.id === appliedCoupon.bogoDishId || it.product.id.startsWith(`${appliedCoupon.bogoDishId}_`))) {
            map.set(it.product.id, { freeQty: 1, badgeText: appliedCoupon.badgeText || '100% FREE (BOGO)' })
            break
          }
          if (it.quantity >= 2) {
            map.set(it.product.id, { freeQty: Math.floor(it.quantity / 2), badgeText: appliedCoupon.badgeText || '100% FREE (BOGO)' })
            break
          }
        }
      }
    }

    return map
  }, [appliedCoupon, items, cafeItems])

  const renderItemRow = (item: typeof items[0]) => {
    const freeInfo = freeItemsMap.get(item.product.id)
    const isStoreClosed = isItemClosed(item.product)

    return (
      <CartDrawerItem
        key={item.product.id}
        item={item}
        freeInfo={freeInfo}
        isStoreClosed={isStoreClosed}
        settings={settings}
        onRemove={(id, name) => removeItem(id, name)}
        onUpdateQuantity={(id, name, qty) => {
          if (item.product.stock > 0 && qty > item.product.stock) {
            toast.error(`Only ${item.product.stock} units available in stock!`)
            return
          }
          updateQuantity(id, name, qty)
        }}
      />
    )
  }

  const [mounted, setMounted] = useState(false)
  const { swipeHandlers, swipeStyle } = useSwipeBack({
    enabled: isOpen && isMobile,
    onBack: () => setCartOpen(false),
  })

  useEffect(() => {
    setMounted(true)
  }, [])

  // Support Android/browser native back gesture to close full-page Cart instead of leaving the page
  useEffect(() => {
    if (!isOpen || !isMobile || typeof window === 'undefined') return
    let closedByPop = false
    window.history.pushState({ fkCartOpen: true }, '')
    const handlePopState = () => {
      closedByPop = true
      setCartOpen(false)
    }
    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
      if (!closedByPop && window.history.state?.fkCartOpen) {
        window.history.back()
      }
    }
  }, [isOpen, isMobile, setCartOpen])

  // Prevent body scroll when drawer is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [isOpen])

  if (!mounted) return null

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-sm"
            onClick={() => setCartOpen(false)}
          />

          {/* Drawer */}
          <motion.div
            initial={isMobile ? { y: '100%', x: 0 } : { x: '100%', y: 0 }}
            animate={{ y: 0, x: 0 }}
            exit={isMobile ? { y: '100%', x: 0 } : { x: '100%', y: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            {...swipeHandlers}
            style={swipeStyle}
            className="gpu-accelerated fixed inset-0 sm:left-auto sm:right-0 sm:top-0 sm:bottom-0 z-[70] h-[100dvh] max-h-[100dvh] sm:h-full w-full max-w-full sm:w-[420px] bg-white dark:bg-zinc-950 rounded-none shadow-2xl flex flex-col focus:outline-none sm:border-l border-zinc-100 dark:border-zinc-900/50 overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-900 px-3 sm:px-4 py-2.5 shrink-0 bg-white dark:bg-zinc-950">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light')
                    setCartOpen(false)
                  }}
                  className="flex w-8 h-8 rounded-full bg-zinc-100/80 dark:bg-zinc-850 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 items-center justify-center transition-colors cursor-pointer active:scale-90 shrink-0"
                  aria-label="Go back"
                >
                  <ArrowLeft size={17} className="stroke-[2.4]" />
                </button>
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-zinc-900 dark:text-zinc-100">Your Cart</h2>
                  <span className="rounded-full bg-primary/10 text-primary px-2 py-0.5 text-[10px] font-black shrink-0">
                    {items.reduce((sum, item) => sum + item.quantity, 0)} {items.reduce((sum, item) => sum + item.quantity, 0) === 1 ? 'item' : 'items'}
                  </span>
                </div>
              </div>
            </div>

        {/* Free Delivery Milestone Card (Matches Flutter CartFreeDeliveryBar) */}
        {items.length > 0 && (() => {
          const isUnlocked = activeSubtotal >= activeThreshold
          const remaining = Math.max(0, Math.ceil(activeThreshold - activeSubtotal))
          const pct = Math.min(100, Math.round((activeSubtotal / Math.max(1, activeThreshold)) * 100))

          return (
            <div className="px-3 pt-2 pb-1 shrink-0 bg-slate-50/70 dark:bg-zinc-900/40">
              <div
                className={cn(
                  "rounded-xl bg-white dark:bg-zinc-900 border px-2.5 py-2 shadow-[0_2px_8px_rgba(15,23,42,0.03)]",
                  isUnlocked
                    ? "border-[#BBF7D0] dark:border-emerald-800/70"
                    : "border-[#FED7AA] dark:border-orange-800/60"
                )}
              >
                <div className="flex items-center gap-2">
                  <div
                    className={cn(
                      "w-7 h-7 rounded-lg flex items-center justify-center text-[13px] shrink-0 shadow-xs",
                      isUnlocked
                        ? "bg-gradient-to-br from-[#22C55E] to-[#15803D]"
                        : "bg-gradient-to-br from-[#FB923C] to-[#EA580C]"
                    )}
                  >
                    {isUnlocked ? '🎉' : '🛵'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11.5px] font-black text-[#0F172A] dark:text-white leading-tight">
                      {isUnlocked
                        ? 'FREE Delivery Unlocked!'
                        : `Add ₹${remaining} for FREE Delivery`}
                    </p>
                    <p
                      className={cn(
                        "text-[10px] font-medium leading-tight mt-0.5",
                        isUnlocked
                          ? "text-[#15803D] dark:text-emerald-400"
                          : "text-slate-500 dark:text-zinc-400"
                      )}
                    >
                      {isUnlocked
                        ? `You saved ₹${deliveryFeeVal} on delivery`
                        : `Shop for ₹${Math.round(activeThreshold)}+ to unlock free delivery`}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "px-2 py-0.5 rounded-md border text-[10px] font-extrabold shrink-0 tabular-nums",
                      isUnlocked
                        ? "bg-[#DCFCE7] dark:bg-emerald-950/60 border-[#86EFAC] dark:border-emerald-700 text-[#15803D] dark:text-emerald-300"
                        : "bg-[#FFF7ED] dark:bg-orange-950/50 border-[#FFEDD5] dark:border-orange-800 text-[#C2410C] dark:text-orange-300"
                    )}
                  >
                    {isUnlocked ? '✓ FREE' : `₹${Math.round(activeSubtotal)} / ₹${Math.round(activeThreshold)}`}
                  </span>
                </div>
                <div className="w-full h-1 bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden mt-1.5">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-500",
                      isUnlocked
                        ? "bg-gradient-to-r from-[#22C55E] to-[#15803D]"
                        : "bg-gradient-to-r from-[#FBBF24] via-[#FB923C] to-[#16A34A]"
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </div>
          )
        })()}

        {/* Content Area */}
        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/5 text-primary shadow-inner">
              <ShoppingBag size={40} className="stroke-[1.5]" />
            </div>
            <h3 className="text-base font-extrabold text-zinc-800 dark:text-zinc-200">Your cart is empty</h3>
            <p className="text-xs text-zinc-500 text-center max-w-[240px]">Add items to your cart to see them here</p>
            <button
              onClick={() => setCartOpen(false)}
              className="mt-2 rounded-xl bg-primary px-6 py-2.5 text-xs font-bold text-white hover:bg-primary/95 transition-colors cursor-pointer"
            >
              Start Shopping
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto overflow-x-hidden max-w-full p-4 space-y-4">
              {hasInventoryIssues && (
                <button
                  onClick={handleAutoAdjust}
                  className="w-full text-center text-[10px] font-black text-accent bg-accent/5 hover:bg-accent/10 border border-accent/20 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer mb-2 animate-slide-down"
                >
                  🪄 Auto-Adjust Out of Stock Items
                </button>
              )}

              {/* Celebratory Top Banner for Free Item / BOGO / Applied Coupon */}
              {appliedCoupon && (
                <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 p-3.5 text-white shadow-lg shadow-emerald-500/20 animate-in fade-in slide-in-from-top-2 duration-300">
                  <div className="absolute -right-6 -bottom-6 w-24 h-24 bg-white/10 rounded-full blur-xl pointer-events-none" />
                  <div className="relative flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center text-xl shrink-0 shadow-inner border border-white/25">
                        🎁
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] uppercase tracking-wider font-black bg-white/25 text-white px-2 py-0.5 rounded-full backdrop-blur-xs">
                            {appliedCoupon.bogoType ? 'BOGO DEAL ACTIVE' : 'COUPON APPLIED'}
                          </span>
                          <span className="text-[10px] font-bold text-emerald-100">
                            ({appliedCoupon.code})
                          </span>
                        </div>
                        <h4 className="text-xs sm:text-sm font-black text-white mt-0.5 leading-tight">
                          {appliedCoupon.bogoType && couponDiscount > 0
                            ? '🎉 1 Free Item Added at ₹0!'
                            : appliedCoupon.bogoType
                            ? '🎁 Buy 1 Get 1 Free Applied!'
                            : `🎉 Saved ₹${couponDiscount.toFixed(0)} on this order!`}
                        </h4>
                        <p className="text-[10px] text-emerald-100/90 font-medium mt-0.5 line-clamp-1">
                          {appliedCoupon.bogoType && couponDiscount > 0
                            ? 'The eligible free deal item below is discounted to ₹0!'
                            : appliedCoupon.nudgeMessage
                            ? appliedCoupon.nudgeMessage
                            : `Enjoy extra savings with code ${appliedCoupon.code}!`}
                        </p>
                      </div>
                    </div>
                    {couponDiscount > 0 && (
                      <div className="text-right shrink-0 bg-white/15 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-white/20">
                        <span className="text-[9px] uppercase font-black text-emerald-100 block">YOU SAVE</span>
                        <span className="text-sm font-black text-white leading-none">₹{couponDiscount.toFixed(0)}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* BOGO Free Gift Card at Top */}
              {appliedCoupon?.freeGiftDetails && (
                <div className="mx-0.5">
                  <BogoCartGiftCard
                    giftItem={appliedCoupon.freeGiftDetails}
                    offerName={appliedCoupon.badgeText || appliedCoupon.code}
                  />
                </div>
              )}

              {/* BOGO Nudge Alert at Top */}
              {appliedCoupon?.nudgeMessage && !appliedCoupon?.freeGiftDetails && (
                <div className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 border border-amber-500/30 rounded-2xl p-3 flex items-center gap-2.5 shadow-xs animate-slide-down">
                  <span className="text-xl animate-pulse shrink-0">🎁</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black text-amber-700 dark:text-amber-300 leading-snug">
                      {appliedCoupon.nudgeMessage}
                    </p>
                    <span className="text-[10px] font-bold text-amber-600/80 dark:text-amber-400/80">
                      Coupon {appliedCoupon.code} applied!
                    </span>
                  </div>
                </div>
              )}

              {/* Grocery Items Section */}
              {groceryItems.length > 0 && (
                <div className="flex flex-col">
                  <div className="flex flex-col px-1 mb-2">
                    <span className="text-xs font-black text-primary flex items-center gap-1.5">
                      📦 Grocery & Daily Essentials
                    </span>
                    <span className="text-[10px] text-zinc-500 font-bold ml-0.5 mt-0.5">
                      Delivered from FastMinute Darkstore
                    </span>
                  </div>
                  <div className="rounded-2xl border border-zinc-200/75 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-zinc-100 dark:divide-zinc-800/80 overflow-hidden shadow-[0_1px_4px_rgba(0,0,0,0.03)]">
                    <AnimatePresence initial={false}>
                      {groceryItems.map(renderItemRow)}
                    </AnimatePresence>
                  </div>
                </div>
              )}

              {/* Outlet / Cafe / Restaurant Items Section */}
              {cafeItems.length > 0 && (
                (() => {
                  const groups: Record<string, typeof cafeItems> = {}
                  for (const item of cafeItems) {
                    const outlet = getOutletName(item.product)
                    if (!groups[outlet]) groups[outlet] = []
                    groups[outlet].push(item)
                  }

                  return Object.entries(groups).map(([outletName, items]) => {
                    const isWedson = outletName.toLowerCase().includes('wedson')
                    return (
                      <div key={outletName} className="flex flex-col pt-3 border-t border-zinc-100 dark:border-zinc-900">
                        <div className="flex flex-col px-1 mb-2">
                          <span className="text-xs font-black text-rose-600 flex items-center gap-1.5">
                            {isWedson ? '🥘' : '☕'} {outletName}
                          </span>
                          <span className="text-[10px] text-rose-500/80 font-bold ml-0.5 mt-0.5">
                            Freshly prepared at outlet kitchen
                          </span>
                        </div>
                        <div className="rounded-2xl border border-zinc-200/75 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-zinc-100 dark:divide-zinc-800/80 overflow-hidden shadow-[0_1px_4px_rgba(0,0,0,0.03)]">
                          <AnimatePresence initial={false}>
                            {items.map(renderItemRow)}
                          </AnimatePresence>
                        </div>
                      </div>
                    )
                  })
                })()
              )}

              {/* Smart Add-on Suggestions Horizontal Slider */}
              {recommendations.length > 0 && (
                <div className="mt-4 border-t border-zinc-100 dark:border-zinc-900 pt-3 space-y-2 pb-2">
                  <div className="flex items-center justify-between px-1">
                    <h4 className="text-xs font-black text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <span>{cafeItems.length > 0 ? '🥤' : '🛒'}</span>
                      {cafeItems.length > 0 ? 'Complete your meal!' : 'Frequently bought together'}
                    </h4>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => scrollRecommendations('left')}
                        aria-label="Previous suggestions"
                        className="w-5 h-5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center transition-all cursor-pointer active:scale-90 shadow-2xs"
                      >
                        <ChevronLeft size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollRecommendations('right')}
                        aria-label="Next suggestions"
                        className="w-5 h-5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center transition-all cursor-pointer active:scale-90 shadow-2xs"
                      >
                        <ChevronRight size={12} />
                      </button>
                    </div>
                  </div>

                  <div 
                    ref={recScrollRef}
                    className="flex gap-2.5 overflow-x-auto scrollbar-none py-1 px-1 select-none scroll-smooth"
                    style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                  >
                    {recommendations.map((prod) => {
                      const isRecCafe = isCafeProduct(prod)
                      const isRecClosed = isRecCafe ? !cafeOpen : !groceryMartOpen
                      return (
                        <div
                          key={prod.id}
                          className="w-[155px] min-[375px]:w-[165px] shrink-0 flex flex-col justify-between rounded-xl border border-zinc-150 dark:border-zinc-850 bg-white dark:bg-zinc-900 p-2.5 hover:border-primary/20 transition-all shadow-2xs"
                        >
                          <div className="flex items-center gap-2">
                            <div className="h-11 w-11 shrink-0 bg-zinc-50 dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800 rounded-lg overflow-hidden flex items-center justify-center p-1">
                              <ProductImage
                                src={prod.imageUrl}
                                alt={prod.name}
                                categorySlug={prod.category?.slug}
                                className="h-full w-full object-contain"
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[10.5px] font-black text-zinc-800 dark:text-zinc-200 line-clamp-3 leading-tight">
                                {prod.name}
                              </p>
                              <p className="text-[9px] text-zinc-400 font-bold mt-0.5">{prod.unit}</p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between mt-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/60">
                            <span className="text-xs font-black text-primary">
                              {formatPrice(prod.price)}
                            </span>
                            {(() => {
                              const isRecSoldOut = (typeof prod.stock === 'number' ? prod.stock : 0) <= 0 || prod.isAvailable === false
                              return (
                                <button
                                  type="button"
                                  disabled={isRecSoldOut || isRecClosed}
                                  onClick={() => {
                                    if (isRecSoldOut) {
                                      toast.error(`Sorry, ${prod.name} is currently out of stock!`)
                                      return
                                    }
                                    if (prod.variants && Array.isArray(prod.variants) && prod.variants.length > 0) {
                                      setActiveVariantProduct(prod)
                                    } else {
                                      addItem({
                                        id: prod.id,
                                        name: prod.name,
                                        slug: prod.slug,
                                        imageUrl: prod.imageUrl,
                                        mrp: prod.mrp,
                                        price: prod.price,
                                        discount: prod.discount,
                                        unit: prod.unit,
                                        stock: prod.stock,
                                        isAvailable: prod.isAvailable ?? true,
                                        category: prod.category,
                                        tags: prod.tags,
                                        restaurantId: (prod as any).restaurantId || (prod as any).restaurant?.id,
                                        restaurantName: (prod as any).restaurantName || (prod as any).restaurant?.name,
                                        restaurant: (prod as any).restaurant,
                                      })
                                    }
                                  }}
                                  className="rounded-lg bg-primary/10 hover:bg-primary text-primary hover:text-white px-2.5 py-1 text-[10px] font-black transition-colors cursor-pointer disabled:bg-zinc-100 dark:disabled:bg-zinc-800 disabled:text-zinc-400 disabled:cursor-not-allowed"
                                >
                                  {isRecSoldOut ? 'Sold Out' : isRecClosed ? 'Closed' : (prod.variants && Array.isArray(prod.variants) && prod.variants.length > 0) ? 'Options' : '+ Add'}
                                </button>
                              )
                            })()}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Coupon Code Section */}
              <CartCouponSection
                appliedCoupon={appliedCoupon}
                couponDiscount={couponDiscount}
                couponInput={couponInput}
                isCouponLoading={isCouponLoading}
                couponInputRef={couponInputRef}
                onCouponInputChange={setCouponInput}
                onApplyCoupon={handleApplyCoupon}
                onRemoveCoupon={handleRemoveCoupon}
              />
            </div>

            {/* Sticky Footer Area */}
            <div className="border-t border-zinc-100 dark:border-zinc-900 bg-white dark:bg-zinc-950 p-4 shrink-0" style={{ paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))' }}>
              {/* Expandable Bill details & Savings */}
              <CartBillBreakdown
                subtotal={subtotal}
                deliveryFee={deliveryFee}
                activeThreshold={activeThreshold}
                miscFee={miscFee}
                miscFeeLabel={miscFeeLabel}
                couponDiscount={couponDiscount}
                appliedCouponCode={appliedCoupon?.code}
                savings={savings}
                showBillDetails={showBillDetails}
              />

              {(hasClosedGroceryItems || hasClosedCafeItems) && (
                <div className="flex flex-col rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-100/50 dark:border-rose-900/30 p-3 mb-3.5 text-left">
                  <span className="text-[10px] font-black text-rose-600 flex items-center gap-1 leading-none uppercase tracking-wide">
                    ⚠️ Closed Items in Cart
                  </span>
                  <span className="text-[9px] text-zinc-550 dark:text-zinc-400 font-bold mt-1.5 leading-normal">
                    Some items in your cart cannot be ordered now because the kitchen or store is closed.
                    {cafeItems.some(item => isItemClosed(item.product) && item.product.category?.slug === 'restaurant') && (
                      <strong className="block mt-1 font-extrabold text-red-500">
                        • Restaurant Timings: {formatTime12h(settings.restaurant_open_time)} - {formatTime12h(settings.restaurant_close_time)}
                      </strong>
                    )}
                    {cafeItems.some(item => isItemClosed(item.product) && item.product.category?.slug !== 'restaurant') && (
                      <strong className="block mt-0.5 font-extrabold text-orange-500">
                        • Cafe Timings: {formatTime12h(settings.cafe_open_time)} - {formatTime12h(settings.cafe_close_time)}
                      </strong>
                    )}
                  </span>
                </div>
              )}

              {/* Location unserviceable warning */}
              {!isLocationServiceable && (
                <div className="flex flex-col rounded-xl bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 p-3 mb-3.5 text-left">
                  <span className="text-[10px] font-black text-rose-600 flex items-center gap-1 leading-none uppercase tracking-wide">
                    🚫 Outside Delivery Zone
                  </span>
                  <span className="text-[10px] text-zinc-600 dark:text-zinc-300 font-medium mt-1 leading-normal">
                    Delivery is currently not available at your detected location. Please change your delivery address to order.
                  </span>
                </div>
              )}

              {/* Main row: price summary + CTA button */}
              <div className="flex items-center justify-between gap-3 sm:gap-4">
                {/* Collapsible Price Summary */}
                <div className="flex flex-col text-left shrink-0">
                  <span className="text-[10px] text-zinc-400 dark:text-zinc-500 font-extrabold uppercase tracking-wider">To Pay</span>
                  <span className="text-xl font-black text-zinc-900 dark:text-zinc-100 leading-tight tabular-nums">
                    {formatPrice(total)}
                  </span>
                  <button
                    onClick={() => setShowBillDetails(!showBillDetails)}
                    className="text-[10.5px] font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5 hover:underline cursor-pointer select-none leading-none mt-1"
                  >
                    <span>{showBillDetails ? 'Hide Bill' : 'View Bill'}</span>
                    {showBillDetails ? <ChevronDown size={11} /> : <ChevronUp size={11} />}
                  </button>
                </div>

                {/* Checkout Button */}
                <div className="flex-1 min-w-0">
                  {hasClosedGroceryItems || hasClosedCafeItems ? (
                    <button
                      type="button"
                      onClick={handleRemoveClosedItems}
                      className="w-full h-12 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] sm:text-xs font-black transition-all flex items-center justify-center gap-1.5 shadow-md active:scale-[0.98] cursor-pointer"
                    >
                      <span>Remove Closed Items &amp; Order</span>
                      <ArrowRight size={14} />
                    </button>
                  ) : hasInventoryIssues ? (
                    <button
                      type="button"
                      onClick={handleAutoAdjust}
                      className="w-full h-12 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] sm:text-xs font-black transition-all flex items-center justify-center gap-1.5 shadow-md active:scale-[0.98] cursor-pointer"
                    >
                      <span>Adjust Stock to Available</span>
                      <ArrowRight size={14} />
                    </button>
                  ) : isBelowMinOrder ? (
                    <button
                      type="button"
                      disabled
                      className="w-full h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-850 text-[11px] sm:text-xs font-black text-zinc-400 dark:text-zinc-500 cursor-not-allowed border border-zinc-200 dark:border-zinc-800 flex items-center justify-center gap-1"
                    >
                      <span>Min. Order ₹{minOrderValue} (Add {formatPrice(minOrderValue - subtotal)})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isProceeding}
                      onClick={() => {
                        triggerHaptic('medium')
                        setIsProceeding(true)
                        router.push('/checkout')
                        setTimeout(() => setIsProceeding(false), 3000)
                      }}
                      className="group w-full h-[50px] rounded-[14px] bg-gradient-to-r from-[#15803D] to-[#008736] hover:from-[#166534] hover:to-[#047857] text-white transition-all duration-200 active:scale-[0.98] shadow-[0_6px_16px_rgba(21,128,61,0.28)] flex items-center justify-center gap-2 px-4 cursor-pointer font-black text-[13.5px] tracking-tight disabled:opacity-90"
                    >
                      {isProceeding ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          <span>Opening Checkout...</span>
                        </>
                      ) : (
                        <>
                          <span>Proceed to Checkout</span>
                          <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center">
                            <ArrowRight size={13} className="stroke-[2.8] transition-transform group-hover:translate-x-0.5" />
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </motion.div>
      </>
    )}
    </AnimatePresence>
  )
}
