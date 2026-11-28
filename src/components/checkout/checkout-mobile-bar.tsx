'use client'

import { Loader2, ArrowRight, MapPin } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatPrice } from '@/lib/formatters'
import { Address } from '@/types'
import { triggerHaptic } from '@/lib/haptic'

interface CheckoutMobileBarProps {
  grandTotal: number
  selectedAddress?: Address
  isPlacingOrder: boolean
  isSavingAddress: boolean
  paymentMethod: string
  handlePlaceOrderClick: () => void
}

export function CheckoutMobileBar({
  grandTotal,
  selectedAddress,
  isPlacingOrder,
  isSavingAddress,
  paymentMethod,
  handlePlaceOrderClick,
}: CheckoutMobileBarProps) {
  const isDisabled = isPlacingOrder || isSavingAddress

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-white/95 dark:bg-zinc-950/95 backdrop-blur-xl border-t border-slate-200/90 dark:border-zinc-800 shadow-[0_-4px_18px_rgba(15,23,42,0.08)]"
      style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)' }}
    >
      {/* Subtle Selected Address Strip */}
      <div className="px-4 py-1.5 bg-slate-50/90 dark:bg-zinc-900/80 border-b border-slate-100 dark:border-zinc-800/80 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
        <MapPin className="w-3.5 h-3.5 text-[#E20A22] shrink-0" />
        <span className="truncate">
          {selectedAddress
            ? `Delivering to ${selectedAddress.label || 'Home'} • ${selectedAddress.street}`
            : 'Select a delivery address to continue'}
        </span>
      </div>

      {/* Main Action Row (Matches Flutter CheckoutBottomBar) */}
      <div className="px-4 pt-2.5 flex items-center gap-3.5">
        <div className="flex flex-col shrink-0">
          <span className="text-[10px] font-extrabold text-slate-500 dark:text-zinc-400 uppercase tracking-[0.04em] leading-none">
            TOTAL BILL
          </span>
          <span className="text-[20px] font-black text-[#0F172A] dark:text-white tracking-[-0.02em] leading-tight mt-0.5 tabular-nums">
            {formatPrice(grandTotal)}
          </span>
        </div>

        <button
          type="button"
          disabled={isDisabled}
          onClick={() => {
            triggerHaptic('medium')
            handlePlaceOrderClick()
          }}
          className={cn(
            'flex-1 h-[50px] px-4 rounded-[14px] text-white font-black text-[14px] tracking-tight flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer shadow-[0_6px_16px_rgba(21,128,61,0.28)]',
            'bg-gradient-to-r from-[#15803D] to-[#008736] hover:from-[#166534] hover:to-[#047857]',
            isDisabled && 'opacity-60 cursor-not-allowed shadow-none'
          )}
        >
          {isDisabled ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-white" />
              <span>{isSavingAddress ? 'Saving Address...' : 'Processing...'}</span>
            </>
          ) : (
            <>
              <span>{grandTotal <= 0 ? 'Confirm Free Order' : 'Proceed to Pay'}</span>
              <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center">
                <ArrowRight className="h-3.5 w-3.5 text-white stroke-[2.8]" />
              </span>
            </>
          )}
        </button>
      </div>
    </div>
  )
}
