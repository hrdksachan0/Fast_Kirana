'use client';
import { apiUrl } from '@/lib/api-url';

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { toast } from 'sonner'
import { triggerHaptic } from '@/lib/haptic'
import { getApiErrorMessage } from '@/lib/api-error'
import type { CartItem } from '@/stores/cart-store'
import { Address } from '@/types'
import {
  validateCheckoutEligibility,
  buildOrderPayload,
  DEFAULT_STORE_LAT,
  DEFAULT_STORE_LNG,
  DEFAULT_DELIVERY_RADIUS_KM,
  type SettingsMap,
} from '@/lib/checkout'
import { getDistanceKm } from '@/lib/distance'
import { isCafeProduct } from '@/lib/utils'
import { getRestaurantLocation } from '@/lib/restaurant-location'
import { useUIStore } from '@/stores/ui-store'
import { AddressFormData } from './use-checkout-address'

export interface UseCheckoutPaymentProps {
  items: CartItem[]
  addresses: Address[]
  selectedAddressId: string
  selectedAddress?: Address
  deliveryMethod?: 'DELIVERY' | 'PICKUP'
  scheduledSlot?: string
  appliedCouponCode: string | null
  contactPhone: string
  packagingOption: 'NORMAL' | 'PREMIUM'
  packagingFee: number
  storeSettingsMap: Record<string, string>
  onlyCod: boolean
  deliveryRules: any
  distanceKm: number | null
  orderForSomeone: boolean
  recipientName: string
  recipientPhone: string
  cookingInstruction: string
  addressForm: AddressFormData
  showNewAddressForm: boolean
  setShowNewAddressForm: (val: boolean) => void
  setEditingAddressId: (val: string | null) => void
  setSelectedAddressId: (val: string) => void
  activeCheckoutAddressRef: React.MutableRefObject<{ id: string; addresses: Address[] } | null>
  saveAddressCore: () => Promise<{ savedAddress: Address; newAddresses: Address[] } | null>
  isSavingAddress: boolean
  clearCart: () => void
  storeId?: string | null
}

export function useCheckoutPayment({
  items,
  addresses,
  selectedAddressId,
  selectedAddress,
  deliveryMethod = 'DELIVERY',
  scheduledSlot = 'INSTANT',
  appliedCouponCode,
  contactPhone,
  packagingOption,
  packagingFee,
  storeSettingsMap,
  onlyCod,
  deliveryRules,
  distanceKm,
  orderForSomeone,
  recipientName,
  recipientPhone,
  cookingInstruction,
  addressForm,
  showNewAddressForm,
  setShowNewAddressForm,
  setEditingAddressId,
  setSelectedAddressId,
  activeCheckoutAddressRef,
  saveAddressCore,
  isSavingAddress,
  clearCart,
  storeId,
}: UseCheckoutPaymentProps) {
  const activeStoreIdFromStore = useUIStore((s) => s.activeStoreId)
  const effectiveStoreId = storeId || activeStoreIdFromStore || null
  const router = useRouter()
  const { data: session } = useSession()

  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'UPI' | 'CARD' | 'WALLET'>('COD')
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false)
  const [isPlacingOrder, setIsPlacingOrder] = useState(false)
  const [activePendingOrderId, setActivePendingOrderId] = useState<string | null>(null)
  const [failedPaymentOrder, setFailedPaymentOrder] = useState<{
    id: string
    readableId?: string
    totalAmount: number
    cfOrderId?: string
    pendingPayload?: any
    isPending?: boolean
  } | null>(null)
  const [overlayState, setOverlayState] = useState<'creating-order' | 'preparing-payment' | 'awaiting-payment' | 'verifying-payment' | 'success' | null>(null)
  const [orderReadableId, setOrderReadableId] = useState<string | undefined>(undefined)
  const [trackingUrl, setTrackingUrl] = useState<string | null>(null)

  const navigateToTracking = (orderId: string) => {
    const url = `/order/${orderId}/track`
    setTrackingUrl(url)
    try {
      router.prefetch(url)
    } catch (_) {}
    setTimeout(() => {
      try {
        clearCart()
      } catch (_) {}
      router.replace(url)
      setTimeout(() => {
        if (typeof window !== 'undefined' && window.location.pathname.includes('/checkout')) {
          window.location.assign(url)
        }
      }, 2000)
    }, 850)
  }

  // Preload Payment SDKs
  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && (window as any).Razorpay) {
        resolve(true)
        return
      }
      const script = document.createElement('script')
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.async = true
      script.onload = () => resolve(true)
      script.onerror = () => resolve(false)
      document.body.appendChild(script)
    })
  }

  const loadCashfreeScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && (window as any).Cashfree) {
        resolve(true)
        return
      }
      const script = document.createElement('script')
      script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
      script.onload = () => resolve(true)
      script.onerror = () => resolve(false)
      document.body.appendChild(script)
    })
  }

  useEffect(() => {
    loadRazorpayScript()
    loadCashfreeScript()
  }, [])

  const getOrderNotes = () => {
    const cleanP = recipientPhone.replace(/\D/g, '')
    const orderForNote =
      orderForSomeone && recipientName.trim()
        ? `🎁 Order for: ${recipientName.trim()}${cleanP ? ` (${cleanP})` : ''}`
        : ''
    return [orderForNote, cookingInstruction.trim()].filter(Boolean).join(' | ') || undefined
  }

  const getEffectiveCustomerPhone = (activeSelectedAddress?: Address) => {
    const cleanP = recipientPhone.replace(/\D/g, '')
    if (orderForSomeone && cleanP.length === 10) {
      return cleanP
    }
    return activeSelectedAddress?.phone || addressForm.phone || (session?.user as any)?.phone || ''
  }

  const handlePlaceOrder = async (
    overrideMethod?: 'COD' | 'UPI' | 'CARD' | 'WALLET',
    overrideAddressId?: string,
    overrideAddresses?: Address[]
  ) => {
    const selectedMethod = overrideMethod || paymentMethod
    const activeAddresses = overrideAddresses || addresses
    const activeAddressId = overrideAddressId || selectedAddressId
    const activeSelectedAddress =
      activeAddresses.find((a) => a.id === activeAddressId) || selectedAddress

    setIsPlacingOrder(true)
    setOverlayState('creating-order')
    try {
      const settingsUrl = effectiveStoreId && effectiveStoreId !== 'all'
        ? `/api/settings?storeId=${encodeURIComponent(effectiveStoreId)}`
        : '/api/settings'
      const settingsRes = await fetch(settingsUrl, { cache: 'no-store' })
      const settings: SettingsMap = await settingsRes.json()

      const validation = await validateCheckoutEligibility({
        items: items.map((i) => ({ product: i.product as CartItem['product'] })),
        addresses: activeAddresses,
        selectedAddressId: activeAddressId,
        deliveryMethod,
        settings,
      })

      if (!validation.valid) {
        triggerHaptic('warning')
        toast.error(validation.error!)
        setIsPlacingOrder(false)
        setOverlayState(null)
        return
      }

      const effectiveCustomerPhone = getEffectiveCustomerPhone(activeSelectedAddress)
      const finalNotes = getOrderNotes()

      const payload = buildOrderPayload({
        finalAddressId: validation.finalAddressId!,
        paymentMethod: selectedMethod,
        items,
        deliveryMethod,
        scheduledSlot,
        appliedCouponCode,
        customerPhone: effectiveCustomerPhone,
        contactPhone,
        packagingOption,
        packagingFee,
        userId: session?.user?.id || undefined,
        userPhone: (session?.user as any)?.phone || undefined,
        isOrderForSomeone: Boolean(orderForSomeone),
        receiverName: orderForSomeone ? recipientName.trim() : undefined,
        receiverPhone: orderForSomeone ? recipientPhone.replace(/\D/g, '') : undefined,
        storeId: effectiveStoreId,
      })

      const res = await fetch(`${apiUrl()}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          storeId: effectiveStoreId || undefined,
          existingOrderId: activePendingOrderId || undefined,
          notes: finalNotes,
        }),
      })

      const data = await res.json()

      if (res.ok) {
        const targetOrderId = data.id || data.orderId || data.order?.id || data.orders?.[0]?.id || data.readableId
        const displayReadableId = data.readableId || data.order?.readableId || data.orders?.[0]?.readableId || (typeof targetOrderId === 'string' ? targetOrderId.slice(0, 8) : undefined)

        triggerHaptic('success')
        setOrderReadableId(displayReadableId)
        setOverlayState('success')

        // Play success chime
        try {
          const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext
          if (AudioContextClass) {
            const ctx = new AudioContextClass()
            const now = ctx.currentTime
            const osc = ctx.createOscillator()
            const gain = ctx.createGain()
            osc.type = 'triangle'
            osc.frequency.setValueAtTime(880, now)
            gain.gain.setValueAtTime(0.12, now)
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5)
            osc.connect(gain)
            gain.connect(ctx.destination)
            osc.start(now)
            osc.stop(now + 0.5)
          }
        } catch (_) {}

        // Clear cart and redirect smoothly to Live Order Tracker
        navigateToTracking(targetOrderId)
      } else {
        setOverlayState(null)
        toast.error(getApiErrorMessage(data, 'Failed to place order'))
        setIsPlacingOrder(false)
      }
    } catch (err) {
      setOverlayState(null)
      toast.error(getApiErrorMessage(err, 'Connection error. Please try again.'))
      setIsPlacingOrder(false)
    }
  }

  const handleCashfreeCheckout = async (
    overrideMethod?: 'COD' | 'UPI' | 'CARD' | 'WALLET',
    overrideAddressId?: string,
    overrideAddresses?: Address[],
    grandTotal?: number
  ) => {
    const selectedMethod = overrideMethod || paymentMethod
    const activeAddresses = overrideAddresses || addresses
    const activeAddressId = overrideAddressId || selectedAddressId
    const activeSelectedAddress =
      activeAddresses.find((a) => a.id === activeAddressId) || selectedAddress


    setIsPlacingOrder(true)
    setOverlayState('preparing-payment')
    try {
      const settingsUrl = effectiveStoreId && effectiveStoreId !== 'all'
        ? `/api/settings?storeId=${encodeURIComponent(effectiveStoreId)}`
        : '/api/settings'
      const settingsRes = await fetch(settingsUrl, { cache: 'no-store' })
      const settings: SettingsMap = await settingsRes.json()

      const validation = await validateCheckoutEligibility({
        items: items.map((i) => ({ product: i.product as CartItem['product'] })),
        addresses: activeAddresses,
        selectedAddressId: activeAddressId,
        deliveryMethod,
        settings,
      })

      if (!validation.valid) {
        triggerHaptic('warning')
        toast.error(validation.error!)
        setIsPlacingOrder(false)
        setOverlayState(null)
        return
      }

      const effectiveCustomerPhone = getEffectiveCustomerPhone(activeSelectedAddress)
      const finalNotes = getOrderNotes()

      // Build the order payload (but DON'T create the order yet)
      const payload = buildOrderPayload({
        finalAddressId: validation.finalAddressId!,
        paymentMethod: selectedMethod,
        items,
        deliveryMethod,
        scheduledSlot,
        appliedCouponCode,
        customerPhone: effectiveCustomerPhone,
        contactPhone,
        packagingOption,
        packagingFee,
        userId: session?.user?.id || undefined,
        userPhone: (session?.user as any)?.phone || undefined,
        isOrderForSomeone: Boolean(orderForSomeone),
        receiverName: orderForSomeone ? recipientName.trim() : undefined,
        receiverPhone: orderForSomeone ? recipientPhone.replace(/\D/g, '') : undefined,
        storeId: effectiveStoreId,
      })

      // Calculate total for Cashfree payment
      // Use grandTotal from caller (checkout page) if available, otherwise estimate from cart
      let paymentAmount = grandTotal || 0
      if (!paymentAmount || paymentAmount <= 0) {
        const sub = items.reduce((sum, item) => sum + (item.product.price * item.quantity), 0)
        const effectivePackFee = deliveryMethod === 'PICKUP' ? 0 : (packagingFee > 0 ? packagingFee : (packagingOption === 'PREMIUM' ? 15 : 5))
        paymentAmount = sub + effectivePackFee
      }

      // Free order edge case: skip Cashfree entirely, place order directly
      if (paymentAmount <= 0) {
        const orderRes = await fetch(`${apiUrl()}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            storeId: effectiveStoreId || undefined,
            notes: finalNotes,
            paymentStatus: 'PAID',
            paymentId: `FREE_PROMO_${Date.now()}`,
          }),
        })
        const orderData = await orderRes.json()
        if (orderRes.ok) {
          const targetOrderId = orderData.id || orderData.orderId || orderData.order?.id || orderData.orders?.[0]?.id || orderData.readableId
          const displayReadableId = orderData.readableId || orderData.order?.readableId || (typeof targetOrderId === 'string' ? targetOrderId.slice(0, 8) : undefined)

          triggerHaptic('success')
          setOrderReadableId(displayReadableId)
          setOverlayState('success')
          toast.success('🎉 Order placed successfully! (100% Free Promo)')
          setTimeout(() => {
            clearCart()
            window.location.replace(`/order/${targetOrderId}/track`)
          }, 1200)
        } else {
          setOverlayState(null)
          toast.error(getApiErrorMessage(orderData, 'Failed to place order'))
          setIsPlacingOrder(false)
        }
        return
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 1. ATTEMPT RAZORPAY CHECKOUT (Active Gateway)
      // ═══════════════════════════════════════════════════════════════════════
      const userName = (session?.user as any)?.name || 'FastKirana Customer'
      const userEmail = (session?.user as any)?.email || undefined
      const userPhone = effectiveCustomerPhone || (session?.user as any)?.phone || '9999999999'

      try {
        const rzpRes = await fetch(`${apiUrl()}/api/payment/initiate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            amount: paymentAmount,
            customerPhone: userPhone,
            customerEmail: userEmail,
            customerName: userName,
            note: `FastMinute Checkout ₹${paymentAmount}`,
            orderPayload: {
              ...payload,
              amount: paymentAmount,
              customerPhone: userPhone,
              customerEmail: userEmail,
              customerName: userName,
            },
          }),
        })

        if (rzpRes.ok) {
          const rzpData = await rzpRes.json()
          if (rzpData?.orderId) {
            const loaded = await loadRazorpayScript()
            if (loaded && typeof window !== 'undefined' && (window as any).Razorpay) {
              const rzpOrderId = rzpData.orderId
              const rzpTag = `[RZP_ORDER:${rzpOrderId}]`
              const notesWithRzp = finalNotes ? `${finalNotes} | ${rzpTag}` : rzpTag
              const pendingRzpPayload = {
                ...payload,
                storeId: effectiveStoreId || undefined,
                notes: notesWithRzp,
              }

              const rzpOptions = {
                key: rzpData.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || 'rzp_live_TRvyzlqHiRGWbr',
                amount: rzpData.amountPaise,
                currency: 'INR',
                name: 'FastMinute',
                description: 'Fresh Grocery & Food Delivery',
                order_id: rzpOrderId,
                prefill: {
                  name: userName,
                  contact: userPhone,
                  email: userEmail,
                },
                theme: {
                  color: '#00A344',
                },
                handler: async function (response: any) {
                  setOverlayState('verifying-payment')
                  try {
                    const verifyRes = await fetch(`${apiUrl()}/api/payment/razorpay/verify`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        orderId: rzpOrderId,
                        razorpay_order_id: response.razorpay_order_id || rzpOrderId,
                        razorpay_payment_id: response.razorpay_payment_id,
                        razorpay_signature: response.razorpay_signature,
                      }),
                    })

                    const verifyData = await verifyRes.json()
                    const autoOrderId = verifyData?.serverOrderId || verifyData?.orderId
                    const autoReadableId = verifyData?.readableId || autoOrderId

                    if (verifyRes.ok && verifyData?.isPaid && autoOrderId) {
                      triggerHaptic('success')
                      if (autoReadableId) {
                        setOrderReadableId(autoReadableId)
                      }
                      setOverlayState('success')
                      toast.success('🎉 Payment Verified & Order Placed!')
                      setTimeout(() => {
                        clearCart()
                        window.location.replace(`/order/${autoOrderId}/track`)
                      }, 600)
                      return
                    }

                    const orderRes = await fetch(`${apiUrl()}/api/orders`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        ...pendingRzpPayload,
                        paymentMethod: 'UPI',
                        paymentStatus: 'PAID',
                        paymentId: response.razorpay_payment_id,
                        razorpay_payment_id: response.razorpay_payment_id,
                        razorpay_order_id: response.razorpay_order_id || rzpOrderId,
                      }),
                    })

                    const orderData = await orderRes.json()
                    const finalOrderId = orderData?.id || orderData?.orderId || orderData?.order?.id || orderData?.orders?.[0]?.id || autoOrderId || rzpOrderId
                    const finalReadableId = orderData?.readableId || orderData?.order?.readableId || orderData?.orders?.[0]?.readableId || autoReadableId || finalOrderId

                    if (orderRes.ok || autoOrderId) {
                      triggerHaptic('success')
                      if (finalReadableId) {
                        setOrderReadableId(finalReadableId)
                      }
                      setOverlayState('success')
                      toast.success('🎉 Payment Verified & Order Placed!')
                      setTimeout(() => {
                        clearCart()
                        window.location.replace(`/order/${finalOrderId}/track`)
                      }, 600)
                    } else {
                      toast.error('Order creation failed after payment. Please contact support.')
                      setIsPlacingOrder(false)
                      setOverlayState(null)
                    }
                  } catch (createErr) {
                    toast.error('Error recording payment. Please contact support.')
                    setIsPlacingOrder(false)
                    setOverlayState(null)
                  }
                },
                modal: {
                  ondismiss: function () {
                    setIsPlacingOrder(false)
                    setOverlayState(null)
                    setFailedPaymentOrder({
                      id: '',
                      totalAmount: paymentAmount,
                      pendingPayload: pendingRzpPayload,
                      isPending: false,
                    })
                  },
                },
              }

              const rzp = new (window as any).Razorpay(rzpOptions)
              rzp.on('payment.failed', function () {
                setIsPlacingOrder(false)
                setOverlayState(null)
                setFailedPaymentOrder({
                  id: '',
                  totalAmount: paymentAmount,
                  pendingPayload: pendingRzpPayload,
                  isPending: false,
                })
              })
              setOverlayState('awaiting-payment')
              rzp.open()
              return
            }
          }
        }
      } catch (rzpErr) {
        console.warn('Razorpay checkout attempt note:', rzpErr)
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 2. FALLBACK: Create Cashfree payment session with amount (no DB order)
      // ═══════════════════════════════════════════════════════════════════════

      const cfRes = await fetch(`${apiUrl()}/api/payment/cashfree/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: paymentAmount,
          customerPhone: userPhone,
          customerEmail: userEmail,
          customerName: userName,
          note: `FastMinute Checkout ₹${paymentAmount}`,
          orderPayload: {
            ...payload,
            storeId: effectiveStoreId || undefined,
            notes: finalNotes,
            userId: (session?.user as any)?.id,
            userPhone,
            userName,
            phone: userPhone,
            customerName: userName,
          },
        }),
      })

      const cfData = await cfRes.json()

      if (!cfRes.ok || !cfData.paymentSessionId) {
        console.warn('Cashfree session failed:', cfData.error || cfData.detail)
        toast.error(getApiErrorMessage(cfData, 'Cashfree payment session could not be created.'))
        setIsPlacingOrder(false)
        setOverlayState(null)
        return
      }

      const loaded = await loadCashfreeScript()
      if (!loaded || !(window as any).Cashfree) {
        console.warn('Cashfree SDK failed to load')
        toast.error('Payment gateway SDK failed to load.')
        setIsPlacingOrder(false)
        setOverlayState(null)
        return
      }

      const cashfree = (window as any).Cashfree({
        mode: process.env.NEXT_PUBLIC_CASHFREE_ENV === 'SANDBOX' ? 'sandbox' : 'production',
      })

      // Store payload for post-payment order creation
      const cfTag = `[CF_ORDER:${cfData.orderId}]`
      const notesWithCf = finalNotes ? `${finalNotes} | ${cfTag}` : cfTag
      const pendingPayload = {
        ...payload,
        storeId: effectiveStoreId || undefined,
        notes: notesWithCf,
      }

      // 🛡️ Pre-save draft order in localStorage before opening Cashfree modal
      // If customer gets redirected to /checkout/verify?cf_order_id=..., verify page can instantly build & place the DB order!
      try {
        const draftStorage = {
          payload: pendingPayload,
          cfOrderId: cfData.orderId,
          amount: paymentAmount,
          timestamp: Date.now(),
        }
        localStorage.setItem(`fk_draft_order_${cfData.orderId}`, JSON.stringify(draftStorage))
        localStorage.setItem('fk_latest_cashfree_draft', JSON.stringify(draftStorage))
      } catch (_) {}

      let paymentSuccess = false
      let isVerifyingOrCreating = false

      // ═══════════════════════════════════════════════════════════════════════
      // POST-PAYMENT: Verify & create order in DB only after PAID
      // ═══════════════════════════════════════════════════════════════════════
      let pollCount = 0
      let lastKnownStatus = 'PENDING'
      const checkVerificationAndCreateOrder = async () => {
        if (paymentSuccess || isVerifyingOrCreating) return true
        isVerifyingOrCreating = true
        try {
          const verifyRes = await fetch(`${apiUrl()}/api/payment/cashfree/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: cfData.orderId, cfOrderId: cfData.orderId }),
          })
          const verifyData = await verifyRes.json()
          if (verifyData?.paymentStatus) {
            lastKnownStatus = String(verifyData.paymentStatus).toUpperCase()
          }
          if (verifyRes.ok && (verifyData.paymentStatus === 'PAID' || verifyData.isPaid === true)) {
            paymentSuccess = true
            clearInterval(pollTimer)
            document.removeEventListener('visibilitychange', handleVisibilityChange)

            // Payment verified! Now ensure order exists in DB & navigate cleanly to success
            setOverlayState('creating-order')
            const resolvedPaymentId = verifyData.cfPaymentId || verifyData.paymentId || `CF_${cfData.orderId}`

            let orderData: any = null

            // Fast sync with backend (backend early-idempotency resolves existing order in <50ms)
            try {
              const orderRes = await fetch(`${apiUrl()}/api/orders`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...pendingPayload,
                  paymentStatus: 'PAID',
                  paymentId: resolvedPaymentId,
                  cfOrderId: cfData.orderId,
                }),
              })
              orderData = await orderRes.json()
            } catch (orderErr) {
              console.warn('Order sync note:', orderErr)
            }

            // Target Order ID: orderData?.id or verifyData.orderId (auto-recovered) or cfData.orderId
            const finalOrderId = orderData?.id || orderData?.orderId || orderData?.order?.id || orderData?.orders?.[0]?.id || verifyData?.orderId || cfData.orderId
            const finalReadableId = orderData?.readableId || orderData?.order?.readableId || orderData?.orders?.[0]?.readableId || verifyData?.readableId || finalOrderId

            triggerHaptic('success')
            if (finalReadableId) {
              setOrderReadableId(finalReadableId)
            }
            setOverlayState('success')
            toast.success('🎉 Payment Verified & Order Placed!')

            // Seamless immediate transition to Order Success Screen
            setTimeout(() => {
              clearCart()
              window.location.replace(`/order/${finalOrderId}/track`)
            }, 600)
            return true
          }
        } catch (_) {
        } finally {
          if (!paymentSuccess) {
            isVerifyingOrCreating = false
          }
        }
        return false
      }

      const pollTimer = setInterval(async () => {
        pollCount++
        if (pollCount > 100 || paymentSuccess) {
          clearInterval(pollTimer)
          return
        }
        await checkVerificationAndCreateOrder()
      }, 2000)

      const handleVisibilityChange = async () => {
        if (document.visibilityState === 'visible') {
          setOverlayState('verifying-payment')
          await checkVerificationAndCreateOrder()
        }
      }
      document.addEventListener('visibilitychange', handleVisibilityChange)

      // Signal awaiting payment state before modal opens
      setOverlayState('awaiting-payment')

      try {
        const result = await cashfree.checkout({
          paymentSessionId: cfData.paymentSessionId,
          redirectTarget: '_modal',
        })

        // When user returns or modal dismisses, aggressively verify payment with backoff
        setOverlayState('verifying-payment')
        let isVerified = false
        for (let attempt = 0; attempt < 12; attempt++) {
          isVerified = await checkVerificationAndCreateOrder()
          if (isVerified || paymentSuccess) break
          if (lastKnownStatus === 'FAILED' || lastKnownStatus === 'CANCELLED' || lastKnownStatus === 'USER_DROPPED' || lastKnownStatus === 'EXPIRED') {
            break
          }
          await new Promise((resolve) => setTimeout(resolve, 800 + (attempt * 200)))
        }

        if (!isVerified && !paymentSuccess) {
          clearInterval(pollTimer)
          document.removeEventListener('visibilitychange', handleVisibilityChange)
          setIsPlacingOrder(false)
          setOverlayState(null)
          if (result?.error) {
            console.log('Cashfree modal closed with note:', result.error)
          }
          triggerHaptic('warning')
          const isPending = lastKnownStatus !== 'FAILED' && lastKnownStatus !== 'CANCELLED' && lastKnownStatus !== 'USER_DROPPED' && lastKnownStatus !== 'EXPIRED'
          // Show recovery options with proper pending state
          setFailedPaymentOrder({
            id: '', // No DB order exists
            totalAmount: paymentAmount,
            cfOrderId: cfData.orderId,
            pendingPayload,
            isPending,
          })
        }
      } catch (checkoutErr) {
        console.warn('Cashfree checkout modal error:', checkoutErr)
        setOverlayState('verifying-payment')
        let isVerified = false
        for (let attempt = 0; attempt < 10; attempt++) {
          isVerified = await checkVerificationAndCreateOrder()
          if (isVerified || paymentSuccess) break
          if (lastKnownStatus === 'FAILED' || lastKnownStatus === 'CANCELLED' || lastKnownStatus === 'USER_DROPPED' || lastKnownStatus === 'EXPIRED') {
            break
          }
          await new Promise((resolve) => setTimeout(resolve, 800 + (attempt * 200)))
        }

        if (!isVerified && !paymentSuccess) {
          clearInterval(pollTimer)
          document.removeEventListener('visibilitychange', handleVisibilityChange)
          setIsPlacingOrder(false)
          setOverlayState(null)
          const isPending = lastKnownStatus !== 'FAILED' && lastKnownStatus !== 'CANCELLED' && lastKnownStatus !== 'USER_DROPPED' && lastKnownStatus !== 'EXPIRED'
          setFailedPaymentOrder({
            id: '',
            totalAmount: paymentAmount,
            cfOrderId: cfData.orderId,
            pendingPayload,
            isPending,
          })
        }
      }
    } catch (err) {
      console.error('Error during Cashfree checkout:', err)
      toast.error('An unexpected error occurred during checkout.')
      setIsPlacingOrder(false)
      setOverlayState(null)
    }
  }

  const handlePlaceOrderClick = async () => {
    if (isPlacingOrder || isSavingAddress) return

    let effectiveAddressId = selectedAddressId
    let effectiveAddresses = addresses

    if (showNewAddressForm) {
      const hasEnteredStreet = addressForm.street && addressForm.street.trim().length > 0
      if (hasEnteredStreet) {
        const result = await saveAddressCore()
        if (!result) {
          const el = document.getElementById('new-address-form')
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          return
        }
        effectiveAddressId = result.savedAddress.id
        effectiveAddresses = result.newAddresses
      } else if (addresses.length > 0) {
        setShowNewAddressForm(false)
        setEditingAddressId(null)
        effectiveAddressId = selectedAddressId || addresses[0].id
        setSelectedAddressId(effectiveAddressId)
      } else {
        triggerHaptic('warning')
        toast.error('Please enter your delivery address')
        const el = document.getElementById('new-address-form')
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
    }

    activeCheckoutAddressRef.current = { id: effectiveAddressId, addresses: effectiveAddresses }

    if (deliveryMethod === 'DELIVERY') {
      const targetId =
        effectiveAddressId || (effectiveAddresses.length > 0 ? effectiveAddresses[0].id : '')
      if (!targetId) {
        triggerHaptic('warning')
        toast.error('Please select or add a delivery address')
        const el = document.getElementById('address-section')
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }

      const activeAddress = effectiveAddresses.find((a) => a.id === targetId)

      if (deliveryRules && !deliveryRules.isServiceable) {
        triggerHaptic('warning')
        toast.error(
          deliveryRules.reason ||
          `Your address is outside our delivery zone (${distanceKm?.toFixed(1) || ''} km away).`
        )
        return
      }

      if (
        activeAddress &&
        activeAddress.lat &&
        activeAddress.lng &&
        storeSettingsMap.store_lat &&
        storeSettingsMap.store_lng
      ) {
        const storeLatVal = parseFloat(storeSettingsMap.store_lat) || DEFAULT_STORE_LAT
        const storeLngVal = parseFloat(storeSettingsMap.store_lng) || DEFAULT_STORE_LNG
        const hasGrocery = items.some((i) => !isCafeProduct(i.product))
        const hasRest = items.some((i) => isCafeProduct(i.product))

        if (hasGrocery) {
          const maxDist = parseFloat(
            storeSettingsMap.delivery_radius || String(DEFAULT_DELIVERY_RADIUS_KM)
          )
          const dist = getDistanceKm(storeLatVal, storeLngVal, activeAddress.lat, activeAddress.lng)
          if (dist > maxDist) {
            triggerHaptic('warning')
            toast.error(
              `Your address is outside our grocery delivery zone (${dist.toFixed(1)} km away). We deliver only up to ${maxDist} km.`
            )
            return
          }
        }

        if (hasRest) {
          const firstRestItem = items.find((i) => isCafeProduct(i.product))
          const restLoc = getRestaurantLocation(firstRestItem?.product, storeLatVal, storeLngVal)
          if (restLoc) {
            const rDist = getDistanceKm(restLoc.lat, restLoc.lng, activeAddress.lat, activeAddress.lng)
            if (rDist > restLoc.deliveryRadiusKm) {
              triggerHaptic('warning')
              toast.error(
                `Your address is outside ${restLoc.name}'s delivery zone (${rDist.toFixed(1)} km away). Delivery from this restaurant is limited to ${restLoc.deliveryRadiusKm.toFixed(0)} km.`
              )
              return
            }
          }
        }
      }
    }

    if (orderForSomeone) {
      if (!recipientName.trim()) {
        triggerHaptic('warning')
        toast.error('Please enter recipient name')
        const el = document.getElementById('order-for-someone-section')
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
      const cleanP = recipientPhone.replace(/\D/g, '')
      if (cleanP && cleanP.length !== 10) {
        triggerHaptic('warning')
        toast.error('Please enter a valid 10-digit mobile number')
        const el = document.getElementById('order-for-someone-section')
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return
      }
    }

    if (onlyCod) {
      setPaymentMethod('COD')
      handlePlaceOrder('COD', effectiveAddressId, effectiveAddresses)
    } else {
      triggerHaptic('light')
      setIsPaymentModalOpen(true)
    }
  }

  const handleRecheckStatus = async () => {
    if (!failedPaymentOrder?.cfOrderId) return
    setIsPlacingOrder(true)
    setOverlayState('verifying-payment')
    try {
      const verifyRes = await fetch(`${apiUrl()}/api/payment/cashfree/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: failedPaymentOrder.cfOrderId,
          cfOrderId: failedPaymentOrder.cfOrderId,
        }),
      })
      const verifyData = await verifyRes.json()
      if (verifyRes.ok && (verifyData.paymentStatus === 'PAID' || verifyData.isPaid === true)) {
        toast.success('🎉 Payment verified as PAID! Placing order...')
        const resolvedPaymentId =
          verifyData.cfPaymentId || verifyData.paymentId || `CF_${failedPaymentOrder.cfOrderId}`
        const pendingPl = failedPaymentOrder.pendingPayload || {}
        const orderRes = await fetch(`${apiUrl()}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...pendingPl,
            paymentStatus: 'PAID',
            paymentMethod: 'UPI',
            paymentId: resolvedPaymentId,
            cfOrderId: failedPaymentOrder.cfOrderId,
          }),
        })
        const orderData = await orderRes.json()
        const targetId = orderData?.id || orderData?.order?.id || verifyData?.orderId || failedPaymentOrder.cfOrderId
        if (targetId) {
          clearCart()
          triggerHaptic('success')
          setFailedPaymentOrder(null)
          window.location.replace(`/order/${targetId}/track`)
          return
        }
      } else {
        toast.info(verifyData?.message || 'Payment confirmation is still pending with your bank.')
      }
    } catch (_) {
      toast.error('Network check failed. Please try again.')
    } finally {
      setIsPlacingOrder(false)
      setOverlayState(null)
    }
  }

  return {
    paymentMethod,
    setPaymentMethod,
    isPaymentModalOpen,
    setIsPaymentModalOpen,
    isPlacingOrder,
    activePendingOrderId,
    failedPaymentOrder,
    setFailedPaymentOrder,
    overlayState,
    setOverlayState,
    orderReadableId,
    trackingUrl,
    clearCart,
    handlePlaceOrder,
    handleCashfreeCheckout,
    handlePlaceOrderClick,
    handleRecheckStatus,
  }
}
