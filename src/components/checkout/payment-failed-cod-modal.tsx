'use client'
import { apiUrl } from '@/lib/api-url'

import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertCircle, Banknote, Smartphone, RefreshCw, X, ArrowRight, ShieldCheck, Clock } from 'lucide-react'
import { triggerHaptic } from '@/lib/haptic'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

export interface PaymentFailedCodModalProps {
  isOpen: boolean
  orderId: string
  orderReadableId?: string
  totalAmount: number
  onClose: () => void
  onSuccessCod: (orderId: string) => void
  onRetryPayment?: () => void
  onConfirmCodFresh?: () => void
  onCheckStatus?: () => void
  isPendingVerification?: boolean
}

/**
 * Blinkit-style Payment Failed / Cancelled -> 1-Tap Pay on Delivery Recovery Sheet (Flutter Option 7 Parity).
 * - Floating circular close (✕) button above the sheet
 * - Calm reassurance banner ("₹0 deducted" / "Safe & refundable")
 * - Pre-selected "Pay on Delivery (Cash / Rider UPI QR)" radio card + "Retry Online UPI" radio card
 * - Full-width Blinkit Green (#0C831F) split-total CTA
 */
export function PaymentFailedCodModal({
  isOpen,
  orderId,
  orderReadableId,
  totalAmount,
  onClose,
  onSuccessCod,
  onRetryPayment,
  onConfirmCodFresh,
  onCheckStatus,
  isPendingVerification = false,
}: PaymentFailedCodModalProps) {
  const [selectedOption, setSelectedOption] = useState<'cod' | 'upi'>('cod')
  const [isProcessing, setIsProcessing] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setSelectedOption('cod')
      setIsProcessing(false)
      triggerHaptic('warning')
    }
  }, [isOpen])

  const handleDismiss = async () => {
    if (isProcessing) return
    setIsProcessing(true)
    triggerHaptic('light')

    if (!orderId) {
      toast.info('Payment window closed. Your cart items are safe.')
      setIsProcessing(false)
      onClose()
      return
    }

    try {
      await fetch(`${apiUrl()}/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'CANCELLED',
          scope: 'ALL',
          updateCombined: true,
        }),
      })
      toast.info('Order closed. If any amount was debited, it auto-refunds in 24–48 hrs.')
    } catch {
      toast.info('Payment window closed.')
    } finally {
      setIsProcessing(false)
      onClose()
    }
  }

  const handleConfirmCod = async () => {
    if (isProcessing) return
    setIsProcessing(true)

    if (!orderId && onConfirmCodFresh) {
      triggerHaptic('success')
      onConfirmCodFresh()
      return
    }

    try {
      triggerHaptic('success')
      const res = await fetch(`${apiUrl()}/api/orders/${orderId}/convert-to-cod`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success('Order confirmed on Pay on Delivery!')
        onSuccessCod(orderId)
      } else {
        toast.error(data.error || 'Failed to convert order to Pay on Delivery')
        setIsProcessing(false)
      }
    } catch {
      toast.error('Network error. Please try again.')
      setIsProcessing(false)
    }
  }

  const handlePrimaryCta = () => {
    if (isProcessing) return
    if (selectedOption === 'upi' && onRetryPayment) {
      triggerHaptic('light')
      onClose()
      onRetryPayment()
    } else {
      handleConfirmCod()
    }
  }

  if (!isOpen) return null

  const formattedAmount = Number.isInteger(totalAmount) ? totalAmount.toString() : totalAmount.toFixed(2)

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-end sm:justify-center bg-black/65 backdrop-blur-[2px] sm:p-4">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          className="w-full max-w-md flex flex-col items-center"
        >
          {/* Blinkit Signature Floating Circular Close Button Above Sheet */}
          <button
            type="button"
            onClick={handleDismiss}
            disabled={isProcessing}
            aria-label="Close payment recovery"
            className="w-10 h-10 mb-3 rounded-full bg-slate-900/90 hover:bg-slate-900 text-white border border-white/25 shadow-[0_4px_14px_rgba(0,0,0,0.35)] flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Main Rounded Sheet (#F4F6FB Blinkit Surface) */}
          <div className="w-full bg-[#F4F6FB] dark:bg-zinc-950 rounded-t-[24px] sm:rounded-[24px] border-t sm:border border-slate-200/80 dark:border-zinc-800 shadow-2xl p-4 pb-[calc(18px+env(safe-area-inset-bottom,0px))] sm:p-5 space-y-3.5">
            {/* 1. Calm Reassurance Alert Strip */}
            <div
              className={cn(
                "rounded-[14px] p-3 border flex items-center gap-3",
                isPendingVerification
                  ? "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70"
                  : "bg-[#FFF5F5] dark:bg-rose-950/30 border-[#FECACA] dark:border-rose-800/70"
              )}
            >
              <div
                className={cn(
                  "w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0",
                  isPendingVerification
                    ? "bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300"
                    : "bg-[#FEE2E2] dark:bg-rose-900/50 text-[#DC2626] dark:text-rose-400"
                )}
              >
                {isPendingVerification ? <Clock className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[14px] font-black text-slate-900 dark:text-white leading-tight">
                  {isPendingVerification ? 'Payment confirmation pending' : 'Online payment was not completed'}
                </h3>
                <p className="text-[11.5px] font-medium text-slate-600 dark:text-zinc-400 mt-0.5 leading-snug">
                  {isPendingVerification
                    ? 'Bank confirmation is in progress. Your money is 100% safe.'
                    : '₹0 deducted. Any debited amount auto-refunds in 24–48 hrs.'}
                  {orderReadableId ? ` · #${orderReadableId}` : ''}
                </p>
              </div>
            </div>

            {/* Optional Pending Verification Status Check */}
            {isPendingVerification && onCheckStatus && (
              <button
                type="button"
                onClick={onCheckStatus}
                disabled={isProcessing}
                className="w-full py-2.5 px-3.5 rounded-[12px] bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-extrabold flex items-center justify-center gap-2 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Recheck Bank Payment Status</span>
              </button>
            )}

            {/* 2. Payment Recovery Options Card */}
            <div className="bg-white dark:bg-zinc-900 rounded-[16px] border border-slate-200/90 dark:border-zinc-800 overflow-hidden divide-y divide-slate-100 dark:divide-zinc-800">
              {/* Option A: Pre-selected Pay on Delivery */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection')
                  setSelectedOption('cod')
                }}
                className={cn(
                  "w-full p-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer",
                  selectedOption === 'cod' ? "bg-emerald-50/50 dark:bg-emerald-950/20" : "hover:bg-slate-50 dark:hover:bg-zinc-800/50"
                )}
              >
                <div className="w-10 h-10 rounded-[12px] bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-center shrink-0 text-[#0C831F] dark:text-emerald-400">
                  <Banknote className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[13.5px] font-black text-slate-900 dark:text-white">
                      Pay on Delivery
                    </span>
                    <span className="px-1.5 py-0.5 rounded-[5px] bg-[#0C831F] text-white text-[9px] font-black tracking-wide uppercase">
                      Instant
                    </span>
                  </div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mt-0.5">
                    Pay via Cash or Rider UPI QR at your doorstep
                  </p>
                </div>
                <div
                  className={cn(
                    "w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
                    selectedOption === 'cod'
                      ? "border-[#0C831F] bg-[#0C831F]"
                      : "border-slate-300 dark:border-zinc-600"
                  )}
                >
                  {selectedOption === 'cod' && <span className="w-2 h-2 rounded-full bg-white" />}
                </div>
              </button>

              {/* Option B: Retry Online UPI */}
              {onRetryPayment && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection')
                    setSelectedOption('upi')
                  }}
                  className={cn(
                    "w-full p-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer",
                    selectedOption === 'upi' ? "bg-rose-50/50 dark:bg-rose-950/20" : "hover:bg-slate-50 dark:hover:bg-zinc-800/50"
                  )}
                >
                  <div className="w-10 h-10 rounded-[12px] bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center justify-center shrink-0 text-slate-700 dark:text-zinc-300">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[13.5px] font-bold text-slate-900 dark:text-white block">
                      Retry Online UPI / Card
                    </span>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 mt-0.5">
                      Open GPay, PhonePe, Paytm or UPI again
                    </p>
                  </div>
                  <div
                    className={cn(
                      "w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
                      selectedOption === 'upi'
                        ? "border-[#0C831F] bg-[#0C831F]"
                        : "border-slate-300 dark:border-zinc-600"
                    )}
                  >
                    {selectedOption === 'upi' && <span className="w-2 h-2 rounded-full bg-white" />}
                  </div>
                </button>
              )}
            </div>

            {/* 3. Full-Width Blinkit Green Split-Total CTA */}
            <motion.button
              type="button"
              onClick={handlePrimaryCta}
              disabled={isProcessing}
              whileTap={{ scale: 0.98 }}
              className="w-full h-[52px] px-4 rounded-[14px] bg-[#0C831F] hover:bg-[#0a701a] text-white shadow-[0_6px_18px_rgba(12,131,31,0.32)] flex items-center justify-between cursor-pointer disabled:opacity-60 transition-colors"
            >
              <div className="flex flex-col items-start leading-tight">
                <span className="text-[15px] font-black tabular-nums">₹{formattedAmount}</span>
                <span className="text-[9.5px] font-bold text-white/80 uppercase tracking-wider">TOTAL</span>
              </div>
              <div className="flex items-center gap-1.5 font-black text-[14px]">
                <span>
                  {isProcessing
                    ? 'Confirming...'
                    : selectedOption === 'upi'
                    ? 'Retry Online UPI'
                    : 'Place Order (Pay on Delivery)'}
                </span>
                <ArrowRight className="w-4 h-4 stroke-[2.8]" />
              </div>
            </motion.button>

            <p className="text-[10.5px] text-slate-500 dark:text-zinc-500 font-medium flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>100% safe checkout · Your cart & offers are preserved</span>
            </p>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
