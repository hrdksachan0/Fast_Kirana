'use client'

import { useCartStore } from '@/stores/cart-store'
import { useUIStore } from '@/stores/ui-store'
import { cn, formatPrice } from '@/lib/utils'
import { ShoppingBag, ArrowRight, CheckCircle2 } from 'lucide-react'
import { useState, useEffect, useMemo } from 'react'
import { usePathname } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { triggerHaptic } from '@/lib/haptic'

/**
 * 3D Fanned Mini-Card Product Deck (Matches Flutter FloatingCartBar)
 * Shows the last 1-3 distinct added products angled like a tactile card fan.
 */
function FannedCartProductDeck({
  items,
  totalItemCount,
  isFreeDelivery,
}: {
  items: any[]
  totalItemCount: number
  isFreeDelivery: boolean
}) {
  const { shown, extraDistinct } = useMemo(() => {
    const distinct: any[] = []
    const seen = new Set<string>()
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]
      const pid = it?.product?.id || `idx-${i}`
      if (!seen.has(pid)) {
        seen.add(pid)
        distinct.push(it)
        if (distinct.length === 3) break
      }
    }
    const ordered = distinct.reverse()
    return {
      shown: ordered,
      extraDistinct: Math.max(0, items.length - ordered.length),
    }
  }, [items])

  const angles =
    shown.length === 1 ? [0] : shown.length === 2 ? [-9, 7] : [-11.5, 0, 11.5]
  const offsets =
    shown.length === 1 ? [0] : shown.length === 2 ? [-6, 6] : [-9, 0, 9]

  return (
    <motion.div
      key={`fan-${totalItemCount}`}
      initial={{ scale: 0.84 }}
      animate={{ scale: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 20 }}
      className={cn(
        "relative h-[40px] shrink-0 flex items-center justify-center",
        shown.length === 1 ? "w-[40px]" : shown.length === 2 ? "w-[48px]" : "w-[54px]"
      )}
    >
      {shown.map((it, i) => {
        const isTop = i === shown.length - 1
        const imgUrl = it?.product?.imageUrl?.trim()
        return (
          <div
            key={`${it?.product?.id || i}-${i}`}
            style={{
              transform: `translate(${offsets[i]}px, ${isTop ? -1 : 1}px) rotate(${angles[i]}deg)`,
              zIndex: i + 1,
            }}
            className={cn(
              "absolute w-[34px] h-[34px] p-[2.5px] rounded-[10px] bg-white shadow-[0_2px_6px_rgba(15,23,42,0.14)] overflow-hidden transition-transform",
              isTop
                ? isFreeDelivery
                  ? "border-[1.5px] border-emerald-500"
                  : "border-[1.5px] border-rose-300"
                : "border border-slate-200"
            )}
          >
            <div className="w-full h-full rounded-[7px] overflow-hidden bg-slate-50 flex items-center justify-center">
              {imgUrl ? (
                <img
                  src={imgUrl}
                  alt={it?.product?.name || 'Cart item'}
                  className="w-full h-full object-contain"
                />
              ) : (
                <ShoppingBag className="w-4 h-4 text-rose-600" />
              )}
            </div>
          </div>
        )
      })}

      {extraDistinct > 0 && (
        <span
          style={{ zIndex: 10 }}
          className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-slate-900 text-white text-[8.5px] font-black leading-none border-[1.2px] border-white shadow-xs"
        >
          +{extraDistinct}
        </span>
      )}
    </motion.div>
  )
}

export function CartStickyBar() {
  const items = useCartStore((s) => s.items)
  const getSubtotal = useCartStore((s) => s.getSubtotal)
  const totalItems = useCartStore((s) => s.getTotalItems())

  const toggleCart = useUIStore((s) => s.toggleCart)
  const isCartOpen = useUIStore((s) => s.isCartOpen)
  const activeVariantProduct = useUIStore((s) => s.activeVariantProduct)
  const isLocationPickerOpen = useUIStore((s) => s.isLocationPickerOpen)
  const isSearchOpen = useUIStore((s) => s.isSearchOpen)
  const isMobileMenuOpen = useUIStore((s) => s.isMobileMenuOpen)
  const pendingConflictProduct = useUIStore((s) => s.pendingConflictProduct)
  const isLocationServiceable = useUIStore((s) => s.isLocationServiceable)
  const settings = useUIStore((s) => s.settings) || {}
  const userDistanceKm = useUIStore((s) => s.userDistanceKm)
  const [isBouncing, setIsBouncing] = useState(false)
  const [mounted, setMounted] = useState(false)

  const pathname = usePathname()

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    const handleBounce = () => {
      setIsBouncing(true)
      setTimeout(() => setIsBouncing(false), 300)
    }
    window.addEventListener('cart-bounce', handleBounce)
    return () => window.removeEventListener('cart-bounce', handleBounce)
  }, [])

  const isIgnoredPage =
    !pathname ||
    pathname === '/cart' ||
    pathname.startsWith('/cart/') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/order/') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/signup') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/picker') ||
    pathname.startsWith('/cafe-kitchen') ||
    pathname.startsWith('/delivery')

  const isModalOrDrawerOpen =
    isCartOpen ||
    !!activeVariantProduct ||
    isLocationPickerOpen ||
    isSearchOpen ||
    isMobileMenuOpen ||
    !!pendingConflictProduct

  if (!mounted || !items || items.length === 0 || isModalOrDrawerOpen || isIgnoredPage) {
    return null
  }

  const subtotal = getSubtotal()

  const dynamicThreshold = (() => {
    const rawT1 = parseFloat(settings['delivery_threshold_tier1'] || settings['grocery_free_delivery_threshold'] || '149')
    const rawT2 = parseFloat(settings['delivery_threshold_tier2'] || '249')
    const rawT3 = parseFloat(settings['delivery_threshold_tier3'] || '349')

    const t1 = !isNaN(rawT1) && rawT1 > 0 ? rawT1 : 149
    const t2 = !isNaN(rawT2) && rawT2 > 0 ? rawT2 : 249
    const t3 = !isNaN(rawT3) && rawT3 > 0 ? rawT3 : 349

    if (userDistanceKm !== null && userDistanceKm !== undefined && !isNaN(Number(userDistanceKm))) {
      const dist = Number(userDistanceKm)
      if (dist <= 2.0) return t1
      if (dist <= 3.0) return t2
      return t3
    }
    return t1
  })()

  const safeThreshold = dynamicThreshold > 0 ? dynamicThreshold : 149
  const needsForFreeDelivery = Math.max(0, Math.ceil(safeThreshold - subtotal))
  const hasFreeDelivery = needsForFreeDelivery <= 0

  return (
    <motion.div
      onClick={() => {
        triggerHaptic('light')
        toggleCart()
      }}
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{
        opacity: 1,
        y: 0,
        scale: isBouncing ? 1.03 : 1,
      }}
      exit={{ opacity: 0, y: 24, scale: 0.96 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 360, damping: 26 }}
      style={{
        bottom: 'calc(66px + env(safe-area-inset-bottom, 0px))',
      }}
      className="gpu-accelerated fixed left-1/2 -translate-x-1/2 w-[92%] max-w-[410px] z-[60] md:hidden cursor-pointer select-none"
    >
      {/* Frosted White Glass Pill with 3-Layer Contour + Crimson Ambient Shadow (Flutter Parity) */}
      <div className="rounded-[22px] bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-slate-300/90 dark:border-zinc-700/90 shadow-[0_6px_20px_rgba(15,23,42,0.18),0_2px_6px_rgba(15,23,42,0.12),0_4px_16px_rgba(226,10,34,0.12)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.65)] px-2.5 py-1.5 flex items-center gap-2">
        {/* 1. 3D Fanned Mini-Card Product Deck */}
        <FannedCartProductDeck
          items={items}
          totalItemCount={totalItems}
          isFreeDelivery={hasFreeDelivery}
        />

        {/* 2. Animated Subtotal + Item Count + Free Delivery Status */}
        <div className="flex flex-col text-left min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5 leading-tight">
            <div className="relative overflow-hidden h-[20px] flex items-center">
              <AnimatePresence mode="wait">
                <motion.span
                  key={`subtotal-${Math.round(subtotal)}`}
                  initial={{ y: 8, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -8, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="text-[15px] font-black text-slate-900 dark:text-white tracking-[-0.02em] tabular-nums whitespace-nowrap"
                >
                  {formatPrice(subtotal)}
                </motion.span>
              </AnimatePresence>
            </div>
            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-zinc-400 whitespace-nowrap">
              • {totalItems} {totalItems === 1 ? 'item' : 'items'}
            </span>
          </div>

          <div className="mt-0.5 flex items-center gap-1 min-w-0">
            {!isLocationServiceable ? (
              <span className="text-[9.5px] font-bold text-[#E11D48] truncate">
                ⚠️ Outside Delivery Zone
              </span>
            ) : hasFreeDelivery ? (
              <span className="inline-flex items-center gap-1 text-[9.5px] font-extrabold text-[#16A34A] dark:text-emerald-400 truncate">
                <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                Free Delivery Unlocked
              </span>
            ) : (
              <span className="text-[9.5px] font-bold text-[#E20A22] dark:text-rose-400 truncate">
                Add ₹{needsForFreeDelivery} for FREE Delivery
              </span>
            )}
          </div>
        </div>

        {/* 3. Crimson Gradient View Cart CTA */}
        <motion.button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            triggerHaptic('medium')
            toggleCart()
          }}
          whileTap={{ scale: 0.94 }}
          className="px-3 py-2 rounded-[14px] bg-gradient-to-br from-[#E20A22] to-[#B30013] border border-white/30 shadow-[0_3px_10px_rgba(226,10,34,0.36)] text-white flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <span className="text-[11.5px] font-black tracking-[0.01em] whitespace-nowrap">
            View Cart
          </span>
          <span className="w-[15px] h-[15px] rounded-full bg-white/25 flex items-center justify-center">
            <ArrowRight className="w-2.5 h-2.5 text-white stroke-[3]" />
          </span>
        </motion.button>
      </div>
    </motion.div>
  )
}
