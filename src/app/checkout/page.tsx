'use client';
import { apiUrl } from '@/lib/api-url';

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useCart } from '@/hooks/use-cart'
import { useCartStore } from '@/stores/cart-store'
import { useUIStore } from '@/stores/ui-store'
import { toast } from 'sonner'
import { ShieldCheck, ArrowLeft } from 'lucide-react'
import { isProductStoreClosed } from '@/lib/utils'

// Hooks
import { useCheckoutSettings } from '@/hooks/checkout/use-checkout-settings'
import { useCheckoutAddress } from '@/hooks/checkout/use-checkout-address'
import { useCheckoutPricing } from '@/hooks/checkout/use-checkout-pricing'
import { useCheckoutPayment } from '@/hooks/checkout/use-checkout-payment'

// Components
import {
  EmptyCartScreen,
  InventoryIssueScreen,
  StoreClosedScreen,
} from '@/components/checkout/checkout-barrier-screens'
import { CheckoutAddressSection } from '@/components/checkout/address/checkout-address-section'
import { OrderForSomeoneCard } from '@/components/checkout/order-for-someone-card'
import { CheckoutCartReview } from '@/components/checkout/checkout-cart-review'
import { CheckoutBillSummary } from '@/components/checkout/checkout-bill-summary'
import { CheckoutMobileBar } from '@/components/checkout/checkout-mobile-bar'
import { PaymentSelectionModal } from '@/components/checkout/payment-selection-modal'
import { PaymentFailedCodModal } from '@/components/checkout/payment-failed-cod-modal'
import { CheckoutProcessingOverlay } from '@/components/checkout/checkout-processing-overlay'
import { SessionVerifySheet } from '@/components/checkout/session-verify-sheet'
import { useSwipeBack } from '@/components/shared/swipe-back-wrapper'

export default function CheckoutPage() {
  const router = useRouter()
  const { swipeHandlers, swipeStyle } = useSwipeBack({ onBack: () => router.back() })
  const {
    items,
    removeItem,
    clearCart,
    getSubtotal,
    getSavings,
    getMrpTotal,
    updateQuantity,
    updateCartProduct,
  } = useCart()
  const activeStoreId = useUIStore((s) => s.activeStoreId)
  const activeCity = useUIStore((s) => s.activeCity) || 'Local'

  // 1. Settings & Store Config Hook
  const settings = useCheckoutSettings(activeStoreId)
  const {
    storeSettingsMap,
    isSettingsLoading,
    storeLat,
    storeLng,
    deliveryRadius,
    onlyCod,
    groceryMartOpen,
    cafeOpen,
    restaurantOpen,
    contactPhone,
    groceryThreshold,
    taxRate,
    miscFeeLabel,
  } = settings

  // 2. Address & Geolocation Hook
  const addressHook = useCheckoutAddress({
    storeLat,
    storeLng,
    deliveryRadius,
    storeSettingsMap,
  })
  const {
    addresses,
    selectedAddressId,
    setSelectedAddressId,
    selectedAddress,
    isAddressesLoading,
    showNewAddressForm,
    setShowNewAddressForm,
    isSavingAddress,
    editingAddressId,
    setEditingAddressId,
    isChangingAddress,
    setIsChangingAddress,
    showMapPicker,
    setShowMapPicker,
    isDetectingLocation,
    addressForm,
    setAddressForm,
    activeCheckoutAddressRef,
    handleDetectLocationForCheckout,
    saveAddressCore,
    handleSaveAddress,
    handleEditAddressClick,
    handleCancelAddressForm,
    handleUpdateAddressCoordinates,
  } = addressHook

  // 3. User Order Inputs
  const [cookingInstruction, setCookingInstruction] = useState('')
  const [orderForSomeone, setOrderForSomeone] = useState(false)
  const [recipientName, setRecipientName] = useState('')
  const [recipientPhone, setRecipientPhone] = useState('')
  const [packagingOption, setPackagingOption] = useState<'NORMAL' | 'PREMIUM'>('NORMAL')

  // 4. Cart Live Validation on Mount
  useEffect(() => {
    async function validateCartOnCheckout() {
      if (items.length === 0) return
      try {
        const storeParam = activeStoreId && activeStoreId !== 'all' ? `?storeId=${encodeURIComponent(activeStoreId)}` : ''
        const res = await fetch(`${apiUrl()}/api/products/validate-cart${storeParam}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items, storeId: activeStoreId || undefined }),
        })
        if (res.ok) {
          const data = await res.json()
          if (data.hasChanges && data.updates.length > 0) {
            data.updates.forEach((update: any) => {
              if (update.type === 'OUT_OF_STOCK') {
                removeItem(update.productId, update.name)
                toast.error(
                  `"${update.name}" is currently out of stock and was removed from your cart.`,
                  {
                    id: `checkout-out-of-stock-${update.productId}`,
                    duration: 6000,
                  }
                )
              } else if (update.type === 'QUANTITY_CAP') {
                updateQuantity(update.productId, update.name, update.newVal)
                toast.warning(
                  `Quantity for "${update.name}" was reduced to ${update.newVal} (max stock).`,
                  {
                    id: `checkout-qty-cap-${update.productId}`,
                  }
                )
              } else if (update.type === 'PRICE_UPDATE') {
                updateCartProduct(update.productId, { price: update.newVal })
                toast.info(`Price for "${update.name}" updated to ₹${update.newVal}.`, {
                  id: `checkout-price-update-${update.productId}`,
                })
              } else if (update.type === 'MRP_UPDATE') {
                updateCartProduct(update.productId, { mrp: update.newVal })
              } else if (update.type === 'RESTAURANT_UPDATE') {
                updateCartProduct(update.productId, { restaurant: update.newVal })
              }
            })
          }
        }
      } catch (err) {
        console.error('Error validating cart on checkout mount:', err)
      }
    }

    validateCartOnCheckout()
  }, [])

  // 5. Pricing & Discounts Calculation Hook
  const pricing = useCheckoutPricing({
    items,
    subtotal: getSubtotal(),
    mrpTotal: getMrpTotal(),
    savings: getSavings(),
    selectedAddress,
    settings,
    packagingOption,
  })

  // 6. Payment & Order Execution Hook
  const payment = useCheckoutPayment({
    items,
    addresses,
    selectedAddressId,
    selectedAddress,
    appliedCouponCode: pricing.appliedCoupon?.code || null,
    contactPhone,
    packagingOption,
    packagingFee: pricing.packagingFee,
    storeSettingsMap,
    onlyCod,
    deliveryRules: pricing.deliveryRules,
    distanceKm: pricing.distanceKm,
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
    storeId: activeStoreId,
  })

  // Early Return Barriers
  const validItems = items.filter((item) => item && item.product)

  if (!payment.isPlacingOrder && !payment.overlayState && (items.length === 0 || validItems.length === 0)) {
    return <EmptyCartScreen />
  }

  const hasInventoryIssues = validItems.some(
    (item) =>
      item.quantity > (item.product.stock ?? 0) ||
      (item.product.stock ?? 0) <= 0 ||
      item.product.isAvailable === false
  )

  if (hasInventoryIssues && !isSettingsLoading) {
    return (
      <InventoryIssueScreen
        items={validItems}
        removeItem={removeItem}
        updateQuantity={updateQuantity}
      />
    )
  }

  const closedItems = validItems.filter((item) =>
    isProductStoreClosed(item.product, { groceryMartOpen, cafeOpen, restaurantOpen })
  )

  if (closedItems.length > 0 && !isSettingsLoading) {
    return <StoreClosedScreen closedItems={closedItems} removeItem={removeItem} />
  }

  return (
    <div {...swipeHandlers} style={swipeStyle} className="bg-slate-50/70 dark:bg-zinc-950 pb-28 sm:pb-6">
      {/* Sticky Blinkit-Style Checkout Header */}
      <div className="sticky top-0 z-30 md:static bg-white dark:bg-zinc-950 border-b border-zinc-200/80 dark:border-zinc-800/90 px-3 sm:px-4 py-2.5 md:bg-transparent md:border-b-0 md:pt-4">
        <div className="container mx-auto max-w-5xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => router.back()}
              className="md:hidden flex w-8 h-8 rounded-full bg-zinc-100/90 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 items-center justify-center transition-colors cursor-pointer active:scale-90 shrink-0"
              aria-label="Go back"
            >
              <ArrowLeft size={17} className="stroke-[2.4]" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black text-text-primary tracking-tight leading-tight">
                Checkout
              </h1>
              <p className="text-[11px] text-text-muted truncate">
                {activeCity ? `Instant delivery in ${activeCity}` : 'Instant doorstep delivery'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 text-[10.5px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 rounded-full border border-emerald-200/80 dark:border-emerald-800/60 shrink-0">
            <ShieldCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            <span>100% Secure</span>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-3 sm:px-4 pt-3 sm:pt-4 max-w-5xl">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Left: Checkout Details */}
        <div className="lg:col-span-2 space-y-3 sm:space-y-4">
          <div className="space-y-3 sm:space-y-4 animate-fade-in">
            {/* Delivery Address Section */}
            <CheckoutAddressSection
              addresses={addresses}
              selectedAddressId={selectedAddressId}
              setSelectedAddressId={setSelectedAddressId}
              selectedAddress={selectedAddress}
              isAddressesLoading={isAddressesLoading}
              showNewAddressForm={showNewAddressForm}
              setShowNewAddressForm={setShowNewAddressForm}
              isSavingAddress={isSavingAddress}
              editingAddressId={editingAddressId}
              setEditingAddressId={setEditingAddressId}
              isChangingAddress={isChangingAddress}
              setIsChangingAddress={setIsChangingAddress}
              showMapPicker={showMapPicker}
              setShowMapPicker={setShowMapPicker}
              isDetectingLocation={isDetectingLocation}
              addressForm={addressForm}
              setAddressForm={setAddressForm}
              storeLat={storeLat}
              storeLng={storeLng}
              storeSettingsMap={storeSettingsMap}
              originName={pricing.originName}
              originLat={pricing.originLat}
              originLng={pricing.originLng}
              maxRadiusKm={pricing.originMaxRadiusKm}
              isRestaurantOrder={pricing.isPureRestaurant}
              handleDetectLocationForCheckout={handleDetectLocationForCheckout}
              handleSaveAddress={handleSaveAddress}
              handleEditAddressClick={handleEditAddressClick}
              handleCancelAddressForm={handleCancelAddressForm}
              handleUpdateAddressCoordinates={handleUpdateAddressCoordinates}
            />

            {/* Order For Someone Else */}
            <OrderForSomeoneCard
              orderForSomeone={orderForSomeone}
              setOrderForSomeone={setOrderForSomeone}
              recipientName={recipientName}
              setRecipientName={setRecipientName}
              recipientPhone={recipientPhone}
              setRecipientPhone={setRecipientPhone}
            />

            {/* Cart Items Review */}
            <CheckoutCartReview
              items={items}
              cookingInstruction={cookingInstruction}
              setCookingInstruction={setCookingInstruction}
              freeGiftDetails={pricing.appliedCoupon?.freeGiftDetails}
              offerName={pricing.appliedCoupon?.badgeText || pricing.appliedCoupon?.code}
            />

            {/* Desktop Proceed-to-Pay Bar (Matches Mobile & Flutter CheckoutBottomBar) */}
            <div className="hidden md:flex items-center justify-between gap-4 border-t border-border/50 pt-5">
              <div className="flex flex-col">
                <span className="text-[10.5px] font-extrabold text-slate-500 dark:text-zinc-400 uppercase tracking-[0.05em]">
                  Total Bill
                </span>
                <span className="text-2xl font-black text-[#0F172A] dark:text-white tracking-tight tabular-nums">
                  ₹{Number.isInteger(pricing.grandTotal) ? pricing.grandTotal : pricing.grandTotal.toFixed(2)}
                </span>
              </div>
              <button
                type="button"
                disabled={payment.isPlacingOrder || isSavingAddress}
                onClick={payment.handlePlaceOrderClick}
                className="flex-1 max-w-sm h-[52px] px-6 rounded-[14px] bg-gradient-to-r from-[#15803D] to-[#008736] hover:from-[#166534] hover:to-[#047857] text-white font-black text-[15px] tracking-tight flex items-center justify-center gap-2.5 shadow-[0_6px_18px_rgba(21,128,61,0.28)] transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>
                  {isSavingAddress
                    ? 'Saving Address...'
                    : payment.isPlacingOrder
                    ? 'Processing...'
                    : pricing.grandTotal <= 0
                    ? 'Confirm Free Order'
                    : 'Proceed to Pay'}
                </span>
                {!payment.isPlacingOrder && !isSavingAddress && (
                  <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-sm font-black">
                    →
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Consolidated Bill Summary */}
        <CheckoutBillSummary
          totalItemsCount={pricing.groceryCartItems.length + pricing.cafeCartItems.length}
          grocerySavings={pricing.grocerySavings}
          groceryB2BDiscount={pricing.groceryB2BDiscount}
          cafeSavings={pricing.cafeSavings}
          cafeB2BDiscount={pricing.cafeB2BDiscount}
          groceryMrpSubtotal={pricing.groceryMrpSubtotal}
          cafeMrpSubtotal={pricing.cafeMrpSubtotal}
          grocerySubtotal={pricing.grocerySubtotal}
          cafeSubtotal={pricing.cafeSubtotal}
          deliveryRules={pricing.deliveryRules}
          adjustedSubtotal={pricing.adjustedSubtotal}
          groceryThreshold={groceryThreshold}
          baseDeliveryFee={pricing.baseDeliveryFee}
          appliedSurgeFee={pricing.appliedSurgeFee}
          packagingFee={pricing.packagingFee}
          couponDiscount={pricing.couponDiscount}
          appliedCoupon={pricing.appliedCoupon}
          taxRate={taxRate}
          taxes={pricing.taxes}
          effectiveMiscFee={pricing.effectiveMiscFee}
          miscFeeLabel={pricing.activePackagingLabel || miscFeeLabel}
          selectedAddress={selectedAddress}
          distanceKm={pricing.distanceKm}
          grandTotal={pricing.grandTotal}
        />
      </div>
      </div>

      {/* Mobile Sticky Bar */}
      <CheckoutMobileBar
        grandTotal={pricing.grandTotal}
        selectedAddress={selectedAddress}
        isPlacingOrder={payment.isPlacingOrder}
        isSavingAddress={isSavingAddress}
        paymentMethod={payment.paymentMethod}
        handlePlaceOrderClick={payment.handlePlaceOrderClick}
      />

      {/* Payment Selection Modal */}
      <PaymentSelectionModal
        isOpen={payment.isPaymentModalOpen}
        onClose={() => payment.setIsPaymentModalOpen(false)}
        grandTotal={pricing.grandTotal}
        onlyCod={onlyCod}
        deliveryMethod="DELIVERY"
        isPlacingOrder={payment.isPlacingOrder}
        onSelectCod={() => {
          payment.setIsPaymentModalOpen(false)
          payment.setPaymentMethod('COD')
          payment.handlePlaceOrder(
            'COD',
            activeCheckoutAddressRef.current?.id || selectedAddressId,
            activeCheckoutAddressRef.current?.addresses || addresses
          )
        }}
        onSelectOnline={() => {
          payment.setIsPaymentModalOpen(false)
          payment.setPaymentMethod('UPI')
          payment.handleCashfreeCheckout(
            'UPI',
            activeCheckoutAddressRef.current?.id || selectedAddressId,
            activeCheckoutAddressRef.current?.addresses || addresses,
            pricing.grandTotal
          )
        }}
      />

      {/* Payment Failed / Incomplete Modal */}
      <PaymentFailedCodModal
        isOpen={!!payment.failedPaymentOrder}
        orderId={payment.failedPaymentOrder?.id || ''}
        orderReadableId={payment.failedPaymentOrder?.readableId}
        totalAmount={payment.failedPaymentOrder?.totalAmount || pricing.grandTotal}
        isPendingVerification={Boolean(payment.failedPaymentOrder?.isPending)}
        onCheckStatus={payment.handleRecheckStatus}
        onClose={() => payment.setFailedPaymentOrder(null)}
        onSuccessCod={(orderId) => {
          payment.setFailedPaymentOrder(null)
          payment.clearCart()
          window.location.href = `/order/${orderId}/track`
        }}
        onRetryPayment={() => {
          payment.setFailedPaymentOrder(null)
          payment.handleCashfreeCheckout(
            'UPI',
            activeCheckoutAddressRef.current?.id || selectedAddressId,
            activeCheckoutAddressRef.current?.addresses || addresses,
            pricing.grandTotal
          )
        }}
        onConfirmCodFresh={() => {
          payment.setFailedPaymentOrder(null)
          payment.setPaymentMethod('COD')
          payment.handlePlaceOrder(
            'COD',
            activeCheckoutAddressRef.current?.id || selectedAddressId,
            activeCheckoutAddressRef.current?.addresses || addresses
          )
        }}
      />

      {/* Full-Screen Processing & Verification Celebration Overlay */}
      <CheckoutProcessingOverlay
        state={payment.overlayState}
        orderReadableId={payment.orderReadableId}
        totalAmount={pricing.grandTotal}
        isCod={payment.paymentMethod === 'COD'}
        trackingUrl={payment.trackingUrl}
      />

      {/* Quick Session Re-Verification Bottom Sheet (on 401 / expired session) */}
      <SessionVerifySheet
        isOpen={payment.isSessionVerifyOpen}
        onClose={() => payment.setIsSessionVerifyOpen(false)}
        initialPhone={selectedAddress?.phone || recipientPhone || ''}
        grandTotal={pricing.grandTotal}
        onVerified={() => payment.handlePlaceOrderClick()}
      />
    </div>
  )
}
