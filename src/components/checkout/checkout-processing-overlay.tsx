'use client'

import { useEffect, useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  CheckCircle2,
  ShieldCheck,
  Bike,
  ChefHat,
  Sparkles,
  Lock,
  Banknote,
  CreditCard,
} from 'lucide-react'

export type CheckoutOverlayState =
  | 'creating-order'
  | 'preparing-payment'
  | 'awaiting-payment'
  | 'verifying-payment'
  | 'success'
  | null

interface CheckoutProcessingOverlayProps {
  state: CheckoutOverlayState
  orderReadableId?: string
  totalAmount?: number
  isCod?: boolean
  trackingUrl?: string | null
}

const SPEED_LINES = [
  { top: '28%', width: 26, height: 2, duration: 0.64, delay: 0 },
  { top: '44%', width: 36, height: 2.5, duration: 0.88, delay: 0.16 },
  { top: '62%', width: 22, height: 2, duration: 0.54, delay: 0.3 },
  { top: '76%', width: 30, height: 2, duration: 0.76, delay: 0.08 },
]

export function CheckoutProcessingOverlay({
  state,
  orderReadableId,
  totalAmount,
  isCod = false,
  trackingUrl = null,
}: CheckoutProcessingOverlayProps) {
  const [isTakingLonger, setIsTakingLonger] = useState(false)
  const [showManualTrack, setShowManualTrack] = useState(false)

  // Adaptive reassurance message if creating-order takes > 5 seconds (matches Flutter)
  useEffect(() => {
    if (state !== 'creating-order') {
      setIsTakingLonger(false)
      return
    }
    const timer = setTimeout(() => setIsTakingLonger(true), 5000)
    return () => clearTimeout(timer)
  }, [state])

  // Fallback manual link if redirect takes > 3 seconds on slow mobile connections
  useEffect(() => {
    if (state !== 'success') {
      setShowManualTrack(false)
      return
    }
    const timer = setTimeout(() => setShowManualTrack(true), 3000)
    return () => clearTimeout(timer)
  }, [state])

  // Celebration confetti particles for success state
  const confettiParticles = useMemo(() => {
    return Array.from({ length: 28 }).map((_, i) => ({
      id: i,
      x: (Math.random() - 0.5) * 340,
      y: (Math.random() - 0.8) * 340,
      scale: Math.random() * 0.65 + 0.55,
      rotate: Math.random() * 720 - 360,
      color: ['#E20A22', '#10B981', '#F59E0B', '#3B82F6', '#EC4899', '#8B5CF6'][i % 6],
      delay: Math.random() * 0.15,
    }))
  }, [])

  if (!state) return null

  const formattedTotal =
    typeof totalAmount === 'number' && totalAmount > 0 ? Math.round(totalAmount) : null

  return (
    <AnimatePresence>
      <motion.div
        key="checkout-overlay-fullpage"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="fixed inset-0 z-[200] flex flex-col items-center justify-between px-6 py-6 sm:py-8 overflow-hidden bg-gradient-to-b from-white via-[#FAFAFA] to-[#F1F5F9] dark:from-zinc-950 dark:via-zinc-950 dark:to-zinc-900 select-none"
      >
        {/* 1. Top Brand Tag (Exact Flutter Pill) */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-[11px] font-extrabold tracking-[0.06em] uppercase shadow-[0_3px_10px_rgba(226,10,34,0.08)] ${
            state === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
              : state === 'preparing-payment' || state === 'awaiting-payment'
              ? 'bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-300'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] dark:bg-red-950/40 dark:border-red-900 dark:text-red-300'
          }`}
        >
          <span className="relative flex h-2 w-2">
            <span
              className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                state === 'success'
                  ? 'bg-emerald-500'
                  : state === 'preparing-payment' || state === 'awaiting-payment'
                  ? 'bg-blue-500'
                  : 'bg-[#E20A22]'
              }`}
            />
            <span
              className={`relative inline-flex rounded-full h-2 w-2 ${
                state === 'success'
                  ? 'bg-emerald-600'
                  : state === 'preparing-payment' || state === 'awaiting-payment'
                  ? 'bg-blue-600'
                  : 'bg-[#E20A22]'
              }`}
            />
          </span>
          <span>
            {state === 'preparing-payment' || state === 'awaiting-payment'
              ? 'SECURE PAYMENT GATEWAY'
              : '⚡ FASTMINUTE EXPRESS'}
          </span>
        </motion.div>

        {/* 2. Center Kinetic Hero & Copy */}
        <div className="flex flex-col items-center text-center w-full max-w-sm my-auto">
          {/* ══════════════ STATE 1: CREATING ORDER (FLUTTER 1:1) ══════════════ */}
          {state === 'creating-order' && (
            <>
              {/* High-Velocity Speed-F Emblem Stage */}
              <div className="relative w-[200px] h-[170px] flex items-center justify-center mb-6">
                {/* Sweeping Speed Wind Lines */}
                <div className="absolute inset-0 overflow-hidden pointer-events-none">
                  {SPEED_LINES.map((line, idx) => (
                    <motion.div
                      key={idx}
                      style={{ top: line.top, width: line.width, height: line.height }}
                      animate={{ x: [210, -45], opacity: [0, 0.55, 0] }}
                      transition={{
                        duration: line.duration,
                        repeat: Infinity,
                        delay: line.delay,
                        ease: 'linear',
                      }}
                      className="absolute left-0 rounded-full bg-[#E20A22]/60"
                    />
                  ))}
                </div>

                {/* Outer Radar Pulse Ring */}
                <motion.div
                  animate={{ scale: [0.85, 1.65], opacity: [0.7, 0] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
                  className="absolute w-[130px] h-[130px] rounded-full border-[2.2px] border-[#E20A22]"
                />

                {/* Soft Ambient Center Glow */}
                <div className="absolute w-[105px] h-[105px] rounded-full shadow-[0_0_32px_4px_rgba(226,10,34,0.32)]" />

                {/* Floating Dynamic Shadow */}
                <motion.div
                  animate={{ scaleX: [1.12, 0.78, 1.12], opacity: [0.16, 0.08, 0.16] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute bottom-3 w-[74px] h-[8px] rounded-full bg-black/20 blur-[1px]"
                />

                {/* Floating Circular Crimson Badge with Official White Speed-F Logo */}
                <motion.div
                  animate={{ y: [-6, 6, -6] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="relative z-10 w-[106px] h-[106px] rounded-full bg-gradient-to-br from-[#E20A22] to-[#BE123C] border-[3.2px] border-white shadow-[0_8px_22px_rgba(226,10,34,0.42)] p-[19px] flex items-center justify-center"
                >
                  <img
                    src="/brand/white_logo_cropped.png"
                    alt="FastMinute"
                    className="w-full h-full object-contain drop-shadow-xs"
                  />
                </motion.div>
              </div>

              {/* Simple & Natural Typography */}
              <h2 className="text-[24px] font-black text-[#0F172A] dark:text-zinc-50 tracking-[-0.02em] leading-tight">
                Placing Your Order...
              </h2>
              <p className="text-[14px] font-medium text-[#64748B] dark:text-zinc-400 mt-2">
                Connecting with store &amp; reserving freshest stock
              </p>

              {/* Live Reassurance Status Pill */}
              <div
                className={`mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full border text-[12px] font-bold shadow-[0_2px_6px_rgba(0,0,0,0.02)] transition-colors ${
                  isTakingLonger
                    ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E] dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300'
                    : 'bg-[#FFFBEB] border-[#FEEBC8] text-[#78350F] dark:bg-amber-950/30 dark:border-amber-900/60 dark:text-amber-200'
                }`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full border-2 border-t-transparent animate-spin ${
                    isTakingLonger ? 'border-[#D97706]' : 'border-[#E20A22]'
                  }`}
                />
                <span>
                  {isTakingLonger
                    ? 'Securely reserving freshest stock at store...'
                    : 'Reserving freshest items in store...'}
                </span>
              </div>

              {/* Amount & Payment Chip */}
              {formattedTotal !== null && (
                <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E2E8F0] dark:border-zinc-800 shadow-[0_3px_10px_rgba(0,0,0,0.04)] text-[12.5px] font-bold text-[#1E293B] dark:text-zinc-200">
                  {isCod ? (
                    <Banknote className="w-4 h-4 text-[#D97706] shrink-0" />
                  ) : (
                    <CreditCard className="w-4 h-4 text-[#10B981] shrink-0" />
                  )}
                  <span>
                    Total Bill: ₹{formattedTotal} •{' '}
                    {isCod ? 'Cash on Delivery' : 'Online Payment'}
                  </span>
                </div>
              )}
            </>
          )}

          {/* ══════════════ STATE 1.5: PREPARING PAYMENT SESSION ══════════════ */}
          {state === 'preparing-payment' && (
            <>
              <div className="relative w-[170px] h-[150px] flex items-center justify-center mb-6">
                <motion.div
                  animate={{ scale: [0.9, 1.55], opacity: [0.55, 0] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
                  className="absolute w-[120px] h-[120px] rounded-full border-2 border-blue-500"
                />
                <motion.div
                  animate={{ y: [-4, 4, -4] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                  className="relative z-10 w-[96px] h-[96px] rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 border-[3px] border-white shadow-[0_10px_24px_rgba(37,99,235,0.35)] flex items-center justify-center text-white"
                >
                  <ShieldCheck className="h-11 w-11 stroke-[2.2]" />
                </motion.div>
              </div>

              <h2 className="text-[24px] font-black text-[#0F172A] dark:text-zinc-50 tracking-[-0.02em]">
                Setting Up Payment...
              </h2>
              <p className="text-[14px] font-medium text-[#64748B] dark:text-zinc-400 mt-2">
                Connecting to secure 256-bit payment gateway
              </p>

              <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-[12px] font-bold text-blue-700 dark:text-blue-300">
                <span className="w-2.5 h-2.5 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                <span>Initializing encrypted UPI session...</span>
              </div>

              {formattedTotal !== null && (
                <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E2E8F0] dark:border-zinc-800 shadow-[0_3px_10px_rgba(0,0,0,0.04)] text-[12.5px] font-bold text-[#1E293B] dark:text-zinc-200">
                  <CreditCard className="w-4 h-4 text-[#10B981] shrink-0" />
                  <span>Total Bill: ₹{formattedTotal} • Online Payment</span>
                </div>
              )}
            </>
          )}

          {/* ══════════════ STATE 2: AWAITING PAYMENT (UPI FLOW) ══════════════ */}
          {state === 'awaiting-payment' && (
            <>
              <div className="relative w-[170px] h-[150px] flex items-center justify-center mb-6">
                <motion.div
                  animate={{ scale: [0.9, 1.55], opacity: [0.55, 0] }}
                  transition={{ duration: 1.9, repeat: Infinity, ease: 'easeOut' }}
                  className="absolute w-[120px] h-[120px] rounded-full border-2 border-blue-500"
                />
                <div className="relative z-10 w-[96px] h-[96px] rounded-full bg-gradient-to-br from-blue-500 to-indigo-700 border-[3px] border-white shadow-[0_10px_24px_rgba(37,99,235,0.35)] flex items-center justify-center text-white">
                  <ShieldCheck className="h-11 w-11 stroke-[2.2]" />
                </div>
              </div>

              <h2 className="text-[24px] font-black text-[#0F172A] dark:text-zinc-50 tracking-[-0.02em]">
                Approve in Your UPI App
              </h2>
              <p className="text-[14px] font-medium text-[#64748B] dark:text-zinc-400 mt-2">
                Open Google Pay, PhonePe, or Paytm to complete payment
              </p>

              <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-[12px] font-bold text-blue-700 dark:text-blue-300">
                <span className="w-2.5 h-2.5 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                <span>Listening for instant confirmation...</span>
              </div>
            </>
          )}

          {/* ══════════════ STATE 3: VERIFYING PAYMENT ══════════════ */}
          {state === 'verifying-payment' && (
            <>
              <div className="relative w-[170px] h-[150px] flex items-center justify-center mb-6">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
                  className="absolute w-[122px] h-[122px] rounded-full border-2 border-dashed border-amber-500/60"
                />
                <div className="relative z-10 w-[96px] h-[96px] rounded-full bg-gradient-to-br from-amber-500 to-orange-500 border-[3px] border-white shadow-[0_10px_24px_rgba(245,158,11,0.35)] flex items-center justify-center text-white">
                  <Sparkles className="h-11 w-11 stroke-[2.2]" />
                </div>
              </div>

              <h2 className="text-[24px] font-black text-[#0F172A] dark:text-zinc-50 tracking-[-0.02em]">
                Verifying with Bank...
              </h2>
              <p className="text-[14px] font-medium text-[#64748B] dark:text-zinc-400 mt-2">
                Almost done! Confirming transaction receipt
              </p>

              <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#FFFBEB] dark:bg-amber-950/30 border border-[#FEEBC8] dark:border-amber-800 text-[12px] font-bold text-[#92400E] dark:text-amber-300">
                <span className="w-2.5 h-2.5 rounded-full border-2 border-amber-600 border-t-transparent animate-spin" />
                <span>Finalizing bank confirmation...</span>
              </div>
            </>
          )}

          {/* ══════════════ STATE 4: SUCCESS CELEBRATION ══════════════ */}
          {state === 'success' && (
            <div className="relative flex flex-col items-center w-full">
              {/* Confetti Burst */}
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                {confettiParticles.map((p) => (
                  <motion.div
                    key={p.id}
                    initial={{ x: 0, y: 0, scale: 0, rotate: 0, opacity: 1 }}
                    animate={{
                      x: p.x,
                      y: p.y,
                      scale: [0, p.scale, 0],
                      rotate: p.rotate,
                      opacity: [1, 1, 0],
                    }}
                    transition={{ duration: 1.35, delay: p.delay, ease: 'easeOut' }}
                    style={{ backgroundColor: p.color }}
                    className="absolute w-2.5 h-2.5 rounded-sm"
                  />
                ))}
              </div>

              {/* Spring Emerald Checkmark */}
              <div className="relative w-[140px] h-[140px] flex items-center justify-center mb-5">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: [0, 1.35, 1] }}
                  transition={{ duration: 0.55, type: 'spring', damping: 14 }}
                  className="absolute inset-0 rounded-full bg-emerald-500/15"
                />
                <motion.div
                  initial={{ scale: 0, rotate: -35 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', damping: 12, stiffness: 260, delay: 0.1 }}
                  className="relative z-10 w-[100px] h-[100px] rounded-full bg-gradient-to-br from-[#0C831F] to-[#10B981] border-[3.5px] border-white shadow-[0_10px_28px_rgba(16,185,129,0.4)] flex items-center justify-center text-white"
                >
                  <CheckCircle2 className="h-12 w-12 stroke-[2.6]" />
                </motion.div>
              </div>

              <motion.h2
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 }}
                className="text-[26px] font-black text-[#0C831F] dark:text-emerald-400 tracking-[-0.02em]"
              >
                Order Placed!
              </motion.h2>

              {orderReadableId && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.25 }}
                  className="mt-2 inline-flex items-center px-3.5 py-1 rounded-full bg-white dark:bg-zinc-900 border border-[#E2E8F0] dark:border-zinc-800 text-[#0F172A] dark:text-zinc-100 text-xs font-extrabold shadow-xs"
                >
                  Order #{orderReadableId}
                </motion.div>
              )}

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="grid grid-cols-2 gap-2.5 w-full mt-5"
              >
                <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E2E8F0] dark:border-zinc-800 shadow-xs">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-[#0C831F] flex items-center justify-center shrink-0">
                    <Bike className="h-4 w-4 stroke-[2.2]" />
                  </div>
                  <div className="text-left">
                    <p className="text-[10px] font-semibold text-[#64748B]">Delivery</p>
                    <p className="text-xs font-extrabold text-[#0F172A] dark:text-zinc-100">
                      Express Direct
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E2E8F0] dark:border-zinc-800 shadow-xs">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center shrink-0">
                    <ChefHat className="h-4 w-4 stroke-[2.2]" />
                  </div>
                  <div className="text-left">
                    <p className="text-[10px] font-semibold text-[#64748B]">Hub Status</p>
                    <p className="text-xs font-extrabold text-[#0F172A] dark:text-zinc-100">
                      Packing Now
                    </p>
                  </div>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.4 }}
                className="w-full mt-6"
              >
                <div className="flex items-center justify-between text-[11px] font-bold text-[#64748B] mb-1.5">
                  <span>Opening Live Tracking</span>
                  <span className="text-[#0C831F] dark:text-emerald-400">Almost there...</span>
                </div>
                <div className="w-full bg-slate-200/80 dark:bg-zinc-800 rounded-full h-1.5 overflow-hidden">
                  <motion.div
                    initial={{ width: '0%' }}
                    animate={{ width: '100%' }}
                    transition={{ duration: 1.8, ease: 'easeInOut' }}
                    className="h-full bg-[#0C831F] rounded-full"
                  />
                </div>
                {showManualTrack && trackingUrl && (
                  <a
                    href={trackingUrl}
                    className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-[#0C831F] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#0A6E1A] transition-colors"
                  >
                    Open Live Tracking →
                  </a>
                )}
              </motion.div>
            </div>
          )}
        </div>

        {/* 3. Bottom Security & Don't Press Back Advisory (Exact Flutter Pill) */}
        <div className="px-4 py-2.5 rounded-2xl bg-white/85 dark:bg-zinc-900/85 border border-[#E2E8F0] dark:border-zinc-800 text-center shadow-[0_2px_8px_rgba(0,0,0,0.03)]">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#334155] dark:text-zinc-200">
            <Lock className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
            <span>100% Secure &amp; Verified Express Checkout</span>
          </div>
          <p className="text-[10px] font-medium text-[#94A3B8] dark:text-zinc-500 mt-0.5">
            Please do not press back or close this window
          </p>
        </div>
      </motion.div>
    </AnimatePresence>
  )
}
