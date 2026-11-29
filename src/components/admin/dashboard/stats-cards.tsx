'use client'

import React from 'react'
import { ShoppingBag, IndianRupee, TrendingUp, Zap } from 'lucide-react'
import { formatPrice } from '@/lib/utils'

export interface DashboardStats {
  todaySales?: number
  todayOrdersCount?: number
  netSales?: number
  todayDeliveryFee?: number
  todayPackagingFee?: number
  revenue?: number
  groceryRevenue?: number
  restaurantRevenue?: number
  orderCount?: number
  activeOrderCount?: number
  lowStockCount?: number
  userCount?: number
}

export interface DashboardStatsCardsProps {
  stats: DashboardStats
}

export function DashboardStatsCards({ stats }: DashboardStatsCardsProps) {
  const cards = [
    {
      label: 'Gross Sales Today',
      value: formatPrice(stats.todaySales || 0),
      sub: `₹${Math.round(stats.todayDeliveryFee || 0)} del · ₹${Math.round(stats.todayPackagingFee || 0)} pack`,
      icon: IndianRupee,
      color: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-500/10 border-emerald-500/20',
      border: 'border-emerald-500/25 hover:border-emerald-500/45',
      accent: 'from-emerald-500 to-teal-400',
    },
    {
      label: 'Net Delivered',
      value: formatPrice(stats.netSales || 0),
      sub: 'Completed today',
      icon: TrendingUp,
      color: 'text-teal-600 dark:text-teal-400',
      bg: 'bg-teal-500/10 border-teal-500/20',
      border: 'border-teal-500/25 hover:border-teal-500/45',
      accent: 'from-teal-500 to-cyan-400',
    },
    {
      label: 'Orders Today',
      value: String(stats.todayOrdersCount ?? stats.orderCount ?? 0),
      sub: `${stats.orderCount || 0} all-time total`,
      icon: ShoppingBag,
      color: 'text-blue-600 dark:text-blue-400',
      bg: 'bg-blue-500/10 border-blue-500/20',
      border: 'border-blue-500/25 hover:border-blue-500/45',
      accent: 'from-blue-500 to-indigo-400',
    },
    {
      label: 'Live Queue',
      value: String(stats.activeOrderCount || 0),
      sub: (stats.activeOrderCount || 0) > 0 ? 'Processing now' : 'Queue clear',
      icon: Zap,
      color: 'text-orange-600 dark:text-orange-400',
      bg: 'bg-orange-500/10 border-orange-500/20',
      border: 'border-orange-500/25 hover:border-orange-500/45',
      accent: 'from-orange-500 to-amber-400',
      pulse: (stats.activeOrderCount || 0) > 0,
    },
  ]

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 mb-5">
      {cards.map((card, idx) => {
        const Icon = card.icon
        return (
          <div
            key={idx}
            className={`relative overflow-hidden rounded-2xl bg-card border ${card.border} p-3.5 sm:p-4 shadow-xs hover:shadow-md transition-all duration-200`}
          >
            <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${card.accent} opacity-75`} />

            {/* Top: icon + label */}
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-text-secondary truncate">
                {card.label}
              </span>
              <div className={`h-7 w-7 sm:h-8 sm:w-8 shrink-0 rounded-xl border flex items-center justify-center ${card.bg}`}>
                <Icon className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${card.color}`} />
              </div>
            </div>

            {/* Value */}
            <h3 className="text-xl sm:text-2xl font-black text-text-primary tracking-tight tabular-nums leading-none">
              {card.value}
            </h3>

            {/* Subtitle */}
            <p className={`text-[10px] sm:text-[11px] font-bold mt-1.5 truncate ${card.pulse ? 'text-orange-600 dark:text-orange-400' : 'text-text-secondary'}`}>
              {card.pulse && <span className="inline-block w-1.5 h-1.5 rounded-full bg-orange-500 animate-ping mr-1.5 align-middle" />}
              {card.sub}
            </p>
          </div>
        )
      })}
    </div>
  )
}
