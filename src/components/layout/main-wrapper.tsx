'use client'

import { usePathname } from 'next/navigation'
import { useCartStore } from '@/stores/cart-store'
import { cn } from '@/lib/utils'
import { motion, MotionConfig } from 'framer-motion'

export function MainWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const hasCartItems = useCartStore((s) => (s?.items?.length || 0) > 0)
  const isCategoryPage = pathname?.startsWith('/category/')
  const isCategoryDetail = Boolean(pathname && pathname.startsWith('/category/') && pathname !== '/category')
  const isFocusedPostCart = Boolean(
    pathname?.startsWith('/checkout') ||
    pathname?.startsWith('/order/') ||
    pathname?.startsWith('/order-success/') ||
    pathname?.startsWith('/doorstep-pay/')
  )
  const isStorefrontPage = pathname?.startsWith('/food/') || pathname?.startsWith('/restaurant') || pathname?.startsWith('/cafe') || pathname?.startsWith('/cart') || pathname?.startsWith('/checkout') || pathname?.startsWith('/account') || isCategoryPage

  const isFoodRestaurant = pathname?.startsWith('/food/')
  const hidesFooter =
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/restaurant-kitchen') ||
    pathname?.startsWith('/cafe-kitchen') ||
    pathname?.startsWith('/picker') ||
    pathname?.startsWith('/delivery') ||
    pathname?.startsWith('/checkout')

  return (
    <main className={cn(
      "flex-grow min-h-[calc(100vh-80px)] transition-all duration-300 md:pb-0",
      hidesFooter ? (hasCartItems ? "pb-36" : "pb-20") : "pb-4",
      isFoodRestaurant
        ? "pt-0"
        : isCategoryDetail || isFocusedPostCart
        ? "pt-0 md:pt-[72px]"
        : isStorefrontPage
        ? "pt-[52px] md:pt-[72px]"
        : "pt-[104px] sm:pt-[106px] md:pt-[72px]"
    )}>
      <MotionConfig reducedMotion="user">
        <motion.div
          key={pathname}
          initial={{ opacity: 0.92 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="w-full"
        >
          {children}
        </motion.div>
      </MotionConfig>
    </main>
  )
}

