'use client'

import { Plus, Minus, ShoppingBag } from 'lucide-react'
import { useCart } from '@/hooks/use-cart'
import { Button } from '@/components/ui/button'
import { Product } from '@/types'
import { useUIStore } from '@/stores/ui-store'
import { isCafeProduct, getProductLimit, isProductStoreClosed } from '@/lib/utils'
import { useRouter } from 'next/navigation'
import { triggerHaptic } from '@/lib/haptic'
import { useLiveStock } from '@/components/providers/live-stock-provider'
import { useMemo, useState, useEffect, useCallback } from 'react'
import { usePushNotification } from '@/hooks/use-push-notification'
import { toast } from 'sonner'
import { Bell, Check } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ProductDetailActionsProps {
  product: Product
}

export function ProductDetailActions({ product }: ProductDetailActionsProps) {
  const router = useRouter()
  const { getItemQuantity, addItem, updateQuantity } = useCart()
  const quantity = getItemQuantity(product.id)
  const groceryMartOpen = useUIStore((s) => s.groceryMartOpen)
  const cafeOpen = useUIStore((s) => s.cafeOpen)
  const restaurantOpen = useUIStore((s) => s.restaurantOpen)
  const categoryStatus = useUIStore((s) => s.categoryStatus) || {}

  const isStoreClosed = isProductStoreClosed(
    product,
    { groceryMartOpen, cafeOpen, restaurantOpen },
    categoryStatus
  )

  const isCafe = isCafeProduct(product)

  const liveState = useLiveStock(product.id)
  const resolvedStock = liveState !== null ? liveState.stock : product.stock
  const resolvedPrice = liveState !== null ? liveState.price : product.price
  const resolvedMrp = liveState !== null ? liveState.mrp : product.mrp
  const resolvedIsAvailable = liveState !== null ? liveState.isAvailable : product.isAvailable
  
  const resolvedDiscount = useMemo(() => {
    if (liveState === null) return product.discount
    if (resolvedMrp <= resolvedPrice) return 0
    return Math.max(0, Math.round(((resolvedMrp - resolvedPrice) / resolvedMrp) * 100))
  }, [liveState, resolvedMrp, resolvedPrice, product.discount])

  const cartProduct = useMemo(() => ({
    id: product.id,
    name: product.name,
    slug: product.slug,
    imageUrl: product.imageUrl,
    mrp: resolvedMrp,
    price: resolvedPrice,
    discount: resolvedDiscount,
    unit: product.unit,
    stock: resolvedStock,
    isAvailable: resolvedIsAvailable,
    category: product.category,
    tags: product.tags,
    restaurantId: (product as any).restaurantId || (product as any).restaurant?.id,
    restaurantName: (product as any).restaurantName || (product as any).restaurant?.name,
    restaurant: (product as any).restaurant,
    menuSection: (product as any).menuSection || null,
  }), [product, resolvedMrp, resolvedPrice, resolvedDiscount, resolvedStock, resolvedIsAvailable])

  const { subscribe } = usePushNotification()
  const [isNotifySubscribed, setIsNotifySubscribed] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsNotifySubscribed(localStorage.getItem(`notify-stock-${product.id}`) === 'true')
    }
  }, [product.id])

  const handleNotifyMe = useCallback(() => {
    if (isNotifySubscribed) {
      toast.success(`You are already subscribed to stock alerts for ${product.name}.`)
      return
    }

    subscribe(() => {
      localStorage.setItem(`notify-stock-${product.id}`, 'true')
      setIsNotifySubscribed(true)
      toast.success(`🔔 Alert saved! We'll notify you when ${product.name} is back in stock.`, {
        id: `notify-stock-alert-${product.id}`,
      })
    })
  }, [isNotifySubscribed, product.id, product.name, subscribe])

  const isSoldOut = (typeof resolvedStock === 'number' ? resolvedStock : 0) <= 0 || resolvedIsAvailable === false

  const handleAdd = () => {
    if (isSoldOut) {
      toast.error(`Sorry, ${product.name} is currently out of stock!`)
      return
    }
    addItem(cartProduct)
  }

  const handleExpressBuy = () => {
    if (isSoldOut) {
      toast.error(`Sorry, ${product.name} is currently out of stock!`)
      return
    }
    if (quantity === 0) {
      addItem(cartProduct)
    }
    triggerHaptic('success')
    router.push('/checkout')
  }

  return (
    <div className="flex items-center gap-2.5 w-full">
      <div className="flex-1 sm:flex-grow-0">
        {quantity === 0 ? (
          <Button
            onClick={() => {
              triggerHaptic('medium')
              if (isSoldOut) {
                handleNotifyMe()
              } else {
                handleAdd()
              }
            }}
            disabled={!isSoldOut && isStoreClosed}
            className={cn(
              "w-full sm:w-auto h-[50px] px-7 font-black rounded-[14px] transition-all duration-200 flex items-center justify-center gap-2 text-[14px] cursor-pointer active:scale-[0.98]",
              isSoldOut
                ? "bg-amber-500 hover:bg-amber-600 text-white shadow-md"
                : "bg-gradient-to-r from-[#15803D] to-[#008736] hover:from-[#166534] hover:to-[#047857] text-white shadow-[0_6px_16px_rgba(21,128,61,0.28)] disabled:opacity-50 disabled:cursor-not-allowed"
            )}
          >
            {isSoldOut ? (
              isNotifySubscribed ? (
                <>
                  <Check className="h-4.5 w-4.5 stroke-[3]" />
                  Alert Activated
                </>
              ) : (
                <>
                  <Bell className="h-4.5 w-4.5" />
                  Notify Me
                </>
              )
            ) : isStoreClosed ? (
              isCafe ? 'Cafe Closed' : 'Mart Closed'
            ) : (
              <>
                <ShoppingBag className="h-4.5 w-4.5 stroke-[2.4]" />
                Add to Cart
              </>
            )}
          </Button>
        ) : (
          <div className="flex h-[50px] w-full sm:w-40 items-center justify-between rounded-[14px] bg-gradient-to-r from-[#15803D] to-[#008736] text-white font-black shadow-[0_6px_16px_rgba(21,128,61,0.28)] overflow-hidden">
            <button
              onClick={() => {
                triggerHaptic('medium')
                updateQuantity(product.id, product.name, quantity - 1)
              }}
              className="flex-1 h-full flex items-center justify-center hover:bg-black/15 active:scale-90 transition-colors cursor-pointer"
              aria-label="Decrease quantity"
            >
              <Minus className="h-4.5 w-4.5 stroke-[3]" />
            </button>
            <span className="text-[16px] font-black select-none tabular-nums px-2">{quantity}</span>
            <button
              onClick={() => {
                triggerHaptic('light')
                updateQuantity(product.id, product.name, quantity + 1)
              }}
              disabled={(resolvedStock > 0 && quantity >= resolvedStock) || isStoreClosed}
              className="flex-1 h-full flex items-center justify-center hover:bg-black/15 active:scale-90 transition-colors disabled:opacity-50 cursor-pointer"
              aria-label="Increase quantity"
            >
              <Plus className="h-4.5 w-4.5 stroke-[3]" />
            </button>
          </div>
        )}
      </div>

      {!isSoldOut && !isStoreClosed && (
        <button
          type="button"
          onClick={handleExpressBuy}
          className="h-[50px] px-5 rounded-[14px] border-[1.5px] border-[#E20A22] bg-rose-50/70 dark:bg-rose-950/30 text-[#E20A22] dark:text-rose-400 hover:bg-[#E20A22] hover:text-white font-black text-[13.5px] transition-all active:scale-[0.98] cursor-pointer shrink-0"
        >
          Buy Now
        </button>
      )}
    </div>
  )
}
