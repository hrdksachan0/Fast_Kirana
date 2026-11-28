'use client'

import { ShoppingBag } from 'lucide-react'
import type { CartItem } from '@/stores/cart-store'
import { useUIStore } from '@/stores/ui-store'
import { formatPrice } from '@/lib/formatters'
import { BogoCartGiftCard } from '@/components/cart/bogo-cart-gift-card'

interface CheckoutCartReviewProps {
  items: CartItem[]
  cookingInstruction: string
  setCookingInstruction: (val: string) => void
  freeGiftDetails?: any
  offerName?: string
}

export function CheckoutCartReview({
  items,
  cookingInstruction,
  setCookingInstruction,
  freeGiftDetails,
  offerName,
}: CheckoutCartReviewProps) {
  const setCartOpen = useUIStore((s) => s.setCartOpen)

  return (
    <div className="space-y-2">
      {freeGiftDetails && (
        <div className="mb-2">
          <BogoCartGiftCard giftItem={freeGiftDetails} offerName={offerName || 'BOGO Deal'} />
        </div>
      )}

      <div className="flex items-center justify-between px-0.5">
        <h3 className="text-xs sm:text-sm font-black text-text-primary flex items-center gap-1.5">
          <ShoppingBag className="h-4 w-4 text-primary" />
          <span>Order Items ({items.length})</span>
        </h3>
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="text-xs font-bold text-primary hover:underline cursor-pointer"
        >
          Edit Cart
        </button>
      </div>

      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:p-4 space-y-2.5 shadow-[0_1px_4px_rgba(0,0,0,0.03)]">
        <div className="divide-y divide-border/40">
          {items.map((item) => (
            <div
              key={item.product.id}
              className="flex justify-between items-center py-2.5 first:pt-0 last:pb-0 text-xs font-semibold"
            >
              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                {item.product.imageUrl && (
                  <img
                    src={item.product.imageUrl}
                    alt={item.product.name}
                    className="w-10 h-10 object-cover rounded-xl border border-border/50 shrink-0 bg-white"
                  />
                )}
                <div className="truncate">
                  <h4 className="text-text-primary font-bold truncate text-xs">
                    {item.product.name}
                  </h4>
                  <p className="text-[10.5px] text-text-muted mt-0.5">
                    {item.product.unit || '1 unit'} ×{' '}
                    <span className="font-bold text-text-primary">{item.quantity}</span>
                  </p>
                </div>
              </div>
              <span className="text-text-primary font-black shrink-0 text-xs">
                {formatPrice(item.product.price * item.quantity)}
              </span>
            </div>
          ))}
        </div>

        {/* Single Delivery / Cooking Note Input */}
        <div className="pt-2 border-t border-border/30">
          <div className="flex items-center gap-2 p-2 rounded-xl border border-border/70 bg-background focus-within:border-primary">
            <span className="text-sm shrink-0">📝</span>
            <input
              type="text"
              placeholder="Delivery instructions (e.g. Ring bell)..."
              value={cookingInstruction}
              onChange={(e) => setCookingInstruction(e.target.value)}
              className="w-full text-xs font-semibold bg-transparent placeholder:text-text-muted/60 focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  )
}
