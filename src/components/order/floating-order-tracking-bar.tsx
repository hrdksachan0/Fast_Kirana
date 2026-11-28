'use client'

import { apiUrl } from '@/lib/api-url'
import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronRight } from 'lucide-react'
import { useCartStore } from '@/stores/cart-store'
import { useUIStore } from '@/stores/ui-store'
import { supabase } from '@/lib/supabase-client'
import { triggerHaptic } from '@/lib/haptic'

interface ActiveOrder {
  id: string
  readableId?: string | null
  status: string
  total: number
  createdAt: string
  shopName?: string | null
}

const ACTIVE_EXCLUDED = new Set(['DELIVERED', 'CANCELLED'])

function getOrderProgress(status: string): number {
  switch (status.toUpperCase()) {
    case 'ADMIN_PENDING':
    case 'PENDING':
      return 22
    case 'CONFIRMED':
      return 48
    case 'PACKED':
      return 74
    case 'SHIPPED':
    case 'OUT_FOR_DELIVERY':
      return 92
    case 'DELIVERED':
      return 100
    default:
      return 25
  }
}

function getOrderVisuals(status: string) {
  const s = status.toUpperCase()
  if (s === 'SHIPPED' || s === 'OUT_FOR_DELIVERY') {
    return {
      label: 'On the way',
      subtitle: 'Delivery partner on the way',
      emoji: '🛵',
      dotColor: '#0284C7',
      pillClass: 'bg-[#F0F9FF] dark:bg-sky-950/60 border-[#BAE6FD] dark:border-sky-800 text-[#0369A1] dark:text-sky-300',
      iconClass: 'from-[#E0F2FE] to-[#BAE6FD] dark:from-sky-950 dark:to-sky-900 border-[#7DD3FC] dark:border-sky-700',
      glow: 'rgba(2,132,199,0.14)',
    }
  }
  if (s === 'PACKED') {
    return {
      label: 'Packed',
      subtitle: 'Order packed & awaiting pickup',
      emoji: '📦',
      dotColor: '#D97706',
      pillClass: 'bg-[#FFFBEB] dark:bg-amber-950/60 border-[#FDE68A] dark:border-amber-800 text-[#B45309] dark:text-amber-300',
      iconClass: 'from-[#FEF3C7] to-[#FDE68A] dark:from-amber-950 dark:to-amber-900 border-[#FCD34D] dark:border-amber-700',
      glow: 'rgba(217,119,6,0.14)',
    }
  }
  if (s === 'CONFIRMED') {
    return {
      label: 'Preparing',
      subtitle: 'Order confirmed • Preparing',
      emoji: '⚡',
      dotColor: '#16A34A',
      pillClass: 'bg-[#F0FDF4] dark:bg-emerald-950/60 border-[#BBF7D0] dark:border-emerald-800 text-[#15803D] dark:text-emerald-300',
      iconClass: 'from-[#DCFCE7] to-[#BBF7D0] dark:from-emerald-950 dark:to-emerald-900 border-[#86EFAC] dark:border-emerald-700',
      glow: 'rgba(22,163,74,0.14)',
    }
  }
  return {
    label: s === 'ADMIN_PENDING' ? 'Verifying' : 'Confirming',
    subtitle: s === 'ADMIN_PENDING' ? 'Verifying order details' : 'Order received • Confirming',
    emoji: '⏳',
    dotColor: '#EA580C',
    pillClass: 'bg-[#FFF7ED] dark:bg-orange-950/60 border-[#FED7AA] dark:border-orange-800 text-[#C2410C] dark:text-orange-300',
    iconClass: 'from-[#FFEDD5] to-[#FED7AA] dark:from-orange-950 dark:to-orange-900 border-[#FDBA74] dark:border-orange-700',
    glow: 'rgba(234,88,12,0.14)',
  }
}

function formatShortOrderId(order: ActiveOrder): string {
  let cleanId =
    order.readableId && order.readableId.trim().length > 0
      ? order.readableId.trim()
      : order.id.length > 6
      ? order.id.slice(-6).toUpperCase()
      : order.id
  if (cleanId.startsWith('FK-') && cleanId.length > 8) {
    cleanId = cleanId.slice(-4)
  }
  return cleanId.startsWith('#') ? cleanId : `#${cleanId}`
}

export function FloatingOrderTrackingBar() {
  const pathname = usePathname()
  const { status: authStatus } = useSession()
  const [activeOrder, setActiveOrder] = useState<ActiveOrder | null>(null)
  const [mounted, setMounted] = useState(false)

  const hasCartItems = useCartStore((s) => (s?.items?.length || 0) > 0)
  const isCartOpen = useUIStore((s) => s.isCartOpen)
  const isSearchOpen = useUIStore((s) => s.isSearchOpen)
  const isLocationPickerOpen = useUIStore((s) => s.isLocationPickerOpen)
  const activeVariantProduct = useUIStore((s) => s.activeVariantProduct)

  useEffect(() => {
    setMounted(true)
  }, [])

  const fetchActiveOrder = useCallback(async () => {
    if (authStatus !== 'authenticated') {
      setActiveOrder(null)
      return
    }
    try {
      const res = await fetch(`${apiUrl()}/api/orders`, { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      const list: ActiveOrder[] = Array.isArray(data) ? data : Array.isArray(data?.orders) ? data.orders : []
      const live = list.find((o) => o?.status && !ACTIVE_EXCLUDED.has(o.status.toUpperCase()))
      setActiveOrder(live || null)
    } catch {
      // Silent fail — never interrupt browsing
    }
  }, [authStatus])

  // Initial fetch when authenticated
  useEffect(() => {
    fetchActiveOrder()
  }, [fetchActiveOrder])

  // Supabase Realtime instant sync + calm 20s fallback poll when an active order exists
  useEffect(() => {
    if (authStatus !== 'authenticated' || !activeOrder?.id) return

    const orderId = activeOrder.id
    const channel = supabase
      .channel(`floating-track-${orderId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'Order', filter: `id=eq.${orderId}` },
        (payload) => {
          const nextStatus = String((payload.new as any)?.status || '').toUpperCase()
          if (!nextStatus) return
          if (ACTIVE_EXCLUDED.has(nextStatus)) {
            fetchActiveOrder()
          } else {
            setActiveOrder((prev) => (prev ? { ...prev, status: nextStatus } : null))
          }
        }
      )
      .subscribe()

    const pollInterval = setInterval(async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const res = await fetch(`${apiUrl()}/api/orders/${orderId}`, { cache: 'no-store' })
        if (!res.ok) return
        const data = await res.json()
        const nextStatus = String(data?.status || '').toUpperCase()
        if (!nextStatus) return
        if (ACTIVE_EXCLUDED.has(nextStatus)) {
          fetchActiveOrder()
        } else if (nextStatus !== activeOrder.status.toUpperCase()) {
          setActiveOrder((prev) => (prev ? { ...prev, status: nextStatus } : null))
        }
      } catch {}
    }, 20000)

    return () => {
      clearInterval(pollInterval)
      supabase.removeChannel(channel)
    }
  }, [authStatus, activeOrder?.id, activeOrder?.status, fetchActiveOrder])

  const isIgnoredPage =
    !pathname ||
    pathname.startsWith('/order/') ||
    pathname.startsWith('/checkout') ||
    pathname === '/cart' ||
    pathname.startsWith('/cart/') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/signup') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/picker') ||
    pathname.startsWith('/delivery') ||
    pathname.startsWith('/cafe-kitchen') ||
    pathname.startsWith('/restaurant-kitchen')

  const isOverlayOpen = isCartOpen || isSearchOpen || isLocationPickerOpen || !!activeVariantProduct

  if (!mounted || !activeOrder || isIgnoredPage || isOverlayOpen) {
    return null
  }

  const visuals = getOrderVisuals(activeOrder.status)
  const progress = getOrderProgress(activeOrder.status)
  const shortId = formatShortOrderId(activeOrder)

  // Stack cleanly above the 3D Fanned Cart Bar on mobile, or dock cleanly at bottom-right on desktop
  const mobileBottom = hasCartItems
    ? 'calc(130px + env(safe-area-inset-bottom, 0px))'
    : 'calc(66px + env(safe-area-inset-bottom, 0px))'

  return (
    <AnimatePresence>
      <motion.div
        key={`live-track-${activeOrder.id}`}
        initial={{ opacity: 0, y: 16, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        style={{ ['--track-bottom' as any]: mobileBottom }}
        className="fixed left-1/2 -translate-x-1/2 bottom-[var(--track-bottom)] w-[92%] max-w-[420px] md:left-auto md:translate-x-0 md:right-6 md:bottom-6 md:w-[370px] z-[55] select-none"
      >
        <Link
          href={`/order/${activeOrder.id}/track`}
          prefetch={false}
          onClick={() => triggerHaptic('light')}
          className="block group"
        >
          <div
            style={{
              boxShadow: `0 8px 22px rgba(15,23,42,0.16), 0 2px 8px rgba(15,23,42,0.08), 0 4px 16px ${visuals.glow}`,
            }}
            className="relative overflow-hidden rounded-[18px] bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-slate-200 dark:border-zinc-700/90 transition-transform duration-200 active:scale-[0.98] hover:-translate-y-0.5"
          >
            {/* Top 2.5px Live Micro-Progress Bar */}
            <div className="w-full h-[2.5px] bg-slate-100 dark:bg-zinc-800 overflow-hidden">
              <motion.div
                initial={false}
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.6, ease: 'easeOut' }}
                style={{ backgroundColor: visuals.dotColor }}
                className="h-full rounded-r-full"
              />
            </div>

            <div className="px-2.5 py-2 flex items-center gap-2.5">
              {/* 1. Status Emoji Badge */}
              <div
                className={`w-[36px] h-[36px] rounded-[11px] bg-gradient-to-br ${visuals.iconClass} border flex items-center justify-center shrink-0 text-[17px]`}
              >
                {visuals.emoji}
              </div>

              {/* 2. Order ID + Pulsing Status Pill + Subtitle */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                    {shortId}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-[2px] rounded-[6px] border text-[9.5px] font-extrabold leading-none ${visuals.pillClass}`}
                  >
                    <span className="relative flex h-1.5 w-1.5">
                      <span
                        className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
                        style={{ backgroundColor: visuals.dotColor }}
                      />
                      <span
                        className="relative inline-flex rounded-full h-1.5 w-1.5"
                        style={{ backgroundColor: visuals.dotColor }}
                      />
                    </span>
                    {visuals.label}
                  </span>
                </div>
                <p className="text-[10.5px] font-semibold text-slate-500 dark:text-zinc-400 truncate mt-0.5 leading-tight">
                  {visuals.subtitle}
                </p>
              </div>

              {/* 3. Track CTA Pill */}
              <div className="px-2.5 py-1.5 rounded-[12px] bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[10.5px] font-black flex items-center gap-0.5 shrink-0 group-hover:bg-[#E20A22] group-hover:text-white transition-colors">
                <span>Track</span>
                <ChevronRight className="w-3 h-3 stroke-[3]" />
              </div>
            </div>
          </div>
        </Link>
      </motion.div>
    </AnimatePresence>
  )
}
