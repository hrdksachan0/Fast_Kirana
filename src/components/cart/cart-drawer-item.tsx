'use client'

import { Minus, Plus } from 'lucide-react'
import { formatPrice, formatTime12h, cn } from '@/lib/utils'
import { ProductImage } from '@/components/product/product-image'

interface CartDrawerItemProps {
  item: any
  freeInfo?: { freeQty: number; badgeText?: string }
  isStoreClosed: boolean
  settings: any
  onRemove: (id: string, name: string) => void
  onUpdateQuantity: (id: string, name: string, quantity: number) => void
}

export function CartDrawerItem({
  item,
  freeInfo,
  isStoreClosed,
  settings,
  onRemove,
  onUpdateQuantity,
}: CartDrawerItemProps) {
  const isFreeItem = Boolean(freeInfo && freeInfo.freeQty > 0)
  const freeQty = freeInfo ? freeInfo.freeQty : 0
  const isFullyFree = isFreeItem && freeQty >= item.quantity
  const isPartiallyFree = isFreeItem && freeQty > 0 && freeQty < item.quantity

  const perItemSaving = isFullyFree
    ? item.product.price * item.quantity
    : isPartiallyFree
    ? item.product.price * freeQty
    : item.product.mrp > item.product.price
    ? (item.product.mrp - item.product.price) * item.quantity
    : 0

  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 px-3 py-2.5 transition-colors relative",
        isFullyFree
          ? "bg-gradient-to-r from-emerald-500/10 via-emerald-50/40 to-white dark:from-emerald-950/40 dark:via-emerald-950/20 dark:to-zinc-900"
          : isPartiallyFree
          ? "bg-emerald-50/30 dark:bg-emerald-950/20"
          : "bg-white dark:bg-zinc-900"
      )}
    >
      {/* Free Badge ribbon */}
      {isFreeItem && (
        <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-emerald-500/20">
          <span className="inline-flex items-center gap-1 text-[9.5px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-600 text-white shadow-xs">
            <span>🎁</span>
            <span>{freeInfo?.badgeText || '100% FREE (BOGO)'}</span>
          </span>
          <span className="text-[9.5px] font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-0.5">
            <span>✨</span>
            <span>{isFullyFree ? '100% Free Item Unlocked' : `${freeQty} of ${item.quantity} Free`}</span>
          </span>
        </div>
      )}

      <div className="flex items-center gap-2.5">
        {/* Product image */}
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800/80 overflow-hidden">
          <ProductImage
            src={item.product.imageUrl}
            alt={item.product.name}
            categorySlug={item.product.category?.slug}
            className="h-full w-full object-contain p-1"
          />
        </div>

        {/* Product details */}
        <div className="flex-1 min-w-0">
          <h4 className="text-[12.5px] sm:text-[13px] font-bold text-zinc-850 dark:text-zinc-100 line-clamp-2 leading-tight break-words">
            {item.product.name}
          </h4>
          {item.product.unit && (
            <p className="text-[10px] text-zinc-500 font-semibold mt-0.5 leading-none">{item.product.unit}</p>
          )}
          {Array.isArray(item.product.selectedAddons) && item.product.selectedAddons.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {item.product.selectedAddons.map((addon: any) => (
                <span
                  key={addon.name}
                  className="inline-flex items-center text-[9px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/40"
                >
                  +{addon.name} (₹{addon.price})
                </span>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
            {isFullyFree ? (
              <>
                <span className="text-[11px] text-zinc-400 dark:text-zinc-500 line-through font-bold">
                  {formatPrice(item.product.price * item.quantity)}
                </span>
                <span className="text-[13px] font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  ₹0
                  <span className="text-[9.5px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    FREE
                  </span>
                </span>
              </>
            ) : isPartiallyFree ? (
              <>
                <span className="text-[11px] text-zinc-400 dark:text-zinc-500 line-through font-bold">
                  {formatPrice(item.product.price * item.quantity)}
                </span>
                <span className="text-[13px] font-black text-emerald-600 dark:text-emerald-400">
                  {formatPrice(item.product.price * (item.quantity - freeQty))}
                </span>
                <span className="text-[9.5px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded border border-emerald-500/25">
                  ({freeQty} FREE)
                </span>
              </>
            ) : (
              <>
                <span className="text-[13px] font-black text-zinc-900 dark:text-zinc-100">{formatPrice(item.product.price)}</span>
                {item.product.mrp > item.product.price && (
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500 line-through font-semibold">{formatPrice(item.product.mrp)}</span>
                )}
              </>
            )}
            {perItemSaving > 0 && (
              <span className="text-[9.5px] font-extrabold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded border border-emerald-200/70 dark:border-emerald-800/40 leading-none">
                {isFreeItem ? `🎉 Saved ${formatPrice(perItemSaving)}` : `Save ${formatPrice(perItemSaving)}`}
              </span>
            )}
          </div>
          {isStoreClosed ? (
            <p className="text-[9px] font-black text-rose-500 mt-1 flex items-center gap-1 leading-none">
              <span>🏪</span> Closed (Timings: {
                (item.product.category?.slug === 'restaurant')
                  ? `${formatTime12h(settings.restaurant_open_time)} - ${formatTime12h(settings.restaurant_close_time)}`
                  : `${formatTime12h(settings.cafe_open_time)} - ${formatTime12h(settings.cafe_close_time)}`
              })
            </p>
          ) : item.product.stock <= 0 || item.product.isAvailable === false ? (
            <p className="text-[9px] font-black text-red-550 mt-1 flex items-center gap-1">
              <span>❌</span> Out of Stock
            </p>
          ) : item.product.stock > 0 && item.quantity > item.product.stock ? (
            <p className="text-[9px] font-black text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
              <span>⚠️</span> Only {item.product.stock} available
            </p>
          ) : null}
        </div>

        {/* Blinkit/Zepto-style compact emerald quantity stepper */}
        <div className="flex items-center rounded-lg bg-emerald-600 text-white shadow-xs shrink-0 overflow-hidden h-7">
          <button
            type="button"
            onClick={() => {
              if (item.quantity === 1) {
                onRemove(item.product.id, item.product.name)
              } else {
                onUpdateQuantity(item.product.id, item.product.name, item.quantity - 1)
              }
            }}
            className="flex h-7 w-7 items-center justify-center hover:bg-emerald-700 transition-colors cursor-pointer active:scale-90"
            aria-label="Decrease quantity"
          >
            <Minus size={12} strokeWidth={3} />
          </button>
          <span className="min-w-[18px] text-center text-[11.5px] font-black tabular-nums">
            {item.quantity}
          </span>
          <button
            type="button"
            disabled={(item.product.stock > 0 && item.quantity >= item.product.stock) || isStoreClosed}
            onClick={() => onUpdateQuantity(item.product.id, item.product.name, item.quantity + 1)}
            className="flex h-7 w-7 items-center justify-center hover:bg-emerald-700 transition-colors cursor-pointer active:scale-90 disabled:opacity-40 disabled:pointer-events-none"
            aria-label="Increase quantity"
          >
            <Plus size={12} strokeWidth={3} />
          </button>
        </div>
      </div>
    </div>
  )
}
