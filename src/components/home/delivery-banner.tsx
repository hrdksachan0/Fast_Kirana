'use client'

import { Truck, Sparkles, ShieldCheck, Store } from 'lucide-react'
import { useUIStore } from '@/stores/ui-store'

export function DeliveryBanner() {
  const settings = useUIStore((s) => s.settings) || {}
  const t1Threshold = settings['delivery_threshold_tier1'] || settings['grocery_free_delivery_threshold'] || '149'
  const t2Threshold = settings['delivery_threshold_tier2'] || '249'
  const t3Threshold = settings['delivery_threshold_tier3'] || '349'
  const t1Fee = settings['delivery_fee_tier1'] || settings['delivery_fee'] || '25'
  const t2Fee = settings['delivery_fee_tier2'] || '35'
  const t3Fee = settings['delivery_fee_tier3'] || '50'

  return (
    <section className="py-2 md:py-4 mt-0 mb-0 px-1">
      {/* Floating Tagline Pill */}
      <div className="flex justify-center mb-3">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] min-[375px]:text-[9.5px] md:text-xs font-semibold bg-white/95 dark:bg-zinc-900/65 border border-zinc-200/60 dark:border-zinc-800/50 shadow-2xs backdrop-blur-md text-text-primary tracking-tight whitespace-nowrap max-w-full overflow-hidden">
          <Store className="h-3.5 w-3.5 text-primary shrink-0" />
          <span>From Your Town&apos;s Dark Store — Packed &amp; Delivered by <span className="text-primary font-bold">FastMinute</span></span>
        </span>
      </div>

      {/* 3 Columns Grid of Premium Micro-Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 md:gap-5">
        {/* Instant Delivery */}
        <div className="group flex items-center md:items-start gap-3 p-3 sm:p-4 rounded-2xl bg-white/60 dark:bg-zinc-950/45 border border-zinc-200/50 dark:border-zinc-800/40 shadow-2xs hover:border-primary/20 dark:hover:border-primary/20 hover:bg-white/80 dark:hover:bg-zinc-900/30 transition-all duration-300">
          <div className="flex h-10 w-10 md:h-11 md:w-11 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary/10 to-primary/5 text-primary border border-primary/10 shadow-3xs">
            <Truck className="h-5 w-5 text-primary" />
          </div>
          <div className="text-left min-w-0">
            <h3 className="text-xs md:text-sm font-bold text-text-primary">Fast Express Delivery</h3>
            <p className="text-[10.5px] md:text-xs text-text-secondary mt-0.5 leading-snug font-medium">
              Delivered fresh from local dark stores to your doorstep within 5 km.
            </p>
          </div>
        </div>

        {/* Free Shipping */}
        <div className="group flex items-center md:items-start gap-3 p-3 sm:p-4 rounded-2xl bg-white/60 dark:bg-zinc-950/45 border border-zinc-200/50 dark:border-zinc-800/40 shadow-2xs hover:border-accent/20 dark:hover:border-accent/20 hover:bg-white/80 dark:hover:bg-zinc-900/30 transition-all duration-300">
          <div className="flex h-10 w-10 md:h-11 md:w-11 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent/10 to-accent/5 text-accent border border-accent/10 shadow-3xs">
            <Sparkles className="h-5 w-5 text-accent" />
          </div>
          <div className="text-left min-w-0">
            <h3 className="text-xs md:text-sm font-bold text-text-primary">Smart Shipping Rates</h3>
            <div className="text-[10.5px] md:text-xs text-text-secondary mt-0.5 leading-snug font-medium space-y-0.5">
              <div className="truncate">📍 0–2 km: FREE ≥₹{t1Threshold} (else ₹{t1Fee})</div>
              <div className="truncate">📍 2–3 km: FREE ≥₹{t2Threshold} (else ₹{t2Fee})</div>
              <div className="truncate">📍 3–5 km: FREE ≥₹{t3Threshold} (else ₹{t3Fee})</div>
            </div>
          </div>
        </div>

        {/* Freshness */}
        <div className="group flex items-center md:items-start gap-3 p-3 sm:p-4 rounded-2xl bg-white/60 dark:bg-zinc-950/45 border border-zinc-200/50 dark:border-zinc-800/40 shadow-2xs hover:border-discount/20 dark:hover:border-discount/20 hover:bg-white/80 dark:hover:bg-zinc-900/30 transition-all duration-300">
          <div className="flex h-10 w-10 md:h-11 md:w-11 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-discount/10 to-discount/5 text-discount border border-discount/10 shadow-3xs">
            <ShieldCheck className="h-5 w-5 text-discount" />
          </div>
          <div className="text-left min-w-0">
            <h3 className="text-xs md:text-sm font-bold text-text-primary">Super Fresh Guarantee</h3>
            <p className="text-[10.5px] md:text-xs text-text-secondary mt-0.5 leading-snug font-medium">
              Handpicked farm-fresh products. Satisfied or return at your door.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
