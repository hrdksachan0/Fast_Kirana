'use client';
import { apiUrl } from '@/lib/api-url';

import React from 'react'
import { useSession } from 'next-auth/react'
import { Search, Plus, Loader2, MessageSquare, Share2, SlidersHorizontal, X } from 'lucide-react'
import { toast } from 'sonner'
import { formatPrice, formatAddress } from '@/lib/utils'
import { printKOTReceipt, printCustomerInvoice } from '@/lib/kot-print'
import { supabase } from '@/lib/supabase-client'
import { RecordRefundModal } from '@/components/admin/record-refund-modal'
import { MobileOrderCard } from '@/components/admin/dashboard/mobile-order-card'
import { RiderGpsBadge, getRiderGpsFreshness } from '@/components/admin/dashboard/rider-gps-badge'
import { formatOrderTime, formatDate } from '@/lib/date-helpers'
import { detectOrderRoute, DELIVERY_ROUTES, DeliveryRouteKey, setRouteInNotes } from '@/lib/route-detector'

export interface OrdersTabProps {
  storeId?: string | null
  orders: any[]
  orderCounts: Record<string, number>
  orderStatusFilter: string
  setOrderStatusFilter: (filter: string) => void
  orderSearchQuery: string
  setOrderSearchQuery: (query: string) => void
  orderShopFilter: string
  setOrderShopFilter: (shop: any) => void
  orderMethodFilter: string
  setOrderMethodFilter: (method: any) => void
  ordersSubTab: 'active' | 'history'
  setOrdersSubTab: (tab: 'active' | 'history') => void
  updatingOrderId: string | null
  onUpdateOrderStatus: (id: string, status: string) => void
  onDeleteOrder?: (id: string) => void
  onOpenOrderModal: (order: any) => void
  onOpenCreateOrderModal: () => void
  onNavigateToUsersTab?: () => void
  livePendingOrders?: any[]
}

export function OrdersTab({
  storeId,
  orders,
  orderCounts,
  orderStatusFilter,
  setOrderStatusFilter,
  orderSearchQuery,
  setOrderSearchQuery,
  orderShopFilter,
  setOrderShopFilter,
  orderMethodFilter,
  setOrderMethodFilter,
  ordersSubTab,
  setOrdersSubTab,
  updatingOrderId,
  onUpdateOrderStatus,
  onOpenOrderModal,
  onOpenCreateOrderModal,
  onNavigateToUsersTab,
  livePendingOrders = [],
}: OrdersTabProps) {
  const { data: session } = useSession()
  const authHeaders = React.useMemo(() => ({
    ...(session?.user?.id ? { 'x-user-id': session.user.id } : {}),
    ...((session?.user as any)?.role ? { 'x-user-role': (session?.user as any).role } : { 'x-user-role': 'ADMIN' }),
    ...(session?.user?.email ? { 'x-user-email': session.user.email } : {}),
    ...((session?.user as any)?.phone ? { 'x-user-phone': (session?.user as any).phone } : {}),
  }), [session])

  const [storeRiders, setStoreRiders] = React.useState<any[]>([])
  const [assigningRiderOrderId, setAssigningRiderOrderId] = React.useState<string | null>(null)
  const [orderRouteFilter, setOrderRouteFilter] = React.useState<DeliveryRouteKey>('ALL')
  const [showOrderFilters, setShowOrderFilters] = React.useState(false)

  const fetchRiders = React.useCallback(async () => {
    try {
      const storeParam = storeId && storeId !== 'all' ? `?storeId=${encodeURIComponent(storeId)}` : ''
      const res = await fetch(`${apiUrl()}/api/admin/riders${storeParam}`)
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data.riders)) {
          setStoreRiders(data.riders)
        }
      }
    } catch (e) {
      console.warn('Failed to load store riders:', e)
    }
  }, [storeId])

  React.useEffect(() => {
    fetchRiders()
    const interval = setInterval(fetchRiders, 15000)
    return () => clearInterval(interval)
  }, [fetchRiders])

  const handleAssignRider = async (order: any, riderId: string) => {
    setAssigningRiderOrderId(order.id)
    try {
      const selectedRider = storeRiders.find((r) => r.id === riderId)
      const riderName = selectedRider?.name || 'Rider'

      // If unpicked (ADMIN_PENDING / PENDING / CONFIRMED / PROCESSING), mark PACKED so rider sees Ready for Pickup.
      // If already PACKED or SHIPPED, preserve the status!
      const targetStatus = riderId
        ? (order.status === 'SHIPPED' ? 'SHIPPED' : (['ADMIN_PENDING', 'PENDING', 'CONFIRMED', 'PROCESSING'].includes(order.status) ? 'PACKED' : order.status))
        : order.status

      // If combined order, update all sub-orders simultaneously
      const targetIds = order.isCombined && order.subOrders?.length > 0
        ? order.subOrders.map((s: any) => s.id)
        : [order.id]

      const responses = await Promise.all(
        targetIds.map((tid: string) =>
          fetch(`${apiUrl()}/api/orders/${tid}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({
              deliveryUserId: riderId || null,
              status: targetStatus,
            }),
          })
        )
      )
      const res = responses[0]

      if (res.ok) {
        order.deliveryUserId = riderId || null
        order.status = targetStatus
        if (selectedRider) {
          order.deliveryUser = { name: selectedRider.name, phone: selectedRider.phone }
        } else {
          order.deliveryUser = null
        }
        if (order.subOrders) {
          order.subOrders.forEach((s: any) => {
            s.deliveryUserId = riderId || null
            s.status = targetStatus
          })
        }
        onUpdateOrderStatus(order.id, targetStatus)
        fetchRiders()
        toast.success(
          riderId
            ? `🛵 ${riderName} assigned to Order #${order.readableId || order.id.slice(0, 8)} (${targetStatus === 'SHIPPED' ? 'Out for Delivery' : 'Ready for Pickup'})!`
            : `Order #${order.readableId || order.id.slice(0, 8)} unassigned.`
        )
      } else {
        const err = await res.json().catch(() => ({}))
        toast.error(err.error || 'Failed to assign rider')
      }
    } catch (_) {
      toast.error('Network error assigning rider')
    } finally {
      setAssigningRiderOrderId(null)
    }
  }

  const [cancelConfirmOrder, setCancelConfirmOrder] = React.useState<any | null>(null)
  const [refundOrder, setRefundOrder] = React.useState<any | null>(null)
  const [shareSelectOrder, setShareSelectOrder] = React.useState<any | null>(null)
  const [updatingPaymentId, setUpdatingPaymentId] = React.useState<string | null>(null)
  const [syncingOrderId, setSyncingOrderId] = React.useState<string | null>(null)
  const [updatingRouteOrderId, setUpdatingRouteOrderId] = React.useState<string | null>(null)
  const [, setForceRender] = React.useState(0)

  const handleUpdateOrderRoute = async (order: any, routeKey: DeliveryRouteKey, e?: React.MouseEvent | React.ChangeEvent) => {
    if (e && 'stopPropagation' in e) e.stopPropagation()
    setUpdatingRouteOrderId(order.id)
    try {
      const targetIds = order.isCombined && order.subOrders?.length > 0
        ? order.subOrders.map((s: any) => s.id)
        : [order.id]

      const newNotes = setRouteInNotes(order.notes, routeKey)

      const responses = await Promise.all(
        targetIds.map((tid: string) =>
          fetch(`${apiUrl()}/api/orders/${tid}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({
              deliveryRoute: routeKey,
              notes: newNotes,
            }),
          })
        )
      )
      const res = responses[0]

      if (res && res.ok) {
        order.notes = newNotes
        order.deliveryRoute = routeKey
        if (order.subOrders) {
          order.subOrders.forEach((s: any) => {
            s.notes = newNotes
            s.deliveryRoute = routeKey
          })
        }
        setForceRender((c) => c + 1)
        const routeObj = routeKey !== 'ALL' ? (DELIVERY_ROUTES as any)[routeKey] : null
        toast.success(`📍 Route changed to ${routeObj?.emoji || ''} ${routeObj?.name || routeKey}!`)
      } else {
        const err = await res.json().catch(() => ({}))
        toast.error(err.error || 'Failed to update delivery route')
      }
    } catch (_) {
      toast.error('Network error updating route')
    } finally {
      setUpdatingRouteOrderId(null)
    }
  }

  const handleSyncCashfreePayment = async (order: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setSyncingOrderId(order.id)
    try {
      const res = await fetch(`${apiUrl()}/api/payment/cashfree/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        order.paymentStatus = 'PAID'
        order.paymentMethod = 'UPI'
        if (order.subOrders) {
          order.subOrders.forEach((s: any) => {
            s.paymentStatus = 'PAID'
            s.paymentMethod = 'UPI'
          })
        }
        toast.success(`Order #${order.readableId || order.id.slice(0, 8)} payment verified as PAID via Cashfree! ✅`)
        onUpdateOrderStatus(order.id, order.status)
      } else {
        toast.error(data.error || `No captured payment found on Cashfree for Order #${order.readableId || order.id.slice(0, 8)}`)
      }
    } catch (err: any) {
      toast.error('Failed to verify Cashfree payment')
    } finally {
      setSyncingOrderId(null)
    }
  }
  const [printedKotIds, setPrintedKotIds] = React.useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set()
    try {
      const stored = localStorage.getItem('fastkirana_printed_kot_ids')
      return stored ? new Set(JSON.parse(stored)) : new Set()
    } catch {
      return new Set()
    }
  })
  const [printedKotBy, setPrintedKotBy] = React.useState<Record<string, string>>({})
  const [sendingKotIds, setSendingKotIds] = React.useState<Set<string>>(new Set())

  // Sync KOT printed status & admin name from DB orders across all admin devices
  React.useEffect(() => {
    if (!Array.isArray(orders)) return
    const dbIds: string[] = []
    const dbBy: Record<string, string> = {}
    for (const o of orders) {
      if (o?.kotPrinted) {
        dbIds.push(o.id)
        if (o.kotPrintedBy) dbBy[o.id] = o.kotPrintedBy
      }
      if (Array.isArray(o?.subOrders)) {
        for (const s of o.subOrders) {
          if (s?.kotPrinted) {
            dbIds.push(s.id)
            dbIds.push(o.id)
            if (s.kotPrintedBy) {
              dbBy[s.id] = s.kotPrintedBy
              dbBy[o.id] = s.kotPrintedBy
            }
          }
        }
      }
    }
    if (dbIds.length > 0) {
      setPrintedKotIds((prev) => {
        let changed = false
        const next = new Set(prev)
        for (const id of dbIds) {
          if (!next.has(id)) { next.add(id); changed = true }
        }
        return changed ? next : prev
      })
    }
    if (Object.keys(dbBy).length > 0) {
      setPrintedKotBy((prev) => ({ ...prev, ...dbBy }))
    }
  }, [orders])

  const markOrderKotPrinted = React.useCallback((orderId: string, byName?: string) => {
    if (byName) setPrintedKotBy((prev) => ({ ...prev, [orderId]: byName }))
    setPrintedKotIds((prev) => {
      const next = new Set(prev).add(orderId)
      try {
        localStorage.setItem('fastkirana_printed_kot_ids', JSON.stringify(Array.from(next)))
      } catch {}
      return next
    })
  }, [])

  const handleTogglePaymentStatus = async (order: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    const targetStatus = order.paymentStatus === 'PAID' ? 'PENDING' : 'PAID'
    const targetMethod = targetStatus === 'PAID' ? 'UPI' : 'COD'
    setUpdatingPaymentId(order.id)
    try {
      const targetIds = order.isCombined && order.subOrders?.length > 0
        ? order.subOrders.map((s: any) => s.id)
        : [order.id]

      await Promise.all(
        targetIds.map((tid: string) =>
          fetch(`${apiUrl()}/api/orders/${tid}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ paymentStatus: targetStatus, paymentMethod: targetMethod }),
          })
        )
      )

      order.paymentStatus = targetStatus
      order.paymentMethod = targetMethod
      if (order.subOrders) {
        order.subOrders.forEach((s: any) => {
          s.paymentStatus = targetStatus
          s.paymentMethod = targetMethod
        })
      }
      toast.success(`Order #${order.readableId || order.id.slice(0, 8)} payment updated to ${targetStatus}!`)
      onUpdateOrderStatus(order.id, order.status)
    } catch (_) {
      toast.error('Network error updating payment status')
    } finally {
      setUpdatingPaymentId(null)
    }
  }

  const handleConvertToCOD = async (order: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setUpdatingPaymentId(order.id)
    try {
      const targetIds = order.isCombined && order.subOrders?.length > 0
        ? order.subOrders.map((s: any) => s.id)
        : [order.id]

      await Promise.all(
        targetIds.map((tid: string) =>
          fetch(`${apiUrl()}/api/orders/${tid}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ paymentMethod: 'COD', paymentStatus: 'PENDING', status: 'CONFIRMED' }),
          })
        )
      )

      order.paymentMethod = 'COD'
      order.paymentStatus = 'PENDING'
      order.status = 'CONFIRMED'
      if (order.subOrders) {
        order.subOrders.forEach((s: any) => {
          s.paymentMethod = 'COD'
          s.paymentStatus = 'PENDING'
          s.status = 'CONFIRMED'
        })
      }
      toast.success(`Order #${order.readableId || order.id.slice(0, 8)} converted to COD & Confirmed!`)
      onUpdateOrderStatus(order.id, 'CONFIRMED')
    } catch (_) {
      toast.error('Network error converting to COD')
    } finally {
      setUpdatingPaymentId(null)
    }
  }

  const handleSendWhatsAppReminder = (order: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    const cleanPhone = (order.userPhone || '').replace(/\D/g, '').slice(-10)
    if (!cleanPhone) {
      toast.error('No customer phone number available')
      return
    }
    const cleanDisplayId = `#${String(order.readableId || order.id.slice(0, 8)).replace('#', '').trim()}`
    const paymentUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://fastkirana.in'}/order/${order.id}/track`
    const message = `Namaste ${order.userName || 'Customer'} ji, aapka FastMinute order ${cleanDisplayId} (₹${Number(order.total).toFixed(0)}) payment ke liye pending hai.\n\nAap is link se online pay kar sakte hain ya status track kar sakte hain:\n${paymentUrl}\n\nFastMinute se judne ke liye dhanyawad!`
    const waUrl = `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(message)}`
    window.open(waUrl, '_blank')
  }

  const handleStatusSelectChange = (order: any, newStatus: string) => {
    if (newStatus === 'CANCELLED') {
      setCancelConfirmOrder(order)
    } else {
      if (order.isCombined && order.subOrders && order.subOrders.length > 0) {
        order.subOrders.forEach((s: any) => onUpdateOrderStatus(s.id, newStatus))
      } else {
        onUpdateOrderStatus(order.id, newStatus)
      }
    }
  }

  // Helper to consolidate multi-outlet sub-orders sharing combinedId into a single master row
  const consolidateOrders = React.useCallback((orderList: any[]) => {
    const combinedMap = new Map<string, any[]>()

    orderList.forEach(o => {
      if (o.combinedId) {
        if (!combinedMap.has(o.combinedId)) {
          combinedMap.set(o.combinedId, [])
        }
        combinedMap.get(o.combinedId)!.push(o)
      }
    })

    const consolidated: any[] = []
    const processedCombined = new Set<string>()

    orderList.forEach(o => {
      if (o.combinedId) {
        if (!processedCombined.has(o.combinedId)) {
          processedCombined.add(o.combinedId)
          const group = combinedMap.get(o.combinedId) || [o]

          if (group.length > 1) {
            // Sort: Grocery first, then Restaurant
            group.sort((a, b) => (a.readableId?.endsWith('-G') ? -1 : 1))
            const primary = group[0]
            const restSub = group.find(s => s.orderType === 'RESTAURANT' || s.restaurantId)
            const grocSub = group.find(s => s.orderType === 'GROCERY' || !s.restaurantId)

            const baseId = primary.readableId ? primary.readableId.replace(/-[GR]$/, '') : primary.id.slice(0, 8)
            const combinedTotal = group.reduce((sum, item) => sum + (item.total || 0), 0)
            const allItems = group.flatMap(s => s.items || [])

            const isAllDelivered = group.every(s => s.status === 'DELIVERED')
            const isAnyAdminPending = group.some(s => s.status === 'ADMIN_PENDING')
            const isAnyPending = group.some(s => s.status === 'PENDING')
            const isAnyConfirmed = group.some(s => s.status === 'CONFIRMED')
            const isAllPacked = group.every(s => s.status === 'PACKED' || s.status === 'SHIPPED' || s.status === 'DELIVERED')
            const isAllShipped = group.every(s => s.status === 'SHIPPED' || s.status === 'DELIVERED')

            const consStatus = isAllDelivered
              ? 'DELIVERED'
              : isAnyAdminPending
              ? 'ADMIN_PENDING'
              : isAnyPending
              ? 'PENDING'
              : isAnyConfirmed
              ? 'CONFIRMED'
              : isAllShipped
              ? 'SHIPPED'
              : isAllPacked
              ? 'PACKED'
              : primary.status

            const isAllPaid = group.every(s => (s.paymentStatus || '').toUpperCase() === 'PAID')
            const isAnyPaid = group.some(s => (s.paymentStatus || '').toUpperCase() === 'PAID')
            const isAllCod = group.every(s => (s.paymentMethod || '').toUpperCase() === 'COD')
            const primaryPaymentMethod = group.find(s => s.paymentMethod && s.paymentMethod !== 'COD')?.paymentMethod || primary.paymentMethod || 'COD'

            const consPaymentStatus = isAllPaid 
              ? 'PAID' 
              : isAnyPaid 
              ? 'PARTIALLY_PAID' 
              : (primary.paymentStatus || 'PENDING')

            const consPaymentMethod = isAllCod ? 'COD' : primaryPaymentMethod

            const masterOrder = {
              ...primary,
              readableId: baseId,
              isCombined: true,
              total: combinedTotal,
              status: consStatus,
              paymentStatus: consPaymentStatus,
              paymentMethod: consPaymentMethod,
              items: allItems,
              shopName: restSub
                ? `Dark Store + ${restSub.restaurantName || restSub.shopName || 'Restaurant'}`
                : (primary.shopName || 'FastKirana Dark Store'),
              subOrders: group.map(s => {
                const isRestaurant = s.orderType === 'RESTAURANT' || !!s.restaurantId || (s.readableId && s.readableId.endsWith('-R'))
                return {
                  ...s,
                  type: isRestaurant ? 'RESTAURANT' : 'GROCERY',
                  shopName: isRestaurant
                    ? (s.restaurantName || s.shopName || 'Restaurant')
                    : 'FastMinute Dark Store',
                }
              }),
              restaurantId: restSub?.restaurantId || null,
              restaurantName: restSub?.restaurantName || restSub?.shopName || null,
            }
            consolidated.push(masterOrder)
          } else {
            consolidated.push(o)
          }
        }
      } else {
        consolidated.push(o)
      }
    })

    return consolidated
  }, [])

  // Split orders into Active Processing Queue vs Past History
  const activeStatuses = ['ADMIN_PENDING', 'PENDING', 'CONFIRMED', 'PACKED', 'SHIPPED']
  const historyStatuses = ['DELIVERED', 'CANCELLED']

  const rawActiveList = React.useMemo(() => {
    const list = (Array.isArray(orders) ? orders : []).filter((o) => activeStatuses.includes(o.status))
    return consolidateOrders(list)
  }, [orders, consolidateOrders])

  const rawHistoryList = React.useMemo(() => {
    const list = (Array.isArray(orders) ? orders : []).filter((o) => historyStatuses.includes(o.status))
    return consolidateOrders(list)
  }, [orders, consolidateOrders])

  const totalActiveQueueCount = (orderCounts?.ADMIN_PENDING || 0) + (orderCounts?.PENDING || 0) + (orderCounts?.PAYMENT_PENDING || 0) + (orderCounts?.CONFIRMED || 0) + (orderCounts?.PACKED || 0) + (orderCounts?.SHIPPED || 0)
  const totalHistoryCount = (orderCounts?.DELIVERED || 0) + (orderCounts?.CANCELLED || 0)

  const getOrderMethod = (o: any) => {
    const method = (o.deliveryMethod || '').toUpperCase()
    if (method === 'RETAIL') return 'RETAIL'
    if (method === 'SELF_PICKUP' || method === 'PICKUP' || o.isSelfPickup === true) return 'SELF_PICKUP'
    return 'DELIVERY'
  }

  const isOrderPickup = (o: any) => {
    return getOrderMethod(o) === 'SELF_PICKUP'
  }

  const sendRemotePrintKOT = async (o: any) => {
    const targetOrder = o.subOrders?.find((s: any) => s.type === 'RESTAURANT') || o
    if (sendingKotIds.has(targetOrder.id) || sendingKotIds.has(o.id)) {
      return
    }

    const alreadyPrinted = Boolean(
      printedKotIds.has(o.id) ||
      printedKotIds.has(targetOrder.id) ||
      o.kotPrinted ||
      targetOrder.kotPrinted
    )
    if (alreadyPrinted && typeof window !== 'undefined') {
      const byName = printedKotBy[o.id] || printedKotBy[targetOrder.id] || o.kotPrintedBy || targetOrder.kotPrintedBy || 'another admin'
      const ok = window.confirm(`KOT already printed by ${byName}. Reprint duplicate KOT?`)
      if (!ok) return
    }

    setSendingKotIds((prev) => new Set(prev).add(targetOrder.id).add(o.id))
    markOrderKotPrinted(targetOrder.id)
    if (o.id !== targetOrder.id) markOrderKotPrinted(o.id)

    // Send KOT remotely to restaurant kitchen POS printer only (no local popup)
    const toastId = toast.loading(`Sending KOT to Kitchen (Order #${targetOrder.readableId || targetOrder.id.slice(0, 8)})...`)

    // Strategy: Call server-side /api/kot-broadcast first as the single authoritative gateway.
    // This avoids double broadcast on Supabase client and ensures single print execution.
    try {
      const targetItems = (Array.isArray(targetOrder.items) && targetOrder.items.length > 0)
        ? targetOrder.items
        : (targetOrder.restaurantItems && targetOrder.restaurantItems.length > 0)
        ? targetOrder.restaurantItems
        : (targetOrder.subOrders?.find((s: any) => s.type === 'RESTAURANT')?.items) || []
      const customerName = targetOrder.userName || targetOrder.user?.name || targetOrder.customerName || 'Customer'

      const res = await fetch(`${apiUrl()}/api/kot-broadcast`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          orderId: targetOrder.id,
          readableId: targetOrder.readableId,
          restaurantId: targetOrder.restaurantId || null,
          customerName,
          items: targetItems,
          deliveryMethod: targetOrder.deliveryMethod || 'DELIVERY',
          notes: targetOrder.notes || null,
          shopName: targetOrder.shopName || targetOrder.restaurantName || 'Kitchen',
          printedAt: new Date().toISOString(),
          kotText: 'FASTMINUTE KOT',
          manual: true,
          source: 'orders_tab',
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (res.ok && !data.ignored) {
        toast.dismiss(toastId)
        toast.success(`KOT Sent to Kitchen ✓ 📲`)
      } else {
        throw new Error(data.reason || 'Server broadcast failed, falling back to direct broadcast')
      }
    } catch (err) {
      // Fallback to direct channel if API fails
      const chNames = ['restaurant-orders-live']
      if (targetOrder.restaurantId) {
        chNames.push(`restaurant-orders-${targetOrder.restaurantId}`)
      }
      // Also insert into persistent queue if direct fallback is used
      try {
        await supabase.from('kitchen_kot_queue').insert({
          order_id: targetOrder.id,
          readable_id: targetOrder.readableId || targetOrder.id,
          restaurant_id: targetOrder.restaurantId || null,
          payload: {
            orderId: targetOrder.id,
            readableId: targetOrder.readableId,
            restaurantId: targetOrder.restaurantId || null,
            customerName: targetOrder.userName || targetOrder.user?.name || targetOrder.customerName || 'Customer',
            items: (Array.isArray(targetOrder.items) && targetOrder.items.length > 0)
              ? targetOrder.items
              : (targetOrder.restaurantItems && targetOrder.restaurantItems.length > 0)
              ? targetOrder.restaurantItems
              : (targetOrder.subOrders?.find((s: any) => s.type === 'RESTAURANT')?.items) || [],
            deliveryMethod: targetOrder.deliveryMethod || 'DELIVERY',
            notes: targetOrder.notes || null,
            shopName: targetOrder.shopName || targetOrder.restaurantName || 'Kitchen',
            printedAt: new Date().toISOString(),
            kotText: 'FASTMINUTE KOT',
            manual: true,
            source: 'orders_tab_fallback',
          },
          status: 'PENDING',
          created_at: new Date().toISOString(),
        })
      } catch (_) {}

      for (const chName of chNames) {
        let channel: ReturnType<typeof supabase.channel> | null = null
        try {
          channel = supabase.channel(chName, {
            config: { broadcast: { self: false } },
          })
          await new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('Subscribe timeout')), 4000)
            channel!.subscribe((status) => {
              if (status === 'SUBSCRIBED') {
                clearTimeout(timeout)
                resolve()
              } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                clearTimeout(timeout)
                reject(new Error(`Channel ${status}`))
              }
            })
          })

          const targetItems = (Array.isArray(targetOrder.items) && targetOrder.items.length > 0)
            ? targetOrder.items
            : (targetOrder.restaurantItems && targetOrder.restaurantItems.length > 0)
            ? targetOrder.restaurantItems
            : (targetOrder.subOrders?.find((s: any) => s.type === 'RESTAURANT')?.items) || []
          const customerName = targetOrder.userName || targetOrder.user?.name || targetOrder.customerName || 'Customer'

          await channel.send({
            type: 'broadcast',
            event: 'reprint-kot',
            payload: {
              orderId: targetOrder.id,
              readableId: targetOrder.readableId,
              restaurantId: targetOrder.restaurantId || null,
              customerName,
              items: targetItems,
              deliveryMethod: targetOrder.deliveryMethod || 'DELIVERY',
              notes: targetOrder.notes || null,
              shopName: targetOrder.shopName || targetOrder.restaurantName || 'Kitchen',
              printedAt: new Date().toISOString(),
              kotText: 'FASTMINUTE KOT',
              manual: true,
              source: 'orders_tab_fallback',
            }
          })

          setTimeout(() => {
            try { if (channel) supabase.removeChannel(channel) } catch (_) {}
          }, 2000)
        } catch (directErr) {
          try { if (channel) supabase.removeChannel(channel) } catch (_) {}
        }
      }

      toast.dismiss(toastId)
      toast.success(`KOT Sent to Kitchen ✓ 📲`)
    } finally {
      // Cooldown of 10 seconds before re-enabling click to prevent multi-tap
      setTimeout(() => {
        setSendingKotIds((prev) => {
          const next = new Set(prev)
          next.delete(targetOrder.id)
          next.delete(o.id)
          return next
        })
      }, 10000)
    }
  }

  const shareKitchenOrder = (o: any, targetType?: 'RESTAURANT' | 'GROCERY') => {
    const isGrocery = targetType === 'GROCERY' || (!targetType && isGroceryOrder(o) && !o.isCombined)
    const isPickup = isOrderPickup(o)
    const isRetail = getOrderMethod(o) === 'RETAIL'
    const restSub = o.subOrders?.find((s: any) => s.type === 'RESTAURANT')
    const grocerySub = o.subOrders?.find((s: any) => s.type !== 'RESTAURANT')
    const orderTime = formatOrderTime(o.createdAt)

    if (isGrocery) {
      // 🛒 GROCERY PACKING SLIP
      const targetSub = grocerySub || o
      const orderId = targetSub.readableId || o.readableId || o.id?.slice(0, 8) || 'Order'
      const targetItems = (targetSub.items && targetSub.items.length > 0)
        ? targetSub.items
        : (o.items || []).filter((it: any) => !it.restaurantId)

      let text = `🛒 *FASTMINUTE MART - PACKING SLIP*\n`
      text += `━━━━━━━━━━━━━━━━━━━━━\n`
      text += `🆔 *Order Token:* #${orderId}\n`
      text += `⏰ *Order Time:* ${orderTime}\n`
      text += `🏪 *Hub:* FastMinute Mart (Dark Store)\n`
      const custAddr = o.address?.formattedAddress || o.address?.address || o.customerAddress || ''
      if (custAddr) {
        text += `📍 *Address:* ${custAddr}\n`
      }
      const custName = o.userName || o.customerName || 'Customer'
      const custPhone = (o.userPhone || o.customerPhone || '').replace(/\D/g, '').slice(-10)
      if (custPhone) {
        text += `👤 *Customer:* ${custName} (+91 ${custPhone})\n`
      }
      text += `━━━━━━━━━━━━━━━━━━━━━\n`
      text += `📦 *ITEMS TO PACK:*\n\n`

      if (targetItems && Array.isArray(targetItems) && targetItems.length > 0) {
        targetItems.forEach((item: any, index: number) => {
          let displayName = item.name || ''
          if (item.selectedVariant) {
            displayName += ` [${item.selectedVariant.replace(/[()]/g, '').trim()}]`
          }
          text += `${index + 1}. *${displayName}*  ➜  *Qty: ${item.quantity}*\n`
          if (item.notes && item.notes.trim()) {
            text += `   ↳ _Item Note: ${item.notes.trim()}_\n`
          }
        })
        const totalQty = targetItems.reduce((sum: number, item: any) => sum + (item.quantity || 1), 0)
        text += `\n🔢 *Total Items to Pack:* ${totalQty} items\n`
      } else {
        text += `(Check Admin Dashboard for full items)\n`
      }
      text += `💳 *Payment:* ${o.paymentMethod || 'COD'} (${(o.paymentStatus || 'PENDING').toUpperCase()})\n`
      text += `━━━━━━━━━━━━━━━━━━━━━\n`
      if (o.notes?.trim()) {
        text += `📝 *Note:* ${o.notes.trim()}\n`
        text += `━━━━━━━━━━━━━━━━━━━━━\n`
      }
      text += `⚡ *Picker Note:* Expiry date verify karein aur carry bag me safely seal karein.`
      const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`
      window.open(url, '_blank')
      return
    }

    // 🍽️ RESTAURANT KITCHEN ORDER
    const targetSub = restSub || o
    const orderId = targetSub.readableId || o.readableId || o.id?.slice(0, 8) || 'Order'
    const outletName = targetSub.shopName || (o.restaurantId ? (o.restaurantName || o.shopName) : null) || 'Restaurant'

    let text = `🍽️ *FASTMINUTE KITCHEN ORDER*\n`
    text += `━━━━━━━━━━━━━━━━━━━━━\n`
    text += `🆔 *Order Token:* #${orderId}\n`
    text += `⏰ *Order Time:* ${orderTime}\n`

    let typeStr = '🛵 Doorstep Delivery (Rider Pickup)'
    if (isPickup) {
      typeStr = '🛍️ Self Pickup (Customer Takeaway)'
    } else if (isRetail) {
      typeStr = '🏪 Walk-in Counter Sale'
    }
    text += `📦 *Type:* ${typeStr}\n`
    if (outletName) {
      text += `🏪 *Outlet:* ${outletName}\n`
    }
    text += `━━━━━━━━━━━━━━━━━━━━━\n`
    const hasPremium = Boolean(
      o.notes?.toLowerCase()?.includes('premium') ||
      o.notes?.toLowerCase()?.includes('thermal') ||
      o.notes?.toLowerCase()?.includes('packaging') ||
      o.deliveryInstructions?.toLowerCase()?.includes('premium') ||
      (o.miscFee !== undefined && o.miscFee >= 15) ||
      (o as any).packagingOption === 'PREMIUM' ||
      (o as any).isPremiumPackaging === true
    )
    if (hasPremium) {
      text += `✨ *PACK IN PREMIUM THERMAL PACKAGING*\n`
    }
    text += `━━━━━━━━━━━━━━━━━━━━━\n`
    text += `📋 *ITEMS TO PREPARE:*\n\n`

    const targetItems = (o.restaurantItems && o.restaurantItems.length > 0)
      ? o.restaurantItems
      : (restSub?.items && restSub.items.length > 0)
      ? restSub.items
      : (o.items || [])

    if (targetItems && Array.isArray(targetItems) && targetItems.length > 0) {
      targetItems.forEach((item: any, index: number) => {
        let displayName = item.name || ''
        if (item.selectedVariant) {
          const varClean = item.selectedVariant.replace(/[()]/g, '').trim().toLowerCase()
          const nameClean = displayName.toLowerCase()
          if (!nameClean.includes(varClean)) {
            displayName += ` (${item.selectedVariant.replace(/[()]/g, '').trim()})`
          }
        }
        text += `${index + 1}. *${displayName}*  ➜  *Qty: ${item.quantity}*\n`
        if (item.notes && item.notes.trim()) {
          text += `   ↳ _Item Note: ${item.notes.trim()}_\n`
        }
      })
      const totalQty = targetItems.reduce((sum: number, item: any) => sum + (item.quantity || 1), 0)
      text += `\n🔢 *Total Items to Pack:* ${totalQty} items\n`
    } else {
      text += `(Click Quick View in Admin to view loaded products)\n`
    }

    text += `━━━━━━━━━━━━━━━━━━━━━\n`

    // Customer Notes / Cooking Instructions (Sanitize automated packaging fee string)
    let customerNote = (o.notes || o.deliveryInstructions || '').trim()
    if (customerNote.toLowerCase().includes('premium thermal packaging')) {
      customerNote = customerNote.replace(/✨?\s*Premium Thermal Packaging Requested(\s*\(\+₹\d+\))?/gi, '').trim()
    }
    if (customerNote) {
      text += `📝 *Customer Cooking/Delivery Note:*\n"${customerNote}"\n`
      text += `━━━━━━━━━━━━━━━━━━━━━\n`
    }

    text += `👨‍🍳 *Chef Note:* Kripya fresh prepare karein aur safely pack karein.`
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`
    window.open(url, '_blank')
  }

  const handleShareClick = (o: any) => {
    if (o.isCombined && o.subOrders && o.subOrders.length > 1) {
      setShareSelectOrder(o)
    } else {
      shareKitchenOrder(o, isGroceryOrder(o) ? 'GROCERY' : 'RESTAURANT')
    }
  }

  const isGroceryOrder = (o: any) => {
    if (o.readableId && (o.readableId.endsWith('-G') || o.readableId.includes('-G'))) return true
    if (o.orderType === 'GROCERY') return true
    if (!o.restaurantId) {
      const name = ((o.restaurantName || o.shopName) || '').toLowerCase()
      if (name.includes('cafe') || name.includes('a.s') || name.includes('restaurant')) {
        return false
      }
      return true
    }
    const name = ((o.restaurantName || o.shopName) || '').toLowerCase()
    if (name.includes('dark store') || name.includes('darkstore') || name.includes('grocery')) return true
    return false
  }

  const getOrderStoreType = (o: any) => {
    if (isGroceryOrder(o)) return 'GROCERY'
    if (o.restaurantId) {
      const name = ((o.restaurantName || o.shopName) || '').toLowerCase()
      if (name.includes('cafe')) return 'CAFE'
      return 'RESTAURANT'
    }
    const name = (o.shopName || '').toLowerCase()
    if (name.includes('cafe')) return 'CAFE'
    if (name && !name.includes('grocery') && !name.includes('dark')) return 'RESTAURANT'
    return 'GROCERY'
  }

  const activeRouteCounts = React.useMemo(() => {
    const counts: Record<string, number> = { HAMIRPUR: 0, MOOSANAGAR: 0, KANPUR: 0, JAHANABAD: 0, TOWN_CENTER: 0 }
    if (Array.isArray(rawActiveList)) {
      for (const o of rawActiveList) {
        const rKey = detectOrderRoute(o).key
        if (counts[rKey] !== undefined) counts[rKey]++
      }
    }
    return counts
  }, [rawActiveList])

  // Filter Active Table by status, store, method & search query
  const filteredActiveOrders = (Array.isArray(rawActiveList) ? rawActiveList : []).filter((o) => {
    const isUnpaidOnline = o.paymentStatus !== 'PAID' && o.paymentMethod !== 'COD'
    const isRestOrder = Boolean(o.restaurantId || o.orderType === 'RESTAURANT' || (o.isCombined && o.subOrders?.some((s: any) => s.type === 'RESTAURANT' || s.restaurantId)))
    const isKotDone = Boolean(printedKotIds.has(o.id) || o.kotPrinted || o.subOrders?.some((s: any) => printedKotIds.has(s.id) || s.kotPrinted))
    const matchesFilter = orderStatusFilter === 'ALL'
      ? (!isUnpaidOnline || o.status !== 'PENDING')
      : orderStatusFilter === 'KOT_PENDING'
      ? (isRestOrder && !isKotDone && (!isUnpaidOnline || o.status !== 'PENDING'))
      : orderStatusFilter === 'PAYMENT_PENDING'
      ? (o.status === 'PENDING' && isUnpaidOnline)
      : orderStatusFilter === 'PENDING'
      ? (o.status === 'PENDING' && !isUnpaidOnline)
      : (o.status === orderStatusFilter || (o.subOrders && o.subOrders.some((s: any) => s.status === orderStatusFilter)))
    const matchesShop = orderShopFilter === 'ALL' || getOrderStoreType(o) === orderShopFilter
    const matchesMethod = orderMethodFilter === 'ALL' || getOrderMethod(o) === orderMethodFilter
    const matchesRoute = orderRouteFilter === 'ALL' || detectOrderRoute(o).key === orderRouteFilter
    const q = (orderSearchQuery || '').toLowerCase().trim().replace(/^#/, '')
    const matchesSearch = 
      q === '' || 
      (o?.id ? String(o.id).toLowerCase().includes(q) : false) || 
      (o?.readableId ? String(o.readableId).toLowerCase().includes(q) : false) ||
      (o?.userName ? String(o.userName).toLowerCase().includes(q) : false) || 
      (o?.user?.name ? String(o.user.name).toLowerCase().includes(q) : false) || 
      (o?.userEmail ? String(o.userEmail).toLowerCase().includes(q) : false) || 
      (o?.user?.email ? String(o.user.email).toLowerCase().includes(q) : false) ||
      (o?.userPhone ? String(o.userPhone).includes(q) : false) || 
      (o?.user?.phone ? String(o.user.phone).includes(q) : false) || 
      (o?.address?.phone ? String(o.address.phone).includes(q) : false)
    return matchesFilter && matchesShop && matchesMethod && matchesRoute && matchesSearch
  })

  // Filter History Table by status, store, method & search query
  const filteredHistoryOrders = (Array.isArray(rawHistoryList) ? rawHistoryList : []).filter((o) => {
    const matchesFilter = orderStatusFilter === 'ALL' || activeStatuses.includes(orderStatusFilter) || o.status === orderStatusFilter || (o.subOrders && o.subOrders.some((s: any) => s.status === orderStatusFilter))
    const matchesShop = orderShopFilter === 'ALL' || getOrderStoreType(o) === orderShopFilter
    const matchesMethod = orderMethodFilter === 'ALL' || getOrderMethod(o) === orderMethodFilter
    const matchesRoute = orderRouteFilter === 'ALL' || detectOrderRoute(o).key === orderRouteFilter
    const q = (orderSearchQuery || '').toLowerCase().trim().replace(/^#/, '')
    const matchesSearch = 
      q === '' || 
      (o?.id ? String(o.id).toLowerCase().includes(q) : false) || 
      (o?.readableId ? String(o.readableId).toLowerCase().includes(q) : false) ||
      (o?.userName ? String(o.userName).toLowerCase().includes(q) : false) || 
      (o?.user?.name ? String(o.user.name).toLowerCase().includes(q) : false) || 
      (o?.userEmail ? String(o.userEmail).toLowerCase().includes(q) : false) || 
      (o?.user?.email ? String(o.user.email).toLowerCase().includes(q) : false) ||
      (o?.userPhone ? String(o.userPhone).includes(q) : false) || 
      (o?.user?.phone ? String(o.user.phone).includes(q) : false) || 
      (o?.address?.phone ? String(o.address.phone).includes(q) : false)
    return matchesFilter && matchesShop && matchesMethod && matchesRoute && matchesSearch
  })

  const activeOrdersCount = rawActiveList?.length || 0
  const activeExtraFilterCount =
    (orderShopFilter !== 'ALL' ? 1 : 0) +
    (orderMethodFilter !== 'ALL' ? 1 : 0) +
    (orderRouteFilter !== 'ALL' ? 1 : 0)

  return (
    <div className="space-y-3 animate-fade-in">
      {/* UNIFIED ORDERS COMMAND BAR (Queue Switch + Search + Filters + Create) */}
      <div className="bg-card border border-border/80 rounded-2xl p-2.5 sm:p-3 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Segmented Queue Switcher */}
          <div className="flex items-center p-1 bg-muted/50 rounded-xl border border-border/60 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => { setOrdersSubTab('active'); setOrderStatusFilter('ALL'); }}
              className={`flex-1 sm:flex-initial px-3.5 py-1.5 text-xs font-black rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                ordersSubTab === 'active'
                  ? 'bg-[#E20A22] text-white shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${ordersSubTab === 'active' ? 'bg-white animate-pulse' : 'bg-emerald-500'}`} />
              <span>Live Queue</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black tabular-nums ${
                ordersSubTab === 'active' ? 'bg-white/25 text-white' : 'bg-muted text-text-secondary'
              }`}>
                {totalActiveQueueCount || rawActiveList?.length || 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => { setOrdersSubTab('history'); setOrderStatusFilter('ALL'); }}
              className={`flex-1 sm:flex-initial px-3.5 py-1.5 text-xs font-black rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                ordersSubTab === 'history'
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 shadow-xs'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span>Past Orders</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black tabular-nums ${
                ordersSubTab === 'history' ? 'bg-white/20 dark:bg-zinc-900/15' : 'bg-muted text-text-secondary'
              }`}>
                {totalHistoryCount || rawHistoryList?.length || 0}
              </span>
            </button>
          </div>

          {/* Right Controls: Search + Filters Toggle + Create Order */}
          <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-1 sm:justify-end">
            <div className="relative flex-1 sm:max-w-[230px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
              <input
                type="text"
                placeholder="Search ID, name, phone..."
                value={orderSearchQuery}
                onChange={(e) => setOrderSearchQuery(e.target.value)}
                className="pl-8.5 pr-7 h-9 w-full text-xs rounded-xl border border-border/80 bg-muted/30 focus:bg-card focus:outline-none focus:border-[#E20A22] font-semibold"
              />
              {orderSearchQuery && (
                <button
                  type="button"
                  onClick={() => setOrderSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {ordersSubTab === 'active' && (
              <button
                type="button"
                onClick={() => setShowOrderFilters((v) => !v)}
                className={`h-9 px-3 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                  showOrderFilters || activeExtraFilterCount > 0
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-[#DC2626] dark:text-rose-300'
                    : 'bg-card border-border/80 text-text-secondary hover:text-text-primary'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden min-[400px]:inline">Filters</span>
                {activeExtraFilterCount > 0 && (
                  <span className="h-4 min-w-[16px] px-1 rounded-full bg-[#E20A22] text-white text-[9.5px] font-black flex items-center justify-center">
                    {activeExtraFilterCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenCreateOrderModal}
              className="h-9 px-3.5 rounded-xl bg-[#0C831F] hover:bg-[#0A6E1A] text-white font-black text-xs flex items-center gap-1 cursor-pointer transition-all active:scale-95 shadow-xs shrink-0 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 stroke-[3]" />
              <span>New</span>
            </button>
          </div>
        </div>
      </div>

      {/* SUB-TAB 1: LIVE ACTION QUEUE */}
      {ordersSubTab === 'active' && (
        <div className="bg-card border border-border/80 rounded-2xl p-3 sm:p-4 shadow-xs overflow-hidden space-y-3">
          {/* Admin Approval Needed Alert Banner */}
          {(orderCounts?.ADMIN_PENDING ?? 0) > 0 && (
            <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base shrink-0">🛡️</span>
                <div className="min-w-0">
                  <h4 className="font-black text-amber-800 dark:text-amber-300">
                    {orderCounts.ADMIN_PENDING} Order{(orderCounts.ADMIN_PENDING || 0) > 1 ? 's' : ''} Awaiting Approval
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOrderStatusFilter('ADMIN_PENDING')}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-black text-[10.5px] transition-all cursor-pointer shrink-0"
              >
                Review ({orderCounts.ADMIN_PENDING})
              </button>
            </div>
          )}

          {/* Pending Online Payment Alert Banner */}
          {(orderCounts?.PAYMENT_PENDING || 0) > 0 && (
            <div className="p-3 rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base shrink-0">⚠️</span>
                <h4 className="font-black text-rose-700 dark:text-rose-300">
                  {orderCounts.PAYMENT_PENDING} Order(s) Awaiting Online Payment
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setOrderStatusFilter('PAYMENT_PENDING')}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-black text-[10.5px] transition-all cursor-pointer shrink-0"
              >
                View ({orderCounts.PAYMENT_PENDING})
              </button>
            </div>
          )}

          {/* Smart 1-Row Scrollable Status Rail (Hides empty edge queues automatically) */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 -mx-1 px-1">
            {[
              { key: 'ALL', label: 'All Active', alwaysShow: true },
              { key: 'ADMIN_PENDING', label: 'Needs Approval', alwaysShow: false },
              { key: 'PAYMENT_PENDING', label: 'Payment Pending', alwaysShow: false },
              { key: 'KOT_PENDING', label: 'KOT Pending', alwaysShow: false },
              { key: 'PENDING', label: 'New Placed', alwaysShow: true },
              { key: 'CONFIRMED', label: 'Confirmed', alwaysShow: true },
              { key: 'PACKED', label: 'Packed', alwaysShow: true },
              { key: 'SHIPPED', label: 'On the Way', alwaysShow: true },
            ].map((pill) => {
              const kotPendingCount = (Array.isArray(rawActiveList) ? rawActiveList : []).filter((o: any) => {
                const isUnpaid = o.paymentStatus !== 'PAID' && o.paymentMethod !== 'COD'
                const isRest = Boolean(o.restaurantId || o.orderType === 'RESTAURANT' || (o.isCombined && o.subOrders?.some((s: any) => s.type === 'RESTAURANT' || s.restaurantId)))
                const isDone = Boolean(printedKotIds.has(o.id) || o.kotPrinted || o.subOrders?.some((s: any) => printedKotIds.has(s.id) || s.kotPrinted))
                return isRest && !isDone && (!isUnpaid || o.status !== 'PENDING')
              }).length
              const count = pill.key === 'ALL'
                ? (totalActiveQueueCount || rawActiveList?.length || 0)
                : pill.key === 'KOT_PENDING'
                ? kotPendingCount
                : (orderCounts[pill.key] ?? 0)
              const isActive = orderStatusFilter === pill.key || (orderStatusFilter === 'ALL' && pill.key === 'ALL')
              if (!pill.alwaysShow && count === 0 && !isActive) return null

              const isAlertPill = (pill.key === 'PAYMENT_PENDING' || pill.key === 'ADMIN_PENDING') && count > 0 && !isActive
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setOrderStatusFilter(pill.key)}
                  className={`px-3 py-1.5 text-[11px] font-extrabold rounded-xl transition-all cursor-pointer border whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    isActive
                      ? pill.key === 'PAYMENT_PENDING'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-[#E20A22] text-white border-[#E20A22] shadow-xs'
                      : isAlertPill
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                      : 'bg-muted/40 border-border/70 hover:bg-muted text-text-secondary'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-black tabular-nums ${
                    isActive ? 'bg-white/25 text-white' : 'bg-card text-text-primary border border-border/60'
                  }`}>
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Collapsible Extra Filters (Store / Fulfillment Type / Delivery Route) */}
          {showOrderFilters && (
            <div className="p-3 bg-muted/25 border border-border/70 rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Store Category Pills */}
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] font-black uppercase text-text-muted pr-1">Store:</span>
                  {[
                    { key: 'ALL', label: 'All Stores' },
                    { key: 'GROCERY', label: 'Grocery' },
                    { key: 'RESTAURANT', label: 'Restaurant' },
                  ].map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setOrderShopFilter(s.key as any)}
                      className={`px-2.5 py-1 text-[10.5px] font-bold rounded-lg transition-all cursor-pointer border ${
                        orderShopFilter === s.key
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-card border-border hover:bg-muted text-text-secondary'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                {/* Fulfillment Method Pills */}
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] font-black uppercase text-text-muted pr-1">Type:</span>
                  {[
                    { key: 'ALL', label: 'All' },
                    { key: 'DELIVERY', label: 'Delivery' },
                    { key: 'SELF_PICKUP', label: 'Self Pickup' },
                    { key: 'RETAIL', label: 'Walk-in' },
                  ].map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setOrderMethodFilter(m.key as any)}
                      className={`px-2.5 py-1 text-[10.5px] font-bold rounded-lg transition-all cursor-pointer border ${
                        orderMethodFilter === m.key
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white'
                          : 'bg-card border-border hover:bg-muted text-text-secondary'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {activeExtraFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setOrderShopFilter('ALL')
                      setOrderMethodFilter('ALL')
                      setOrderRouteFilter('ALL')
                    }}
                    className="text-[10.5px] font-black text-[#E20A22] hover:underline cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>

              {/* Delivery Routes */}
              <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-border/50">
                <span className="text-[10px] font-black uppercase text-text-muted pr-1">Route:</span>
                <button
                  type="button"
                  onClick={() => setOrderRouteFilter('ALL')}
                  className={`px-2.5 py-1 text-[10.5px] font-bold rounded-lg transition-all cursor-pointer border ${
                    orderRouteFilter === 'ALL'
                      ? 'bg-primary text-white border-primary'
                      : 'bg-card border-border hover:bg-muted text-text-secondary'
                  }`}
                >
                  All Routes
                </button>
                {(['HAMIRPUR', 'MOOSANAGAR', 'KANPUR', 'JAHANABAD'] as const).map((rKey) => {
                  const rInfo = DELIVERY_ROUTES[rKey]
                  const isSelected = orderRouteFilter === rKey
                  const count = activeRouteCounts[rKey] || 0
                  return (
                    <button
                      key={rKey}
                      type="button"
                      onClick={() => setOrderRouteFilter(rKey)}
                      className={`px-2.5 py-1 text-[10.5px] font-bold rounded-lg transition-all cursor-pointer border flex items-center gap-1.5 ${
                        isSelected
                          ? rInfo.activeButtonClass
                          : 'bg-card border-border hover:bg-muted text-text-secondary'
                      }`}
                    >
                      <span>{rInfo.emoji} {rInfo.label}</span>
                      {count > 0 && (
                        <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-black ${
                          isSelected ? 'bg-white/25 text-white' : 'bg-primary/10 text-primary'
                        }`}>
                          {count}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Active Orders - Mobile Card View */}
          <div className="md:hidden space-y-2.5 mb-4">
            {(filteredActiveOrders?.length || 0) === 0 ? (
              <div className="text-center py-8 text-text-secondary text-[11px] font-bold bg-muted/20 rounded-2xl border border-border/40 p-4">
                🎉 No active orders in this queue right now. All caught up!
              </div>
            ) : (
              filteredActiveOrders.map((o) => {
                const pendingIdx = (livePendingOrders || []).findIndex((po) => po.id === o.id)
                const fifoRank = pendingIdx !== -1 ? pendingIdx + 1 : null
                return (
                  <MobileOrderCard
                    key={o.id}
                    order={o}
                    updatingOrderId={updatingOrderId}
                    updatingPaymentId={updatingPaymentId}
                    syncingOrderId={syncingOrderId}
                    onOpenOrderModal={onOpenOrderModal}
                    onUpdateOrderStatus={onUpdateOrderStatus}
                    onTogglePaymentStatus={handleTogglePaymentStatus}
                    onSyncCashfreePayment={handleSyncCashfreePayment}
                    onConvertToCOD={handleConvertToCOD}
                    onSendWhatsAppReminder={handleSendWhatsAppReminder}
                    onStatusSelectChange={handleStatusSelectChange}
                    onCancelOrder={(order) => setCancelConfirmOrder(order)}
                    onRefundOrder={(order) => setRefundOrder(order)}
                    onSendKOT={sendRemotePrintKOT}
                    onShareKitchen={handleShareClick}
                    onPrintInvoice={printCustomerInvoice}
                    sendingKotIds={sendingKotIds}
                    printedKotIds={printedKotIds}
                    fifoRank={fifoRank}
                    storeRiders={storeRiders}
                    onAssignRider={handleAssignRider}
                    onUpdateRoute={handleUpdateOrderRoute}
                  />
                )
              })
            )}
          </div>

          {/* Active Orders Table - Desktop View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border text-text-secondary uppercase tracking-wider font-extrabold text-[10px]">
                  <th className="py-2.5 px-3">Order ID &amp; Store</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Address</th>
                  <th className="py-2.5 px-3">Total</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-semibold">
                {(filteredActiveOrders?.length || 0) === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-text-secondary text-[11px] font-bold">
                      🎉 No active orders in this queue right now. All caught up!
                    </td>
                  </tr>
                ) : (
                  filteredActiveOrders.map((o) => {
                    const pendingIdx = livePendingOrders.findIndex((po) => po.id === o.id)
                    const fifoRank = pendingIdx !== -1 ? pendingIdx + 1 : null
                    const isPickup = isOrderPickup(o)
                    const storeType = getOrderStoreType(o)

                    return (
                      <tr key={o.id} className="hover:bg-amber-500/5 transition-colors">
                        <td 
                          className="py-3 px-3 cursor-pointer group/cell"
                          onClick={() => onOpenOrderModal(o)}
                          title="Click to view full order items & details"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-black text-[12px] text-text-primary group-hover/cell:text-amber-600 transition-colors underline decoration-dotted">
                              #{o.readableId || o.id.slice(0, 8)}
                            </span>
                            {(() => {
                              const rInfo = detectOrderRoute(o)
                              return (
                                <div 
                                  className="relative inline-flex items-center"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <select
                                    value={rInfo.key}
                                    onChange={(e) => handleUpdateOrderRoute(o, e.target.value as DeliveryRouteKey, e)}
                                    disabled={updatingRouteOrderId === o.id}
                                    className={`appearance-none text-[8.5px] font-black pl-1.5 pr-3 py-0.5 rounded-md border cursor-pointer transition-all shadow-2xs hover:brightness-95 focus:outline-none focus:ring-1 focus:ring-amber-500/50 ${rInfo.colorBadgeClass}`}
                                    title="Click to manually override delivery route (Hamirpur / Moosanagar / Kanpur / Jahanabad / Town Center)"
                                  >
                                    <option value="HAMIRPUR">🔴 Hamirpur Rd</option>
                                    <option value="MOOSANAGAR">🟣 Moosanagar Rd</option>
                                    <option value="KANPUR">🔵 Kanpur Rd</option>
                                    <option value="JAHANABAD">🟢 Jahanabad Rd</option>
                                    <option value="TOWN_CENTER">🟡 Town Center</option>
                                  </select>
                                  <span className="absolute right-1 text-[6.5px] pointer-events-none opacity-60">▼</span>
                                </div>
                              )
                            })()}
                            {o.status === 'ADMIN_PENDING' && (
                              <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40 flex items-center gap-1 shadow-2xs animate-pulse">
                                🛡️ APPROVAL REQUIRED
                              </span>
                            )}
                            {o.isCombined && (
                              <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded-md bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/25 flex items-center gap-1 shadow-2xs">
                                🛍️ COMBO (KIRANA + KITCHEN)
                              </span>
                            )}
                            {fifoRank && !o.isCombined && (
                              <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shrink-0 ${
                                fifoRank === 1 
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/20' 
                                  : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800/40 dark:text-zinc-400 border border-border/40'
                              }`}>
                                {fifoRank === 1 ? '👑 FIFO #1' : `FIFO #${fifoRank}`}
                              </span>
                            )}
                          </div>
                          {(o.notes?.toLowerCase().includes('premium') || o.notes?.toLowerCase().includes('thermal') || (o as any).miscFee >= 15 || (o as any).packagingOption === 'PREMIUM' || (o as any).isPremiumPackaging) && (
                            <div className="mt-1">
                              <span className="text-[9px] font-black px-1.5 py-0.5 rounded-md bg-gradient-to-r from-amber-500/20 to-yellow-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 inline-flex items-center gap-1 shadow-2xs">
                                ✨ Premium Pack (+₹15)
                              </span>
                            </div>
                          )}
                          <div className="mt-1 flex items-center gap-1 flex-wrap">
                            {o.isCombined ? (
                              <>
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-black text-[8.5px] border border-emerald-500/20">
                                  🛒 DARK STORE (₹{o.subOrders?.[0]?.total || 0})
                                </span>
                                <span className="px-1.5 py-0.5 rounded-md bg-purple-500/15 text-purple-700 dark:text-purple-300 font-black text-[8.5px] border border-purple-500/20 flex items-center gap-1">
                                  🍽️ {(o.restaurantName || o.subOrders?.[1]?.shopName || 'WEDSON RESTAURANT').toUpperCase()} (₹{o.subOrders?.[1]?.total || 0})
                                  {(printedKotIds.has(o.id) || o.subOrders?.some((s: any) => printedKotIds.has(s.id))) ? (
                                    <span className="text-emerald-600 dark:text-emerald-400 font-black" title="KOT Printed ✓">🖨️✓</span>
                                  ) : (
                                    <span className="text-amber-600 dark:text-amber-400 font-black" title="KOT Pending">🖨️⏳</span>
                                  )}
                                </span>
                              </>
                            ) : (
                              (() => {
                                const displayName = ((o as any).restaurantName || o.shopName || '').trim()
                                const isRestaurant = o.restaurantId || (displayName && (displayName.toLowerCase().includes('restaurant') || displayName.toLowerCase().includes('wedson') || displayName.toLowerCase().includes('as ') || displayName.toLowerCase().includes('bal'))) || o.readableId?.endsWith('-R')
                                const isKotPrinted = printedKotIds.has(o.id)

                                if (!isRestaurant) {
                                  return (
                                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-black text-[9px] border border-emerald-500/30 truncate max-w-[150px]" title="FastKirana Dark Store">
                                      🛒 FASTKIRANA DARK STORE
                                    </span>
                                  )
                                }

                                const restLabel = displayName && !displayName.toLowerCase().includes('dark') && !displayName.toLowerCase().includes('grocery')
                                  ? displayName
                                  : 'WEDSON RESTAURANT'

                                return (
                                  <span className="px-1.5 py-0.5 rounded-md bg-purple-500/15 text-purple-700 dark:text-purple-300 font-black text-[9px] border border-purple-500/30 truncate max-w-[170px] inline-flex items-center gap-1" title={restLabel}>
                                    🍽️ {restLabel.toUpperCase()}
                                    {isKotPrinted ? <span className="text-emerald-600 dark:text-emerald-400 font-black">🖨️✓</span> : <span className="text-amber-600 font-black">🖨️⏳</span>}
                                  </span>
                                )
                              })()
                            )}
                          </div>
                          <div className="text-[9px] text-text-muted font-mono mt-0.5" title={o.id}>
                            ID: {o.id.slice(0, 10)}...
                          </div>
                          <div className="text-[9.5px] font-bold text-text-secondary mt-1 flex items-center gap-1">
                            ⏰ {formatOrderTime(o.createdAt)}
                          </div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          {(() => {
                            const method = getOrderMethod(o)
                            if (method === 'RETAIL') {
                              return (
                                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-extrabold text-[9px] inline-flex items-center gap-1">
                                  🏪 WALK-IN RETAIL
                                </span>
                              )
                            }
                            if (method === 'SELF_PICKUP') {
                              return (
                                <span className="px-2 py-0.5 rounded-full bg-purple-600 text-white font-black text-[9.5px] shadow-xs animate-pulse inline-flex items-center gap-1">
                                  🛍️ SELF PICKUP
                                </span>
                              )
                            }
                            return (
                              <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 font-extrabold text-[9px] inline-flex items-center gap-1">
                                🛵 DELIVERY
                              </span>
                            )
                          })()}
                        </td>

                        <td 
                          className="py-3 px-3 cursor-pointer group/cell"
                          onClick={() => onOpenOrderModal(o)}
                          title="Click to view full order items & details"
                        >
                          <div className="font-bold group-hover/cell:text-amber-600 transition-colors">{o.userName || o.user?.name || o.customerName || 'Customer'}</div>
                          <div className="text-[10px] text-text-muted font-normal">{o.userEmail || o.user?.email || ''}</div>
                          {(o.userPhone || o.user?.phone || o.address?.phone) && (
                            <div className="text-[10px] text-text-secondary font-bold font-mono mt-0.5">
                              📞 {o.userPhone || o.user?.phone || o.address?.phone}
                            </div>
                          )}
                          {/* 1-Click Rider Assignment Dropdown with Workload Status */}
                          {getOrderMethod(o) !== 'RETAIL' && getOrderMethod(o) !== 'SELF_PICKUP' && (
                            <div className="mt-1.5" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center gap-1">
                                <select
                                  value={o.deliveryUserId || ''}
                                  onChange={(e) => handleAssignRider(o, e.target.value)}
                                  disabled={assigningRiderOrderId === o.id}
                                  className={`px-2 py-1 rounded-lg border text-[10px] font-extrabold focus:outline-none cursor-pointer w-full shadow-2xs transition-all ${
                                    o.deliveryUserId 
                                      ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/30' 
                                      : 'bg-zinc-100 dark:bg-zinc-800 text-text-primary border-border hover:border-primary/50'
                                  }`}
                                  title="1-click assign or reassign rider"
                                >
                                  <option value="">🛵 Assign Rider...</option>
                                  {storeRiders.map((r) => {
                                    const count = Number(r.activeOrdersCount || 0)
                                    const gps = getRiderGpsFreshness(r.gpsUpdatedAt)
                                    return (
                                      <option key={r.id} value={r.id}>
                                        🛵 {r.name} ({count} active) · {gps.shortEmoji} {gps.label}
                                      </option>
                                    )
                                  })}
                                </select>
                                {(o.deliveryUser?.phone || o.deliveryBoyPhone) && (
                                  <a
                                    href={`tel:${o.deliveryUser?.phone || o.deliveryBoyPhone}`}
                                    className="p-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs shrink-0"
                                    title={`Call ${o.deliveryUser?.name || 'Rider'}`}
                                  >
                                    📞
                                  </a>
                                )}
                              </div>
                              {o.deliveryUserId && o.status !== 'DELIVERED' && o.status !== 'CANCELLED' && (() => {
                                const matchedRider = storeRiders.find((r) => r.id === o.deliveryUserId)
                                const gpsTs = o.deliveryUser?.gpsUpdatedAt || matchedRider?.gpsUpdatedAt || null
                                return (
                                  <div className="mt-1 flex items-center flex-wrap gap-1.5">
                                    {o.status === 'SHIPPED' && (
                                      <span className="text-[8.5px] font-black text-indigo-600 dark:text-indigo-400">
                                        ⚡ On Road
                                      </span>
                                    )}
                                    <RiderGpsBadge gpsUpdatedAt={gpsTs} compact />
                                  </div>
                                )
                              })()}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[11px]">
                          {(() => {
                            const method = getOrderMethod(o)
                            if (method === 'RETAIL') {
                              return (
                                <div>
                                  <div className="font-black text-[10px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                    🏪 Walk-in Counter Sale
                                  </div>
                                  <div className="text-[9px] text-text-muted font-medium">Retail counter checkout</div>
                                </div>
                              )
                            }
                            if (method === 'SELF_PICKUP') {
                              return (
                                <div>
                                  <div className="font-black text-[10px] text-purple-600 dark:text-purple-400 flex items-center gap-1">
                                    🛍️ Customer Pickup at Counter
                                  </div>
                                  <div className="text-[9px] text-text-muted font-medium">Store pickup (No rider needed)</div>
                                </div>
                              )
                            }
                            return (
                              <>
                                <div className="line-clamp-2">{formatAddress(o.address)}</div>
                                {(() => {
                                  const lat = o.deliveryLat ?? o.address?.lat
                                  const lng = o.deliveryLng ?? o.address?.lng
                                  if (lat != null && lng != null && !isNaN(Number(lat)) && !isNaN(Number(lng))) {
                                    return (
                                      <div className="mt-1 flex items-center gap-1.5">
                                        <span className="font-mono text-[9px] text-text-muted">
                                          [{Number(lat).toFixed(4)}, {Number(lng).toFixed(4)}]
                                        </span>
                                        <a
                                          href={`https://www.google.com/maps?q=${lat},${lng}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center justify-center p-1 rounded hover:bg-primary/10 text-primary transition-colors shrink-0 text-sm"
                                          title="Open exact GPS coordinates on Google Maps"
                                        >
                                          📍
                                        </a>
                                      </div>
                                    )
                                  }
                                  return null
                                })()}
                              </>
                            )
                          })()}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-black text-text-primary text-sm">{formatPrice(o.total)}</div>
                          {o.refundAmount > 0 && (
                            <div className="text-[9.5px] font-black text-rose-600 dark:text-rose-400 mt-0.5 leading-tight">
                              -₹{o.refundAmount} Refunded
                              <span className="text-[8.5px] text-text-muted block font-bold">
                                (Net: {formatPrice(o.total - o.refundAmount)})
                              </span>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={(e) => handleTogglePaymentStatus(o, e)}
                            disabled={updatingPaymentId === o.id}
                            className="cursor-pointer transition-all active:scale-95 block text-left"
                            title="Click to toggle between PAID and UNPAID / COD"
                          >
                            {o.paymentStatus === 'PAID' ? (
                              o.paymentMethod === 'COD' ? (
                                <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-full mt-1 shadow-2xs hover:bg-amber-500/25">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                  💵 CASH RECEIVED
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full mt-1 shadow-2xs hover:bg-emerald-500/25">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                  📱 ONLINE / UPI ✅
                                </span>
                              )
                            ) : o.paymentStatus === 'PARTIALLY_PAID' ? (
                              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-full mt-1 hover:bg-amber-500/25 shadow-2xs" title="Some sub-orders in this combo are unpaid">
                                ⚠️ PARTIAL ({o.paymentMethod || 'UPI'})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-rose-700 dark:text-rose-300 bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 rounded-full mt-1 hover:bg-rose-500/25">
                                ⏳ {o.paymentMethod || 'COD'} (UNPAID)
                              </span>
                            )}
                          </button>
                          {o.paymentStatus !== 'PAID' && (
                            <div className="flex flex-col gap-1 mt-1">
                              <button
                                type="button"
                                onClick={(e) => handleSyncCashfreePayment(o, e)}
                                disabled={syncingOrderId === o.id}
                                className="inline-flex items-center justify-center gap-1 text-[8.5px] font-black uppercase text-blue-700 dark:text-blue-300 bg-blue-500/15 border border-blue-500/30 hover:bg-blue-500/25 px-1.5 py-0.5 rounded-md transition-all active:scale-95 cursor-pointer shadow-2xs"
                                title="Fetch & verify live payment directly from Cashfree gateway"
                              >
                                {syncingOrderId === o.id ? (
                                  <>
                                    <Loader2 className="h-2.5 w-2.5 animate-spin text-blue-600" />
                                    <span>Syncing...</span>
                                  </>
                                ) : (
                                  <span>⚡ Verify Online</span>
                                )}
                              </button>
                              {o.paymentMethod !== 'COD' && (
                                <button
                                  type="button"
                                  onClick={(e) => handleConvertToCOD(o, e)}
                                  disabled={updatingPaymentId === o.id}
                                  className="inline-flex items-center justify-center gap-1 text-[8.5px] font-black uppercase text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 hover:bg-amber-500/25 px-1.5 py-0.5 rounded-md transition-all active:scale-95 cursor-pointer shadow-2xs"
                                  title="Convert unpaid online order to Cash on Delivery and send to store"
                                >
                                  {updatingPaymentId === o.id ? (
                                    <Loader2 className="h-2.5 w-2.5 animate-spin text-amber-600" />
                                  ) : (
                                    <span>💵 Convert to COD</span>
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => handleSendWhatsAppReminder(o, e)}
                                className="inline-flex items-center justify-center gap-1 text-[8.5px] font-black uppercase text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 hover:bg-emerald-500/25 px-1.5 py-0.5 rounded-md transition-all active:scale-95 cursor-pointer shadow-2xs"
                                title="Send WhatsApp payment link to customer"
                              >
                                <MessageSquare className="h-2.5 w-2.5" />
                                <span>WhatsApp Link</span>
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex flex-col items-center justify-center gap-1.5 min-w-[105px]">
                            <select
                              value={o.status}
                              onChange={(e) => handleStatusSelectChange(o, e.target.value)}
                              disabled={updatingOrderId === o.id}
                              className="bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded-lg border border-border text-[11px] font-extrabold text-text-primary focus:outline-none cursor-pointer w-full text-center shadow-2xs"
                            >
                              <option value="ADMIN_PENDING">🛡️ Needs Approval</option>
                              <option value="PENDING">Placed</option>
                              <option value="CONFIRMED">Confirmed</option>
                              <option value="PACKED">Packed</option>
                              <option value="SHIPPED">On the Way</option>
                              <option value="DELIVERED">Delivered</option>
                              <option value="CANCELLED">Cancelled</option>
                            </select>
                            
                            {(() => {
                              const displayName = ((o as any).restaurantName || o.shopName || '').trim()
                              const isRest = Boolean(o.restaurantId || (displayName && (displayName.toLowerCase().includes('restaurant') || displayName.toLowerCase().includes('wedson') || displayName.toLowerCase().includes('as ') || displayName.toLowerCase().includes('cafe'))) || o.readableId?.endsWith('-R'))

                              if (o.status === 'ADMIN_PENDING') {
                                return (
                                  <div className="flex flex-col gap-1 w-full">
                                    <button
                                      onClick={() => onUpdateOrderStatus(o.id, 'PENDING')}
                                      disabled={updatingOrderId === o.id}
                                      className="w-full py-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-[10px] font-black rounded-lg transition-all active:scale-95 shadow-xs cursor-pointer flex items-center justify-center gap-1"
                                      title="Verify & Place Order (Dispatches to Restaurant/Store)"
                                    >
                                      <span>🛡️ Verify & Place</span>
                                    </button>
                                    <button
                                      onClick={() => setCancelConfirmOrder(o)}
                                      disabled={updatingOrderId === o.id}
                                      className="w-full py-0.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-[9px] font-extrabold rounded-md transition-all active:scale-95 cursor-pointer"
                                      title="Reject / Cancel Order"
                                    >
                                      ✕ Reject
                                    </button>
                                  </div>
                                )
                              }

                              if (o.status === 'PENDING') {
                                if (isRest) {
                                  return (
                                    <div className="py-1 px-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-400 text-[9px] font-black text-center leading-tight shadow-2xs" title="Order placed. Waiting for restaurant kitchen to accept and confirm.">
                                      👨‍🍳 Awaiting Restaurant Accept
                                    </div>
                                  )
                                }
                                return (
                                  <button
                                    onClick={() => onUpdateOrderStatus(o.id, 'CONFIRMED')}
                                    disabled={updatingOrderId === o.id}
                                    className="w-full py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black rounded-lg transition-all active:scale-95 shadow-xs cursor-pointer"
                                    title="Accept & Confirm Order"
                                  >
                                    ✓ Accept
                                  </button>
                                )
                              }

                              return null
                            })()}
                            {o.status === 'CONFIRMED' && (
                              <button
                                onClick={() => onUpdateOrderStatus(o.id, 'PACKED')}
                                disabled={updatingOrderId === o.id}
                                className="w-full py-1 bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-black rounded-lg transition-all active:scale-95 shadow-xs cursor-pointer"
                                title="Mark Order Packed"
                              >
                                ✓ Pack
                              </button>
                            )}
                            {o.status === 'PACKED' && (
                              <button
                                onClick={() => onUpdateOrderStatus(o.id, 'SHIPPED')}
                                disabled={updatingOrderId === o.id}
                                className="w-full py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black rounded-lg transition-all active:scale-95 shadow-xs cursor-pointer"
                                title="Dispatch / Ship Order"
                              >
                                ✓ Ship
                              </button>
                            )}
                            {o.status === 'SHIPPED' && (
                              <button
                                onClick={() => onUpdateOrderStatus(o.id, 'DELIVERED')}
                                disabled={updatingOrderId === o.id}
                                className="w-full py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black rounded-lg transition-all active:scale-95 shadow-xs cursor-pointer"
                                title="Complete & Deliver Order"
                              >
                                ✓ Deliver
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          {updatingOrderId === o.id ? (
                            <Loader2 className="h-4 w-4 animate-spin text-primary mx-auto" />
                          ) : (
                            <div className="flex flex-col items-center justify-center gap-1.5 min-w-[120px]">
                              <div className="flex items-center gap-1 w-full">
                                <button
                                  type="button"
                                  onClick={() => onOpenOrderModal(o)}
                                  className="flex-1 py-1 px-1.5 rounded-md bg-rose-500/10 dark:bg-rose-500/20 text-[#e20a22] dark:text-red-400 border border-red-500/20 hover:bg-rose-500/20 text-[10px] font-black tracking-wide transition-all shadow-2xs cursor-pointer whitespace-nowrap active:scale-95 text-center"
                                  title="View full ordered items & details"
                                >
                                  👁️ View
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRefundOrder(o)}
                                  className="py-1 px-1.5 rounded-md bg-zinc-500/10 dark:bg-zinc-500/20 text-text-secondary hover:text-rose-600 border border-border/80 hover:border-rose-500/30 text-[10px] font-black transition-all shadow-2xs cursor-pointer whitespace-nowrap active:scale-95 text-center"
                                  title="Issue / Record Refund on this order"
                                >
                                  ↩️ Refund
                                </button>
                              </div>
                              <div className="flex items-center justify-center gap-1 w-full">
                                {(() => {
                                  const isRest = o.restaurantId || o.orderType === 'RESTAURANT' || o.isCombined
                                  const isKotPrinted = printedKotIds.has(o.id) || Boolean(o.kotPrinted) || o.subOrders?.some((s: any) => printedKotIds.has(s.id) || Boolean(s.kotPrinted))
                                  const kotBy = printedKotBy[o.id] || o.kotPrintedBy || o.subOrders?.find((s: any) => printedKotBy[s.id] || s.kotPrintedBy)?.kotPrintedBy || ''

                                  const isSending = sendingKotIds.has(o.id) || o.subOrders?.some((s: any) => sendingKotIds.has(s.id))

                                  if (!isRest) return null

                                  return (
                                    <button
                                      type="button"
                                      disabled={isSending}
                                      onClick={() => sendRemotePrintKOT(o)}
                                      className={`flex-1 py-1 px-1 text-[9px] font-black rounded-md transition-all cursor-pointer shadow-2xs active:scale-95 shrink-0 whitespace-nowrap text-center border ${
                                        isSending
                                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 animate-pulse cursor-not-allowed'
                                          : (isKotPrinted
                                              ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                              : 'bg-orange-500/10 hover:bg-orange-500/20 text-orange-600 dark:text-orange-400 border-orange-500/25')
                                      }`}
                                      title={isSending ? "Sending KOT to kitchen printer..." : (isKotPrinted ? "KOT already printed! Click to reprint." : "Send Print Command to Kitchen PC Printer")}
                                    >
                                      {isSending ? '⏳ Sending...' : (isKotPrinted ? `🖨️ KOT ✓${kotBy ? ` · ${String(kotBy).split(' ')[0]}` : ''}` : '🟠 KOT Pending')}
                                    </button>
                                  )
                                })()}
                                <button
                                  type="button"
                                  onClick={() => handleShareClick(o)}
                                  className="flex-1 py-1 px-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 text-[9px] font-black rounded-md transition-all cursor-pointer shadow-2xs active:scale-95 shrink-0 whitespace-nowrap text-center"
                                  title="Share order slip on WhatsApp"
                                >
                                  📱 Share
                                </button>
                                <button
                                  type="button"
                                  onClick={() => printCustomerInvoice(o)}
                                  className="flex-1 py-1 px-1 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 border border-blue-500/25 text-[9px] font-black rounded-md transition-all cursor-pointer shadow-2xs active:scale-95 shrink-0 whitespace-nowrap text-center"
                                  title="Print Customer Tax Invoice"
                                >
                                  📄 Invoice
                                </button>
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: COMPLETED & PAST ORDERS HISTORY */}
      {ordersSubTab === 'history' && (
        <div className="bg-card border border-border rounded-3xl p-4 sm:p-6 shadow-sm overflow-hidden">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4">
            <h3 className="font-extrabold text-text-primary text-base sm:text-lg flex items-center gap-2">
              📜 Completed &amp; Past Orders History
              <span className="text-xs bg-muted text-text-secondary px-2.5 py-0.5 rounded-full font-bold border border-border">
                {rawHistoryList?.length || 0} Archived
              </span>
            </h3>
          </div>

          {/* History Process-Wise Tabs & Search */}
          <div className="flex flex-col md:flex-row gap-3 items-center justify-between mb-3 border-b border-border/40 pb-3">
            <div className="flex flex-wrap gap-1.5 w-full md:w-auto">
              {[
                { key: 'ALL_HISTORY', label: '📋 All History', status: 'ALL' },
                { key: 'DELIVERED', label: '✅ Delivered', status: 'DELIVERED' },
                { key: 'CANCELLED', label: '❌ Cancelled', status: 'CANCELLED' },
              ].map((pill) => {
                const count = pill.key === 'ALL_HISTORY' 
                  ? (rawHistoryList?.length || 0) 
                  : (orderCounts[pill.status] ?? 0)
                const isActive = orderStatusFilter === pill.status || (orderStatusFilter === 'ALL' && pill.key === 'ALL_HISTORY')
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setOrderStatusFilter(pill.status)}
                    className={`px-2.5 py-1 text-[10px] font-black rounded-xl transition-all cursor-pointer border ${
                      isActive 
                        ? 'bg-primary text-white border-primary shadow-xs' 
                        : 'bg-card border-border hover:bg-muted text-text-secondary'
                    }`}
                  >
                    {pill.label} ({count})
                  </button>
                )
              })}
            </div>
            <div className="relative w-full md:w-56">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-text-muted" />
              <input
                type="text"
                placeholder="Search history orders..."
                value={orderSearchQuery}
                onChange={(e) => setOrderSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-1.5 w-full text-[10px] rounded-xl border border-border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
              />
            </div>
          </div>

          {/* Store Type & Fulfillment Method Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4 p-2 bg-muted/20 border border-border/40 rounded-2xl">
            {/* Store Category Pills */}
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-[10px] font-black uppercase text-text-muted px-1">Category:</span>
              {[
                { key: 'ALL', label: '🏪 All Stores' },
                { key: 'GROCERY', label: '🛒 Grocery' },
                { key: 'CAFE', label: '☕ Cafe' },
                { key: 'RESTAURANT', label: '🍽️ Restaurant' },
              ].map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setOrderShopFilter(s.key as any)}
                  className={`px-2.5 py-1 text-[9.5px] font-black rounded-lg transition-all cursor-pointer border ${
                    orderShopFilter === s.key
                      ? 'bg-primary text-white border-primary shadow-2xs'
                      : 'bg-card border-border hover:bg-muted text-text-secondary'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {/* Fulfillment Method Pills */}
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-[10px] font-black uppercase text-text-muted px-1">Type:</span>
              {[
                { key: 'ALL', label: '📦 All Types' },
                { key: 'DELIVERY', label: '🛵 Delivery' },
                { key: 'SELF_PICKUP', label: '🛍️ Self Pickup' },
                { key: 'RETAIL', label: '🏪 Walk-in/Retail' },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setOrderMethodFilter(m.key as any)}
                  className={`px-2.5 py-1 text-[9.5px] font-black rounded-lg transition-all cursor-pointer border ${
                    orderMethodFilter === m.key
                      ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                      : 'bg-card border-border hover:bg-muted text-text-secondary'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Ghatampur 4 Arterial Delivery Routes */}
            <div className="flex items-center gap-1 flex-wrap w-full pt-1.5 border-t border-border/40">
              <span className="text-[10px] font-black uppercase text-text-muted px-1">📍 Delivery Route:</span>
              <button
                type="button"
                onClick={() => setOrderRouteFilter('ALL')}
                className={`px-2.5 py-1 text-[9.5px] font-black rounded-lg transition-all cursor-pointer border ${
                  orderRouteFilter === 'ALL'
                    ? 'bg-primary text-white border-primary shadow-2xs'
                    : 'bg-card border-border hover:bg-muted text-text-secondary'
                }`}
              >
                🚀 All Routes
              </button>
              {(['HAMIRPUR', 'MOOSANAGAR', 'KANPUR', 'JAHANABAD'] as const).map((rKey) => {
                const rInfo = DELIVERY_ROUTES[rKey]
                const isSelected = orderRouteFilter === rKey
                const count = activeRouteCounts[rKey] || 0
                return (
                  <button
                    key={rKey}
                    type="button"
                    onClick={() => setOrderRouteFilter(rKey)}
                    className={`px-2.5 py-1 text-[9.5px] font-black rounded-lg transition-all cursor-pointer border flex items-center gap-1.5 ${
                      isSelected
                        ? rInfo.activeButtonClass
                        : 'bg-card border-border hover:bg-muted text-text-secondary'
                    }`}
                  >
                    <span>{rInfo.emoji} {rInfo.label}</span>
                    {count > 0 && (
                      <span className={`px-1.5 py-0.2 rounded-full text-[8px] font-black ${
                        isSelected ? 'bg-white/25 text-white' : 'bg-primary/10 text-primary'
                      }`}>
                        {count}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* History Orders - Mobile Card View */}
          <div className="md:hidden space-y-2.5 mb-4">
            {(filteredHistoryOrders?.length || 0) === 0 ? (
              <div className="text-center py-8 text-text-secondary text-[11px] font-bold bg-muted/20 rounded-2xl border border-border/40 p-4">
                🎉 No past orders found with these filters.
              </div>
            ) : (
              filteredHistoryOrders.map((o) => (
                <MobileOrderCard
                  key={o.id}
                  order={o}
                  updatingOrderId={updatingOrderId}
                  updatingPaymentId={updatingPaymentId}
                  syncingOrderId={syncingOrderId}
                  onOpenOrderModal={onOpenOrderModal}
                  onUpdateOrderStatus={onUpdateOrderStatus}
                  onTogglePaymentStatus={handleTogglePaymentStatus}
                  onSyncCashfreePayment={handleSyncCashfreePayment}
                  onConvertToCOD={handleConvertToCOD}
                  onSendWhatsAppReminder={handleSendWhatsAppReminder}
                  onStatusSelectChange={handleStatusSelectChange}
                  onCancelOrder={(order) => setCancelConfirmOrder(order)}
                  onRefundOrder={(order) => setRefundOrder(order)}
                  onSendKOT={sendRemotePrintKOT}
                  onShareKitchen={handleShareClick}
                  onPrintInvoice={printCustomerInvoice}
                  sendingKotIds={sendingKotIds}
                  printedKotIds={printedKotIds}
                  onUpdateRoute={handleUpdateOrderRoute}
                />
              ))
            )}
          </div>

          {/* History Orders Table - Desktop View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border text-text-secondary uppercase tracking-wider font-extrabold text-[10px]">
                  <th className="py-2.5 px-3">Order ID &amp; Store</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Address</th>
                  <th className="py-2.5 px-3">Total</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-semibold text-xs opacity-90">
                {(filteredHistoryOrders?.length || 0) === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-6 text-text-secondary text-[11px] font-bold">
                      No history orders in this status.
                    </td>
                  </tr>
                ) : (
                  filteredHistoryOrders.map((o) => {
                    const isPickup = isOrderPickup(o)
                    const storeType = getOrderStoreType(o)

                    return (
                      <tr key={o.id} className="hover:bg-muted/30 transition-colors">
                        <td 
                          className="py-3 px-3 cursor-pointer group/cell"
                          onClick={() => onOpenOrderModal(o)}
                          title="Click to view full order items & details"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-[11px] text-text-primary group-hover/cell:text-primary transition-colors underline decoration-dotted">
                              #{o.readableId || o.id.slice(0, 8)}
                            </span>
                            {o.isCombined && (
                              <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded-md bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/25 flex items-center gap-1 shadow-2xs">
                                🛍️ COMBO (KIRANA + KITCHEN)
                              </span>
                            )}
                          </div>
                          {(o.notes?.toLowerCase().includes('premium') || o.notes?.toLowerCase().includes('thermal') || (o as any).miscFee >= 15 || (o as any).packagingOption === 'PREMIUM' || (o as any).isPremiumPackaging) && (
                            <div className="mt-1">
                              <span className="text-[9px] font-black px-1.5 py-0.5 rounded-md bg-gradient-to-r from-amber-500/20 to-yellow-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 inline-flex items-center gap-1 shadow-2xs">
                                ✨ Premium Pack (+₹15)
                              </span>
                            </div>
                          )}
                          <div className="mt-1 flex items-center gap-1 flex-wrap">
                            {o.isCombined ? (
                              <>
                                <span className="px-1.5 py-0.5 rounded-md bg-blue-500/15 text-blue-700 dark:text-blue-300 font-black text-[8.5px] border border-blue-500/20">
                                  🛒 KIRANA (₹{o.subOrders?.[0]?.total || 0})
                                </span>
                                <span className="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 font-black text-[8.5px] border border-rose-500/20">
                                  🥘 {(o.restaurantName || o.subOrders?.[1]?.shopName || 'KITCHEN').toUpperCase()} (₹{o.subOrders?.[1]?.total || 0})
                                </span>
                              </>
                            ) : (
                              (() => {
                                const displayName = ((o as any).restaurantName || o.shopName || '').trim()
                                const isDarkStoreOrGrocery = storeType === 'GROCERY' || isGroceryOrder(o) || !o.restaurantId || displayName.toLowerCase().includes('dark') || displayName.toLowerCase().includes('grocery')

                                if (isDarkStoreOrGrocery) {
                                  const storeLabel = (displayName && !displayName.toLowerCase().includes('grocery mart') && displayName !== 'FastKirana Grocery') 
                                    ? displayName 
                                    : 'FASTKIRANA DARK STORE'
                                  return (
                                    <span className="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 font-black text-[9px] border border-rose-500/30 truncate max-w-[140px]" title={storeLabel}>
                                      🥘 {storeLabel.toUpperCase()}
                                    </span>
                                  )
                                }
                                if (storeType === 'CAFE') {
                                  return (
                                    <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-black text-[9px] border border-amber-500/30 truncate max-w-[140px]" title={displayName || 'Cafe'}>
                                      ☕ {displayName ? displayName.toUpperCase() : 'CAFE'}
                                    </span>
                                  )
                                }
                                return (
                                  <span className="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 font-black text-[9px] border border-rose-500/30 truncate max-w-[140px]" title={displayName || 'Restaurant'}>
                                    🥘 {displayName ? displayName.toUpperCase() : 'RESTAURANT'}
                                  </span>
                                )
                              })()
                            )}
                          </div>
                          <div className="text-[9px] text-text-muted font-mono mt-0.5" title={o.id}>
                            ID: {o.id.slice(0, 10)}...
                          </div>
                          <div className="text-[9.5px] font-bold text-text-secondary mt-1 flex items-center gap-1">
                            ⏰ {formatOrderTime(o.createdAt)}
                          </div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          {(() => {
                            const method = getOrderMethod(o)
                            if (method === 'RETAIL') {
                              return (
                                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-extrabold text-[9px]">
                                  🏪 WALK-IN RETAIL
                                </span>
                              )
                            }
                            if (method === 'SELF_PICKUP') {
                              return (
                                <span className="px-2 py-0.5 rounded-full bg-purple-600 text-white font-black text-[9.5px] shadow-xs">
                                  🛍️ SELF PICKUP
                                </span>
                              )
                            }
                            return (
                              <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 font-extrabold text-[9px]">
                                🛵 DELIVERY
                              </span>
                            )
                          })()}
                        </td>

                        <td 
                          className="py-3 px-3 cursor-pointer group/cell"
                          onClick={() => onOpenOrderModal(o)}
                          title="Click to view full order items & details"
                        >
                          <div className="font-bold group-hover/cell:text-primary transition-colors">{o.userName || o.user?.name || o.customerName || 'Customer'}</div>
                          <div className="text-[10px] text-text-muted font-normal">{o.userEmail || o.user?.email || ''}</div>
                        </td>
                        <td className="py-3 px-3 text-[11px]">
                          {(() => {
                            const method = getOrderMethod(o)
                            if (method === 'RETAIL') {
                              return (
                                <div>
                                  <div className="font-bold text-[10px] text-amber-600 dark:text-amber-400">
                                    🏪 Walk-in Counter Sale
                                  </div>
                                </div>
                              )
                            }
                            if (method === 'SELF_PICKUP') {
                              return (
                                <div>
                                  <div className="font-bold text-[10px] text-purple-600 dark:text-purple-400">
                                    🛍️ Customer Store Pickup
                                  </div>
                                </div>
                              )
                            }
                            return (
                              <div className="line-clamp-2">{formatAddress(o.address)}</div>
                            )
                          })()}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-bold text-text-primary text-xs">{formatPrice(o.total)}</div>
                          <button
                            type="button"
                            onClick={(e) => handleTogglePaymentStatus(o, e)}
                            disabled={updatingPaymentId === o.id}
                            className="cursor-pointer transition-all active:scale-95 block text-left"
                            title="Click to toggle between PAID and UNPAID / COD"
                          >
                            {o.paymentStatus === 'PAID' ? (
                              o.paymentMethod === 'COD' ? (
                                <span className="inline-flex items-center gap-1 text-[8.5px] font-black uppercase text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 rounded-full mt-0.5 shadow-2xs">
                                  💵 CASH RECEIVED
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[8.5px] font-black uppercase text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 rounded-full mt-0.5 shadow-2xs hover:bg-emerald-500/25">
                                  <span className="h-1 w-1 rounded-full bg-emerald-500" />
                                  📱 ONLINE / UPI ✅
                                </span>
                              )
                            ) : o.paymentStatus === 'PARTIALLY_PAID' ? (
                              <span className="inline-flex items-center gap-1 text-[8.5px] font-black uppercase text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 rounded-full mt-0.5 hover:bg-amber-500/25 shadow-2xs" title="Some sub-orders in this combo are unpaid">
                                ⚠️ PARTIAL ({o.paymentMethod || 'UPI'})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[8.5px] font-black uppercase text-rose-700 dark:text-rose-300 bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.5 rounded-full mt-0.5 hover:bg-rose-500/25">
                                ⏳ {o.paymentMethod || 'COD'} (UNPAID)
                              </span>
                            )}
                          </button>
                          {o.paymentStatus !== 'PAID' && (
                            <button
                              type="button"
                              onClick={(e) => handleSyncCashfreePayment(o, e)}
                              disabled={syncingOrderId === o.id}
                              className="inline-flex items-center gap-1 text-[8px] font-black uppercase text-blue-700 dark:text-blue-300 bg-blue-500/15 border border-blue-500/30 hover:bg-blue-500/25 px-1.5 py-0.5 rounded-full mt-1 transition-all active:scale-95 cursor-pointer shadow-2xs"
                              title="Fetch & verify live payment directly from Cashfree gateway"
                            >
                              {syncingOrderId === o.id ? (
                                <>
                                  <Loader2 className="h-2 w-2 animate-spin text-blue-600" />
                                  <span>Syncing...</span>
                                </>
                              ) : (
                                <span>⚡ Verify Cashfree</span>
                              )}
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${
                            o.status === 'DELIVERED' ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' : 'bg-rose-500/10 text-rose-600 border-rose-500/20'
                          }`}>
                            {o.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenOrderModal(o)}
                              className="px-2 py-1 bg-muted hover:bg-muted/80 text-text-primary border border-border text-[9.5px] font-black rounded-lg transition-all cursor-pointer shadow-2xs"
                            >
                              👁️ Details
                            </button>
                            <button
                              type="button"
                              onClick={() => handleShareClick(o)}
                              className="px-2 py-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[9.5px] font-black rounded-lg transition-all cursor-pointer shadow-2xs"
                              title="Share products-only WhatsApp slip with Kitchen/Mart"
                            >
                              📱 Share
                            </button>
                            <button
                              type="button"
                              onClick={() => printCustomerInvoice(o)}
                              className="px-2 py-1 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 border border-blue-500/20 text-[9.5px] font-black rounded-lg transition-all cursor-pointer shadow-2xs"
                            >
                              📄 Invoice
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cancel Order Confirmation Modal */}
      {cancelConfirmOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <div className="h-12 w-12 rounded-full bg-rose-500/10 flex items-center justify-center text-2xl shrink-0">
                ⚠️
              </div>
              <div>
                <h3 className="text-base font-black text-text-primary">
                  Cancel Order #{cancelConfirmOrder.readableId || cancelConfirmOrder.id.slice(0, 8)}?
                </h3>
                <p className="text-xs text-text-secondary font-medium">Are you sure you want to cancel this order?</p>
              </div>
            </div>

            <div className="bg-zinc-50 dark:bg-zinc-800/50 p-3.5 rounded-xl border border-border/60 text-xs space-y-1">
              <div className="flex justify-between text-text-secondary">
                <span>Customer:</span>
                <span className="font-bold text-text-primary">{cancelConfirmOrder.user?.name || cancelConfirmOrder.user?.email || 'Customer'}</span>
              </div>
              <div className="flex justify-between text-text-secondary">
                <span>Total Amount:</span>
                <span className="font-black text-emerald-600 dark:text-emerald-400">{formatPrice(cancelConfirmOrder.total)}</span>
              </div>
              <div className="flex justify-between text-text-secondary">
                <span>Payment Method:</span>
                <span className="font-bold text-text-primary">{cancelConfirmOrder.paymentMethod || 'COD'}</span>
              </div>
            </div>

            <p className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold leading-relaxed bg-rose-500/5 border border-rose-500/20 p-2.5 rounded-xl">
              ⚠️ Warning: Cancelling will notify the customer and rider immediately. If paid online via Cashfree, please issue a refund from Cashfree Dashboard.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCancelConfirmOrder(null)}
                className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-text-primary text-xs font-bold rounded-xl transition-all cursor-pointer"
              >
                No, Keep Order
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = cancelConfirmOrder.id
                  setCancelConfirmOrder(null)
                  onUpdateOrderStatus(targetId, 'CANCELLED')
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black rounded-xl shadow-md shadow-rose-600/20 transition-all active:scale-95 cursor-pointer"
              >
                Yes, Cancel Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Refund Modal */}
      {refundOrder && (
        <RecordRefundModal
          order={refundOrder}
          isOpen={!!refundOrder}
          onClose={() => setRefundOrder(null)}
          onSuccess={(updated) => {
            // Update local order reference
            refundOrder.refundAmount = updated.refundAmount
            refundOrder.notes = updated.notes
            refundOrder.paymentStatus = updated.paymentStatus
            if (updated.items && refundOrder.items) {
              refundOrder.items = updated.items
            }
            onUpdateOrderStatus(refundOrder.id, refundOrder.status)
          }}
        />
      )}

      {/* Share Outlet Slip Selection Modal for Combined Orders */}
      {shareSelectOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in" onClick={() => setShareSelectOrder(null)}>
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div>
                <h3 className="text-sm font-black text-text-primary">
                  Share Order #{shareSelectOrder.readableId || shareSelectOrder.id.slice(0, 8)}
                </h3>
                <p className="text-xs text-text-muted">Choose slip to send on WhatsApp:</p>
              </div>
              <button
                type="button"
                onClick={() => setShareSelectOrder(null)}
                className="p-1 rounded-lg text-text-muted hover:bg-muted cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  const o = shareSelectOrder
                  setShareSelectOrder(null)
                  shareKitchenOrder(o, 'RESTAURANT')
                }}
                className="w-full flex items-center gap-3 p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-left transition-all active:scale-95 cursor-pointer"
              >
                <span className="text-2xl shrink-0">🍽️</span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-black text-rose-600 dark:text-rose-400">Restaurant Kitchen KOT</p>
                  <p className="text-[11px] text-text-secondary">Send cooked food &amp; chef notes to restaurant</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const o = shareSelectOrder
                  setShareSelectOrder(null)
                  shareKitchenOrder(o, 'GROCERY')
                }}
                className="w-full flex items-center gap-3 p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-left transition-all active:scale-95 cursor-pointer"
              >
                <span className="text-2xl shrink-0">🛒</span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-black text-emerald-600 dark:text-emerald-400">Grocery Mart Packing Slip</p>
                  <p className="text-[11px] text-text-secondary">Send grocery items &amp; address to dark store</p>
                </div>
              </button>
            </div>

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => setShareSelectOrder(null)}
                className="text-xs font-bold text-text-muted hover:text-text-primary transition-all cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
