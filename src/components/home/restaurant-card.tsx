'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Star, Heart, Clock, MapPin, Bike, Sparkles, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Restaurant } from '@/types'
import { motion } from 'framer-motion'
import { triggerHaptic } from '@/lib/haptic'
import { checkStoreOperatingStatus } from '@/lib/restaurant-schedule'

interface RestaurantCardProps {
  restaurant: Restaurant
  index?: number
}

export function RestaurantCard({ restaurant, index = 0 }: RestaurantCardProps) {
  const [isFavourite, setIsFavourite] = useState(false)

  const handleFavourite = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    triggerHaptic('light')
    setIsFavourite(!isFavourite)
  }

  const operatingStatus = checkStoreOperatingStatus(restaurant)
  const offerText = restaurant.discountOffer || restaurant.discountBadge || '50% OFF UPTO ₹100'
  const ratingVal = restaurant.rating > 0 ? restaurant.rating : 4.3

  // Resolve cuisines
  const cuisinesList = restaurant.cuisineTags && restaurant.cuisineTags.length > 0
    ? restaurant.cuisineTags.slice(0, 3).join(', ')
    : 'North Indian, Fast Food, Biryani'

  // Image resolution
  const effectiveImage = restaurant.bannerUrl || 
    (restaurant.slug?.includes('as-') || restaurant.name?.toLowerCase().includes('a.s') 
      ? '/as_restaurant_banner.webp' 
      : restaurant.slug?.includes('wedson') 
        ? '/wedson_restaurant_banner.webp' 
        : restaurant.logoUrl || 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=800&q=80')

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: index * 0.04, ease: 'easeOut' }}
    >
      <Link
        href={`/food/${restaurant.id || restaurant.slug}`}
        prefetch={false}
        className="block group"
      >
        <div className={cn(
          "relative bg-white dark:bg-zinc-900 rounded-[20px] border border-slate-200/80 dark:border-zinc-800/80",
          "shadow-[0_4px_16px_rgba(15,23,42,0.05)] hover:shadow-[0_12px_28px_rgba(15,23,42,0.1)] hover:border-slate-300 dark:hover:border-zinc-700",
          "transition-all duration-300 overflow-hidden flex flex-col hover:-translate-y-0.5",
          !operatingStatus.isOpen && "opacity-75"
        )}>
          {/* 1. TOP HERO IMAGE BANNER (Flutter RestaurantCard Parity — responsive 16:8.5 ratio prevents left/right text cropping on narrow mobile) */}
          <div className="relative w-full aspect-[16/8.5] overflow-hidden bg-slate-100 dark:bg-zinc-800">
            <Image
              src={effectiveImage}
              alt={restaurant.name}
              fill
              className="object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            />

            {/* Gradient Overlays for Readability */}
            <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />
            <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/40 to-transparent pointer-events-none" />

            {/* Top-Left Badges: Pure Veg / Top Rated */}
            <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5 flex-wrap">
              {restaurant.isPureVeg && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xs text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 shadow-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                  Pure Veg
                </span>
              )}
              {ratingVal >= 4.5 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] bg-amber-500 text-white text-[9.5px] font-black uppercase tracking-wider shadow-xs">
                  ★ Top Rated
                </span>
              )}
            </div>

            {/* Top-Right: Favorite Heart Button */}
            <button
              onClick={handleFavourite}
              aria-label="Add to favorites"
              className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md flex items-center justify-center transition-all cursor-pointer shadow-sm"
            >
              <Heart
                size={16}
                className={cn(
                  "drop-shadow transition-all duration-200",
                  isFavourite
                    ? "fill-red-500 text-red-500 scale-110"
                    : "fill-black/30 text-white stroke-[2]"
                )}
              />
            </button>

            {/* Bottom-Left: Offer Callout + Bottom-Right: Delivery ETA Pill */}
            <div className="absolute inset-x-3 bottom-2.5 z-10 flex items-end justify-between gap-2 pointer-events-none">
              {(restaurant.discountOffer || restaurant.discountBadge) ? (
                <div className="flex flex-col min-w-0">
                  <span className="text-[15px] sm:text-[16px] font-black text-white tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)] leading-tight truncate uppercase">
                    {offerText}
                  </span>
                </div>
              ) : (
                <span />
              )}

              {restaurant.deliveryTime && !restaurant.deliveryTime.toLowerCase().includes('fresh') && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] bg-white/95 dark:bg-zinc-900/95 text-[#0F172A] dark:text-white text-[10px] font-extrabold shadow-sm shrink-0">
                  <Clock className="w-3 h-3 text-[#16A34A] stroke-[2.5]" />
                  {restaurant.deliveryTime}
                </span>
              )}
            </div>



            {/* Closed Overlay */}
            {!operatingStatus.isOpen && (
              <div className="absolute inset-0 bg-black/75 backdrop-blur-[2px] flex flex-col items-center justify-center p-3 text-center z-20 pointer-events-none">
                <span className="bg-rose-600 text-white text-xs font-black px-3 py-1 rounded-full uppercase tracking-wider shadow-lg">
                  Closed Now
                </span>
                <span className="text-[11px] text-zinc-200 mt-1.5 font-semibold">
                  {operatingStatus.isClosedByOwner
                    ? ((restaurant as any).closeReason || 'Not accepting orders right now')
                    : operatingStatus.formattedScheduleStr?.startsWith('Opens')
                      ? operatingStatus.formattedScheduleStr
                      : operatingStatus.formattedScheduleStr
                        ? `Opens ${operatingStatus.formattedScheduleStr}`
                        : 'Opens Tomorrow'}
                </span>
              </div>
            )}
          </div>

          {/* 2. CARD CONTENT DETAILS (Zomato Hierarchy) */}
          <div className="p-3.5 sm:p-4 flex flex-col flex-1 justify-between gap-1.5">
            <div>
              {/* Row 1: Restaurant Name + Signature Green Rating Pill */}
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base sm:text-[17px] font-black text-zinc-900 dark:text-zinc-100 group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors truncate tracking-tight">
                  {restaurant.name}
                </h3>
                
                {/* Zomato Green Rating Badge */}
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#24963F] text-white font-black text-xs shadow-xs shrink-0 tracking-wide">
                  <span>{ratingVal.toFixed(1)}</span>
                  <Star size={10} className="fill-white stroke-none" />
                </div>
              </div>

              {/* Row 2: Cuisines */}
              <div className="text-xs sm:text-[13px] text-zinc-500 dark:text-zinc-400 font-medium mt-1 truncate">
                {cuisinesList}
              </div>

              {/* Row 3: Location / Area */}
              <div className="flex items-center gap-1 text-[11px] sm:text-xs text-zinc-400 dark:text-zinc-500 font-medium truncate mt-1">
                <MapPin size={12} className="text-zinc-400 shrink-0" />
                <span className="truncate">{restaurant.address || restaurant.city || 'Ghatampur Market'}</span>
              </div>
            </div>

            {/* Dashed Separator */}
            <div className="border-t border-dashed border-zinc-200 dark:border-zinc-800 my-1" />

            {/* Row 4: Zomato Footer Strip (Safety / Free Delivery & Menu CTA) */}
            <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">
              <div className="flex items-center gap-1.5 truncate">
                <Bike size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate font-semibold text-zinc-700 dark:text-zinc-300">
                  Free Delivery above ₹149
                </span>
              </div>

              <span className={cn(
                "font-bold transition-transform flex items-center gap-0.5 shrink-0 pl-2 text-[11px] sm:text-xs",
                operatingStatus.isOpen 
                  ? "text-red-600 dark:text-red-400 group-hover:translate-x-0.5" 
                  : "text-zinc-400 dark:text-zinc-500 font-semibold"
              )}>
                {operatingStatus.isOpen ? "Menu →" : "Closed"}
              </span>
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  )
}

