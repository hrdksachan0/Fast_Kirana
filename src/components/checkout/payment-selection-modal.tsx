'use client'

import { useState, useEffect } from 'react'
import { X, ArrowRight, ShieldCheck, Banknote, Smartphone, Gift, Info } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { cn } from '@/lib/utils'
import { triggerHaptic } from '@/lib/haptic'

export interface PaymentSelectionModalProps {
  isOpen: boolean
  onClose: () => void
  grandTotal: number
  onlyCod: boolean
  deliveryMethod: string
  isPlacingOrder: boolean
  onSelectCod: () => void
  onSelectOnline: () => void
}

export function PaymentSelectionModal({
  isOpen,
  onClose,
  grandTotal,
  onlyCod,
  deliveryMethod,
  isPlacingOrder,
  onSelectCod,
  onSelectOnline,
}: PaymentSelectionModalProps) {
  const [selected, setSelected] = useState<'cod' | 'online'>('cod')

  useEffect(() => {
    if (isOpen) {
      setSelected('cod')
    }
  }, [isOpen])

  if (!isOpen) return null

  const formattedTotal = Number.isInteger(grandTotal) ? grandTotal.toFixed(0) : grandTotal.toFixed(2)

  const handleConfirm = () => {
    if (isPlacingOrder) return
    triggerHaptic('medium')
    if (grandTotal <= 0 || onlyCod || selected === 'cod') {
      onSelectCod()
    } else {
      onSelectOnline()
    }
  }

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 36 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 36 }}
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-white dark:bg-zinc-950 border-t sm:border border-slate-200 dark:border-zinc-800 w-full sm:max-w-md rounded-t-[24px] sm:rounded-[24px] px-4 pt-2.5 pb-[calc(18px+env(safe-area-inset-bottom,0px))] sm:p-5 shadow-2xl space-y-4"
        >
          {/* Mobile Pull Handle */}
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-zinc-700 mx-auto sm:hidden" />

          {/* Header Row (Matches Flutter CheckoutPaymentSelectorSheet) */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[17px] font-black text-[#0F172A] dark:text-white tracking-[-0.02em] leading-tight">
                Select Payment Method
              </h3>
              <p className="text-[11.5px] font-semibold text-slate-500 dark:text-zinc-400 mt-0.5">
                Safe &amp; Encrypted 256-bit Checkout
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close payment selector"
              className="h-8 w-8 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {grandTotal <= 0 ? (
            <div className="rounded-[16px] border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 flex items-center gap-3">
              <div className="w-10 h-10 rounded-[12px] bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Gift className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[13.5px] font-black text-emerald-900 dark:text-emerald-200">
                  100% Free Order Unlocked!
                </div>
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">
                  Your coupon covers this entire order. No payment needed.
                </p>
              </div>
            </div>
          ) : (
            <>
              {onlyCod && (
                <div className="rounded-[12px] border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>Online payment is temporarily disabled. Please use Pay on Delivery.</span>
                </div>
              )}

              {/* Radio Cards */}
              <div className="space-y-2.5">
                {/* Option 1: Pay on Delivery (COD / Doorstep UPI QR) */}
                <button
                  type="button"
                  disabled={isPlacingOrder}
                  onClick={() => {
                    triggerHaptic('selection')
                    setSelected('cod')
                  }}
                  className={cn(
                    "w-full p-3.5 rounded-[16px] border text-left flex items-center gap-3 transition-all cursor-pointer",
                    selected === 'cod'
                      ? "bg-[#F0FDF4] dark:bg-emerald-950/30 border-[#16A34A] dark:border-emerald-600 shadow-[0_3px_10px_rgba(22,163,74,0.12)]"
                      : "bg-slate-50/80 dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-slate-300"
                  )}
                >
                  <div
                    className={cn(
                      "w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0",
                      selected === 'cod'
                        ? "bg-emerald-100 dark:bg-emerald-900/60 text-[#15803D] dark:text-emerald-300"
                        : "bg-slate-200/70 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300"
                    )}
                  >
                    <Banknote className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[13.5px] font-extrabold text-[#0F172A] dark:text-white">
                        {deliveryMethod === 'PICKUP' ? 'Cash on Pickup' : 'Pay on Delivery'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-[5px] bg-emerald-100 dark:bg-emerald-900/60 text-[#15803D] dark:text-emerald-300 text-[9px] font-black uppercase tracking-wide">
                        POPULAR
                      </span>
                    </div>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mt-0.5">
                      {deliveryMethod === 'PICKUP'
                        ? 'Pay Cash or UPI at store counter'
                        : 'Pay Cash or Rider UPI QR at doorstep'}
                    </p>
                  </div>
                  <div
                    className={cn(
                      "w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
                      selected === 'cod'
                        ? "border-[#16A34A] bg-[#16A34A]"
                        : "border-slate-300 dark:border-zinc-600"
                    )}
                  >
                    {selected === 'cod' && <span className="w-2 h-2 rounded-full bg-white" />}
                  </div>
                </button>

                {/* Option 2: Online Payment (UPI / Cards) */}
                {!onlyCod && (
                  <button
                    type="button"
                    disabled={isPlacingOrder}
                    onClick={() => {
                      triggerHaptic('selection')
                      setSelected('online')
                    }}
                    className={cn(
                      "w-full p-3.5 rounded-[16px] border text-left flex items-center gap-3 transition-all cursor-pointer",
                      selected === 'online'
                        ? "bg-[#F0FDF4] dark:bg-emerald-950/30 border-[#16A34A] dark:border-emerald-600 shadow-[0_3px_10px_rgba(22,163,74,0.12)]"
                        : "bg-slate-50/80 dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-slate-300"
                    )}
                  >
                    <div
                      className={cn(
                        "w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0",
                        selected === 'online'
                          ? "bg-emerald-100 dark:bg-emerald-900/60 text-[#15803D] dark:text-emerald-300"
                          : "bg-slate-200/70 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300"
                      )}
                    >
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[13.5px] font-extrabold text-[#0F172A] dark:text-white">
                          Pay Online (UPI / Cards)
                        </span>
                        <span className="px-1.5 py-0.5 rounded-[5px] bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[9px] font-black uppercase tracking-wide">
                          INSTANT
                        </span>
                      </div>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mt-0.5">
                        Google Pay, PhonePe, Paytm, UPI &amp; Cards
                      </p>
                    </div>
                    <div
                      className={cn(
                        "w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
                        selected === 'online'
                          ? "border-[#16A34A] bg-[#16A34A]"
                          : "border-slate-300 dark:border-zinc-600"
                      )}
                    >
                      {selected === 'online' && <span className="w-2 h-2 rounded-full bg-white" />}
                    </div>
                  </button>
                )}
              </div>
            </>
          )}

          {/* Split-Total Blinkit/Flutter Confirm CTA */}
          <motion.button
            type="button"
            disabled={isPlacingOrder}
            whileTap={{ scale: 0.98 }}
            onClick={handleConfirm}
            className="w-full h-[52px] px-4 rounded-[14px] bg-gradient-to-r from-[#15803D] to-[#008736] hover:from-[#166534] hover:to-[#047857] text-white shadow-[0_6px_18px_rgba(21,128,61,0.3)] flex items-center justify-between cursor-pointer disabled:opacity-60 transition-all"
          >
            <div className="flex flex-col items-start leading-tight">
              <span className="text-[15.5px] font-black tabular-nums">₹{formattedTotal}</span>
              <span className="text-[9px] font-bold text-white/80 uppercase tracking-wider">TOTAL</span>
            </div>
            <div className="flex items-center gap-1.5 font-black text-[14px]">
              <span>
                {isPlacingOrder
                  ? 'Placing Order...'
                  : grandTotal <= 0
                  ? 'Confirm Free Order'
                  : selected === 'online' && !onlyCod
                  ? 'Pay Online Now'
                  : 'Place Order'}
              </span>
              <ArrowRight className="w-4 h-4 stroke-[2.8]" />
            </div>
          </motion.button>

          {/* Footer Trust Badge */}
          <div className="flex items-center justify-center gap-1.5 text-[10.5px] font-semibold text-slate-500 dark:text-zinc-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <span>100% Safe Payment • Verified by FastMinute</span>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
