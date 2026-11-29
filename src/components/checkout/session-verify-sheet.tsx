'use client'

import { useState, useEffect } from 'react'
import { X, ShieldCheck, Loader2, ArrowRight, CheckCircle2 } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { signIn } from 'next-auth/react'
import { toast } from 'sonner'
import { apiUrl } from '@/lib/api-url'
import { getLast10Digits } from '@/lib/phone'

interface SessionVerifySheetProps {
  isOpen: boolean
  onClose: () => void
  initialPhone?: string
  grandTotal: number
  onVerified: () => void
}

export function SessionVerifySheet({
  isOpen,
  onClose,
  initialPhone = '',
  grandTotal,
  onVerified,
}: SessionVerifySheetProps) {
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [step, setStep] = useState<'PHONE' | 'OTP'>('PHONE')
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setPhone(getLast10Digits(initialPhone))
      setOtp('')
      setStep('PHONE')
    }
  }, [isOpen, initialPhone])

  if (!isOpen) return null

  const formattedTotal = Number.isInteger(grandTotal) ? grandTotal.toFixed(0) : grandTotal.toFixed(2)
  const cleanDigits = getLast10Digits(phone)

  const handleSendOtp = async () => {
    if (cleanDigits.length !== 10) {
      toast.error('Please enter a valid 10-digit mobile number')
      return
    }
    setIsLoading(true)
    try {
      const res = await fetch(`${apiUrl()}/api/auth/otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanDigits, email: cleanDigits }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || data.detail || 'Could not send OTP. Please try again.')
        return
      }
      setStep('OTP')
      toast.success(`WhatsApp OTP sent to +91 ${cleanDigits}`)
    } catch {
      toast.error('Network error while sending OTP')
    } finally {
      setIsLoading(false)
    }
  }

  const handleVerifyOtp = async (codeOverride?: string) => {
    const code = (codeOverride ?? otp).trim()
    if (code.length !== 6) {
      toast.error('Please enter the 6-digit OTP')
      return
    }
    setIsLoading(true)
    try {
      const res = await signIn('credentials', {
        email: cleanDigits,
        otp: code,
        redirect: false,
      })
      if (res?.error) {
        toast.error('Invalid or expired OTP. Please try again.')
        return
      }
      toast.success('Verified! Placing your order...')
      onClose()
      onVerified()
    } catch {
      toast.error('Verification failed. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 36 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 36 }}
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-white dark:bg-zinc-950 border-t sm:border border-slate-200 dark:border-zinc-800 w-full sm:max-w-md rounded-t-[24px] sm:rounded-[24px] px-4 pt-2.5 pb-[calc(20px+env(safe-area-inset-bottom,0px))] sm:p-5 shadow-2xl space-y-4"
        >
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-zinc-700 mx-auto sm:hidden" />

          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[15px] font-black text-slate-900 dark:text-white leading-tight">
                  Quick Verification to Place Order
                </h3>
                <p className="text-[11.5px] font-medium text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
                  Your session timed out for security. Verify your mobile number to continue your ₹{formattedTotal} order.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close verification"
              className="h-8 w-8 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {step === 'PHONE' ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 px-3 py-2.5">
                <span className="text-xs font-black text-slate-500 dark:text-zinc-400">+91</span>
                <input
                  type="tel"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10-digit mobile number"
                  className="w-full bg-transparent text-sm font-bold text-slate-900 dark:text-white focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={isLoading || cleanDigits.length !== 10}
                onClick={handleSendOtp}
                className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <span>Send WhatsApp OTP &amp; Continue</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 rounded-xl px-3 py-2 flex items-center justify-between">
                <span>6-digit OTP sent to +91 {cleanDigits}</span>
                <button
                  type="button"
                  onClick={() => setStep('PHONE')}
                  className="font-bold underline cursor-pointer"
                >
                  Change
                </button>
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={otp}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 6)
                  setOtp(v)
                  if (v.length === 6 && !isLoading) handleVerifyOtp(v)
                }}
                placeholder="• • • • • •"
                className="w-full h-12 text-center text-lg tracking-[0.5em] font-black rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={isLoading || otp.length !== 6}
                onClick={() => handleVerifyOtp()}
                className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Verify &amp; Place ₹{formattedTotal} Order</span>
                  </>
                )}
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
