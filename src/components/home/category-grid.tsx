'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Category } from '@/types'
import { useUIStore } from '@/stores/ui-store'
import { cn } from '@/lib/utils'
import { Salad, Milk, Cookie, CupSoda, Sparkles, Home, Croissant, Wheat, ShoppingBag, IceCream, ChevronLeft, ChevronRight } from 'lucide-react'
import { motion } from 'framer-motion'

interface CategoryGridProps {
  categories: Category[]
}

const iconMap: Record<string, React.ComponentType<any>> = {
  'fruits-vegetables': Salad,
  'dairy-breakfast': Milk,
  'snacks-munchies': Cookie,
  'beverages': CupSoda,
  'personal-care': Sparkles,
  'household': Home,
  'bakery-biscuits': Croissant,
  'atta-rice-dal': Wheat,
  'ice-cream': IceCream,
}

const categoryPhotos: Record<string, string> = {
  'fruits-vegetables': '/fruits_vegetables_category.webp',
  'dairy-breakfast': '/dairy_breakfast_category.webp',
  'snacks-munchies': '/snacks_munchies_category.webp',
  'beverages': '/beverages_category.webp',
  'personal-care': '/personal_care_category.webp',
  'household': '/household_category.webp',
  'bakery-biscuits': '/bakery_biscuits_category.webp',
  'atta-rice-dal': '/atta_rice_dal_category.webp',
  'ice-cream': '/ice_cream_category.webp',
  'cafe': '/cafe_category.webp',
}

export function CategoryGrid({ categories }: CategoryGridProps) {
  const groceryMartOpen = useUIStore((s) => s.groceryMartOpen)
  const cafeOpen = useUIStore((s) => s.cafeOpen)
  const categoryStatus = useUIStore((s) => s.categoryStatus) || {}

  const allDisplayCategories = useMemo(() => {
    return (categories || []).filter((cat) => !cat.parentId)
  }, [categories])

  // Map of category slugs to visual themes with glowing rings
  const colorMap: Record<string, { bg: string; text: string; gradient: string; ring: string }> = {
    'fruits-vegetables': { 
      bg: 'bg-emerald-50 dark:bg-emerald-500/5', 
      text: 'text-emerald-500 dark:text-emerald-400', 
      gradient: 'from-emerald-100/30 to-emerald-50/10 dark:from-emerald-500/10 dark:to-transparent', 
      ring: 'group-hover:border-emerald-500/50 group-hover:shadow-[0_0_15px_rgba(16,185,129,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(16,185,129,0.5)]' 
    },
    'dairy-products': { 
      bg: 'bg-amber-50 dark:bg-amber-500/5', 
      text: 'text-amber-500 dark:text-amber-400', 
      gradient: 'from-amber-100/30 to-amber-50/10 dark:from-amber-500/10 dark:to-transparent', 
      ring: 'group-hover:border-amber-500/50 group-hover:shadow-[0_0_15px_rgba(245,158,11,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(245,158,11,0.5)]' 
    },
    'dairy-breakfast': { 
      bg: 'bg-amber-50 dark:bg-amber-500/5', 
      text: 'text-amber-500 dark:text-amber-400', 
      gradient: 'from-amber-100/30 to-amber-50/10 dark:from-amber-500/10 dark:to-transparent', 
      ring: 'group-hover:border-amber-500/50 group-hover:shadow-[0_0_15px_rgba(245,158,11,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(245,158,11,0.5)]' 
    },
    'cookies-namkeen': { 
      bg: 'bg-orange-50 dark:bg-orange-500/5', 
      text: 'text-orange-500 dark:text-orange-400', 
      gradient: 'from-orange-100/30 to-orange-50/10 dark:from-orange-500/10 dark:to-transparent', 
      ring: 'group-hover:border-orange-500/50 group-hover:shadow-[0_0_15px_rgba(249,115,22,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(249,115,22,0.5)]' 
    },
    'packaged-items': { 
      bg: 'bg-rose-50 dark:bg-rose-500/5', 
      text: 'text-rose-500 dark:text-rose-400', 
      gradient: 'from-rose-100/30 to-rose-50/10 dark:from-rose-500/10 dark:to-transparent', 
      ring: 'group-hover:border-rose-500/50 group-hover:shadow-[0_0_15px_rgba(244,63,94,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(244,63,94,0.5)]' 
    },
    'dry-fruits-super-foods': { 
      bg: 'bg-purple-50 dark:bg-purple-500/5', 
      text: 'text-purple-500 dark:text-purple-400', 
      gradient: 'from-purple-100/30 to-purple-50/10 dark:from-purple-500/10 dark:to-transparent', 
      ring: 'group-hover:border-purple-500/50 group-hover:shadow-[0_0_15px_rgba(168,85,247,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(168,85,247,0.5)]' 
    },
    'cakes-chocolates': { 
      bg: 'bg-violet-50 dark:bg-violet-500/5', 
      text: 'text-violet-500 dark:text-violet-400', 
      gradient: 'from-violet-100/30 to-violet-50/10 dark:from-violet-500/10 dark:to-transparent', 
      ring: 'group-hover:border-violet-500/50 group-hover:shadow-[0_0_15px_rgba(147,51,234,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(147,51,234,0.5)]' 
    },
    'household-essentials': { 
      bg: 'bg-teal-50 dark:bg-teal-500/5', 
      text: 'text-teal-600 dark:text-teal-400', 
      gradient: 'from-teal-100/30 to-teal-50/10 dark:from-teal-500/10 dark:to-transparent', 
      ring: 'group-hover:border-teal-500/50 group-hover:shadow-[0_0_15px_rgba(20,184,166,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(20,184,166,0.5)]' 
    },
    'snacks-munchies': { 
      bg: 'bg-amber-50 dark:bg-amber-500/5', 
      text: 'text-amber-500 dark:text-amber-400', 
      gradient: 'from-amber-100/30 to-amber-50/10 dark:from-amber-500/10 dark:to-transparent', 
      ring: 'group-hover:border-amber-500/50 group-hover:shadow-[0_0_15px_rgba(245,158,11,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(245,158,11,0.5)]' 
    },
    'snacks-instant-food': { 
      bg: 'bg-amber-50 dark:bg-amber-500/5', 
      text: 'text-amber-500 dark:text-amber-400', 
      gradient: 'from-amber-100/30 to-amber-50/10 dark:from-amber-500/10 dark:to-transparent', 
      ring: 'group-hover:border-amber-500/50 group-hover:shadow-[0_0_15px_rgba(245,158,11,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(245,158,11,0.5)]' 
    },
    'dry-fruits-spices': { 
      bg: 'bg-orange-50 dark:bg-orange-500/5', 
      text: 'text-orange-500 dark:text-orange-400', 
      gradient: 'from-orange-100/30 to-orange-50/10 dark:from-orange-500/10 dark:to-transparent', 
      ring: 'group-hover:border-orange-500/50 group-hover:shadow-[0_0_15px_rgba(249,115,22,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(249,115,22,0.5)]' 
    },
    'kitchen-ration': { 
      bg: 'bg-yellow-50 dark:bg-yellow-500/5', 
      text: 'text-yellow-500 dark:text-yellow-400', 
      gradient: 'from-yellow-100/30 to-yellow-50/10 dark:from-yellow-500/10 dark:to-transparent', 
      ring: 'group-hover:border-yellow-500/50 group-hover:shadow-[0_0_15px_rgba(234,179,8,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(234,179,8,0.5)]' 
    },
    'kitchen-needs': { 
      bg: 'bg-yellow-50 dark:bg-yellow-500/5', 
      text: 'text-yellow-500 dark:text-yellow-400', 
      gradient: 'from-yellow-100/30 to-yellow-50/10 dark:from-yellow-500/10 dark:to-transparent', 
      ring: 'group-hover:border-yellow-500/50 group-hover:shadow-[0_0_15px_rgba(234,179,8,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(234,179,8,0.5)]' 
    },
    'beverages': { 
      bg: 'bg-cyan-50 dark:bg-cyan-500/5', 
      text: 'text-cyan-600 dark:text-cyan-400', 
      gradient: 'from-cyan-100/30 to-cyan-50/10 dark:from-cyan-500/10 dark:to-transparent', 
      ring: 'group-hover:border-cyan-500/50 group-hover:shadow-[0_0_15px_rgba(6,182,212,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(6,182,212,0.5)]' 
    },
    'personal-care': { 
      bg: 'bg-pink-50 dark:bg-pink-500/5', 
      text: 'text-pink-500 dark:text-pink-400', 
      gradient: 'from-pink-100/30 to-pink-50/10 dark:from-pink-500/10 dark:to-transparent', 
      ring: 'group-hover:border-pink-500/50 group-hover:shadow-[0_0_15px_rgba(236,72,153,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(236,72,153,0.5)]' 
    },
    'household': { 
      bg: 'bg-teal-50 dark:bg-teal-500/5', 
      text: 'text-teal-600 dark:text-teal-400', 
      gradient: 'from-teal-100/30 to-teal-50/10 dark:from-teal-500/10 dark:to-transparent', 
      ring: 'group-hover:border-teal-500/50 group-hover:shadow-[0_0_15px_rgba(20,184,166,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(20,184,166,0.5)]' 
    },
    'home-needs-and-cleaning': { 
      bg: 'bg-sky-50 dark:bg-sky-500/5', 
      text: 'text-sky-600 dark:text-sky-400', 
      gradient: 'from-sky-100/30 to-sky-50/10 dark:from-sky-500/10 dark:to-transparent', 
      ring: 'group-hover:border-sky-500/50 group-hover:shadow-[0_0_15px_rgba(14,165,233,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(14,165,233,0.5)]' 
    },
    'bakery-biscuits': { 
      bg: 'bg-orange-50 dark:bg-orange-500/5', 
      text: 'text-orange-500 dark:text-orange-400', 
      gradient: 'from-orange-100/30 to-orange-50/10 dark:from-orange-500/10 dark:to-transparent', 
      ring: 'group-hover:border-orange-500/50 group-hover:shadow-[0_0_15px_rgba(249,115,22,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(249,115,22,0.5)]' 
    },
    'bakery': { 
      bg: 'bg-orange-50 dark:bg-orange-500/5', 
      text: 'text-orange-500 dark:text-orange-400', 
      gradient: 'from-orange-100/30 to-orange-50/10 dark:from-orange-500/10 dark:to-transparent', 
      ring: 'group-hover:border-orange-500/50 group-hover:shadow-[0_0_15px_rgba(249,115,22,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(249,115,22,0.5)]' 
    },
    'atta-rice-dal': { 
      bg: 'bg-yellow-50 dark:bg-yellow-500/5', 
      text: 'text-yellow-500 dark:text-yellow-400', 
      gradient: 'from-yellow-100/30 to-yellow-50/10 dark:from-yellow-500/10 dark:to-transparent', 
      ring: 'group-hover:border-yellow-500/50 group-hover:shadow-[0_0_15px_rgba(234,179,8,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(234,179,8,0.5)]' 
    },
    'ice-cream': { 
      bg: 'bg-pink-50 dark:bg-pink-500/5', 
      text: 'text-pink-500 dark:text-pink-400', 
      gradient: 'from-pink-100/30 to-pink-50/10 dark:from-pink-500/10 dark:to-transparent', 
      ring: 'group-hover:border-pink-500/50 group-hover:shadow-[0_0_15px_rgba(244,63,94,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(244,63,94,0.5)]' 
    },
    'chocolates': { 
      bg: 'bg-rose-50 dark:bg-rose-500/5', 
      text: 'text-rose-500 dark:text-rose-400', 
      gradient: 'from-rose-100/30 to-rose-50/10 dark:from-rose-500/10 dark:to-transparent', 
      ring: 'group-hover:border-rose-500/50 group-hover:shadow-[0_0_15px_rgba(244,63,94,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(244,63,94,0.5)]' 
    },
    'packaged-foods': { 
      bg: 'bg-orange-50 dark:bg-orange-500/5', 
      text: 'text-orange-500 dark:text-orange-400', 
      gradient: 'from-orange-100/30 to-orange-50/10 dark:from-orange-500/10 dark:to-transparent', 
      ring: 'group-hover:border-orange-500/50 group-hover:shadow-[0_0_15px_rgba(249,115,22,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(249,115,22,0.5)]' 
    },
    'healthy-foods': { 
      bg: 'bg-emerald-50 dark:bg-emerald-500/5', 
      text: 'text-emerald-500 dark:text-emerald-400', 
      gradient: 'from-emerald-100/30 to-emerald-50/10 dark:from-emerald-500/10 dark:to-transparent', 
      ring: 'group-hover:border-emerald-500/50 group-hover:shadow-[0_0_15px_rgba(16,185,129,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(16,185,129,0.5)]' 
    },
    'groceries': { 
      bg: 'bg-blue-50 dark:bg-blue-500/5', 
      text: 'text-blue-500 dark:text-blue-400', 
      gradient: 'from-blue-100/30 to-blue-50/10 dark:from-blue-500/10 dark:to-transparent', 
      ring: 'group-hover:border-blue-500/50 group-hover:shadow-[0_0_15px_rgba(59,130,246,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(59,130,246,0.5)]' 
    },
    'cafe': { 
      bg: 'bg-amber-50 dark:bg-amber-500/5', 
      text: 'text-amber-500 dark:text-amber-400', 
      gradient: 'from-amber-100/30 to-amber-50/10 dark:from-amber-500/10 dark:to-transparent', 
      ring: 'group-hover:border-amber-500/50 group-hover:shadow-[0_0_15px_rgba(245,158,11,0.35)] dark:group-hover:shadow-[0_0_15px_rgba(245,158,11,0.5)]' 
    },
  }

  const mobileColorMap: Record<string, { bg: string; text: string; label: string; emoji: string }> = {
    'fruits-vegetables': { bg: 'bg-[#ecf7ed] dark:bg-emerald-950/20', text: 'text-[#2e7d32]', label: 'Fruits & Veg', emoji: '🥦' },
    'dairy-products': { bg: 'bg-[#fffde7] dark:bg-amber-950/20', text: 'text-[#d97706]', label: 'Milk & Dairy', emoji: '🥛' },
    'dairy-breakfast': { bg: 'bg-[#fffde7] dark:bg-amber-950/20', text: 'text-[#d97706]', label: 'Milk & Dairy', emoji: '🥛' },
    'cookies-namkeen': { bg: 'bg-[#fff7ed] dark:bg-orange-950/20', text: 'text-[#ea580c]', label: 'Cookies & Namkeen', emoji: '🍪' },
    'packaged-items': { bg: 'bg-[#fff1f2] dark:bg-rose-950/20', text: 'text-[#e11d48]', label: 'Packaged Items', emoji: '🍜' },
    'dry-fruits-super-foods': { bg: 'bg-[#faf5ff] dark:bg-purple-950/20', text: 'text-[#7c3aed]', label: 'Dry Fruits', emoji: '🥜' },
    'cakes-chocolates': { bg: 'bg-[#faf5ff] dark:bg-violet-950/20', text: 'text-[#9333ea]', label: 'Cakes & Choco', emoji: '🍫' },
    'household-essentials': { bg: 'bg-[#f0fdfa] dark:bg-teal-950/20', text: 'text-[#0d9488]', label: 'Home Care', emoji: '🧼' },
    'snacks-munchies': { bg: 'bg-[#fff8e1] dark:bg-amber-950/20', text: 'text-[#f57f17]', label: 'Snacks', emoji: '🍿' },
    'snacks-instant-food': { bg: 'bg-[#fff8e1] dark:bg-amber-950/20', text: 'text-[#f57f17]', label: 'Snacks & Instant', emoji: '🍿' },
    'dry-fruits-spices': { bg: 'bg-[#fff3e0] dark:bg-orange-950/20', text: 'text-[#e65100]', label: 'Dry Fruits & Spices', emoji: '🥜' },
    'kitchen-ration': { bg: 'bg-[#fffde7] dark:bg-yellow-950/20', text: 'text-[#fbc02d]', label: 'Kitchen & Ration', emoji: '🌾' },
    'kitchen-needs': { bg: 'bg-[#fffde7] dark:bg-yellow-950/20', text: 'text-[#fbc02d]', label: 'Kitchen Needs', emoji: '🍳' },
    'beverages': { bg: 'bg-[#eef2f6] dark:bg-slate-900/40', text: 'text-[#37474f]', label: 'Beverages', emoji: '🥤' },
    'personal-care': { bg: 'bg-[#fce4ec] dark:bg-pink-950/20', text: 'text-[#c2185b]', label: 'Personal Care', emoji: '🧴' },
    'household': { bg: 'bg-[#e0f7fa] dark:bg-teal-950/20', text: 'text-[#00838f]', label: 'Home Care', emoji: '🧼' },
    'home-needs-and-cleaning': { bg: 'bg-[#e0f7fa] dark:bg-teal-950/20', text: 'text-[#00838f]', label: 'Home Needs', emoji: '🧼' },
    'bakery': { bg: 'bg-[#efebe9] dark:bg-amber-950/10', text: 'text-[#4e342e]', label: 'Bakery & Biscuits', emoji: '🥐' },
    'bakery-biscuits': { bg: 'bg-[#efebe9] dark:bg-amber-950/10', text: 'text-[#4e342e]', label: 'Bakery', emoji: '🥐' },
    'atta-rice-dal': { bg: 'bg-[#fffde7] dark:bg-yellow-950/20', text: 'text-[#fbc02d]', label: 'Staples', emoji: '🌾' },
    'ice-cream': { bg: 'bg-[#e0f2f1] dark:bg-teal-950/20', text: 'text-[#00796b]', label: 'Ice Cream', emoji: '🍦' },
    'chocolates': { bg: 'bg-[#f3e5f5] dark:bg-purple-950/20', text: 'text-[#7b1fa2]', label: 'Chocolates & Sweets', emoji: '🍫' },
    'packaged-foods': { bg: 'bg-[#ede7f6] dark:bg-indigo-950/20', text: 'text-[#512da8]', label: 'Packaged Foods', emoji: '🥫' },
    'healthy-foods': { bg: 'bg-[#e8f5e9] dark:bg-emerald-950/20', text: 'text-[#388e3c]', label: 'Healthy Foods', emoji: '🥗' },
    'groceries': { bg: 'bg-[#e3f2fd] dark:bg-blue-950/20', text: 'text-[#1976d2]', label: 'Groceries', emoji: '🛒' },
    'cafe': { bg: 'bg-[#fff8e1] dark:bg-amber-950/20', text: 'text-[#f57f17]', label: 'Cafe', emoji: '☕' },
  }

  const getCategoryPhoto = (cat: any): string | null => {
    if (cat.imageUrl && (cat.imageUrl.startsWith('data:image/') || cat.imageUrl.startsWith('/') || cat.imageUrl.startsWith('http'))) {
      return cat.imageUrl
    }
    const slug = (cat.slug || '').toLowerCase()
    if (categoryPhotos[slug]) return categoryPhotos[slug]
    const combined = `${slug} ${(cat.name || '').toLowerCase()}`
    if (/dairy|milk|paneer|curd|butter|cheese|chhachh|ghee|dahi/i.test(combined)) return '/dairy_breakfast_category.webp'
    if (/fruit|veg|sabzi/i.test(combined)) return '/fruits_vegetables_category.webp'
    if (/cookie|namkeen|snack|munch|chips|biscuit|kurkure/i.test(combined)) return '/snacks_munchies_category.webp'
    if (/beverage|drink|juice|soda|cola|water|cold/i.test(combined)) return '/beverages_category.webp'
    if (/personal|care|hygiene|soap|shampoo|oral|hair|cosmetic/i.test(combined)) return '/personal_care_category.webp'
    if (/clean|wash|house|home|laundry|dish|pest|pooja/i.test(combined)) return '/household_category.webp'
    if (/atta|rice|dal|oil|spice|masala|kitchen|ration|grain|flour/i.test(combined)) return '/atta_rice_dal_category.webp'
    if (/ice.?cream|dessert|kulfi|cassatta/i.test(combined)) return '/ice_cream_category.webp'
    if (/cake|choco|sweet|mithai|pastry|bakery/i.test(combined)) return '/bakery_biscuits_category.webp'
    if (/cafe|restaurant|burger|pizza/i.test(combined)) return '/cafe_category.webp'
    return null
  }

  const getCategoryColor = (cat: any) => {
    const slug = (cat.slug || '').toLowerCase()
    if (colorMap[slug]) return colorMap[slug]
    const combined = `${slug} ${(cat.name || '').toLowerCase()}`
    if (/dairy|milk|paneer|curd|butter|cheese/i.test(combined)) return colorMap['dairy-products'] || colorMap['dairy-breakfast']
    if (/fruit|veg/i.test(combined)) return colorMap['fruits-vegetables']
    if (/cookie|namkeen/i.test(combined)) return colorMap['cookies-namkeen']
    if (/package|instant|noodle|pasta/i.test(combined)) return colorMap['packaged-items']
    if (/dry.?fruit|nuts/i.test(combined)) return colorMap['dry-fruits-super-foods']
    if (/cake|choco|sweet/i.test(combined)) return colorMap['cakes-chocolates']
    if (/house|clean|home/i.test(combined)) return colorMap['household-essentials']
    if (/kitchen|ration|atta|rice|dal/i.test(combined)) return colorMap['kitchen-ration']
    if (/drink|beverage/i.test(combined)) return colorMap['beverages']
    if (/personal|hygiene|care/i.test(combined)) return colorMap['personal-care']
    if (/ice.?cream/i.test(combined)) return colorMap['ice-cream']
    return {
      bg: 'bg-rose-500/5 dark:bg-rose-950/10 hover:bg-rose-500/10',
      text: 'text-rose-500 dark:text-rose-450',
      gradient: 'from-rose-500/10 to-rose-50/5',
      ring: 'group-hover:ring-rose-500/20 hover:border-rose-500/30',
    }
  }

  const getCategoryMobileConfig = (cat: any) => {
    const slug = (cat.slug || '').toLowerCase()
    if (mobileColorMap[slug]) return mobileColorMap[slug]
    const combined = `${slug} ${(cat.name || '').toLowerCase()}`
    if (/dairy|milk|paneer|curd|butter|cheese/i.test(combined)) return mobileColorMap['dairy-products'] || mobileColorMap['dairy-breakfast']
    if (/fruit|veg/i.test(combined)) return mobileColorMap['fruits-vegetables']
    if (/cookie|namkeen/i.test(combined)) return mobileColorMap['cookies-namkeen']
    if (/package|instant|noodle|pasta/i.test(combined)) return mobileColorMap['packaged-items']
    if (/dry.?fruit|nuts/i.test(combined)) return mobileColorMap['dry-fruits-super-foods']
    if (/cake|choco|sweet/i.test(combined)) return mobileColorMap['cakes-chocolates']
    if (/house|clean|home/i.test(combined)) return mobileColorMap['household-essentials']
    if (/kitchen|ration|atta|rice|dal/i.test(combined)) return mobileColorMap['kitchen-ration']
    if (/drink|beverage/i.test(combined)) return mobileColorMap['beverages']
    if (/personal|hygiene|care/i.test(combined)) return mobileColorMap['personal-care']
    if (/ice.?cream/i.test(combined)) return mobileColorMap['ice-cream']
    return {
      bg: 'bg-rose-500/10 dark:bg-rose-950/20 hover:border-rose-500/30',
      text: 'text-rose-500 dark:text-rose-450',
      label: cat.name || slug,
      emoji: (cat as any).emoji || '📦'
    }
  }

  const scrollContainerRef = useRef<HTMLDivElement>(null)

  const handleScroll = (direction: 'left' | 'right') => {
    if (scrollContainerRef.current) {
      const scrollOffset = direction === 'left' ? -240 : 240
      scrollContainerRef.current.scrollBy({ left: scrollOffset, behavior: 'smooth' })
    }
  }

  // Build unified Blinkit-style Bento matching Flutter HomeTopCategoriesGrid:
  // 2 Wide High-Demand Hero Anchors (Fruits & Veg + Dairy) + Symmetric 3-col or 4-col Compact Grid (zero orphans!)
  const { heroCategories, compactCategories, compactColsClass } = useMemo(() => {
    const groceryOnly = allDisplayCategories.filter((cat: any) => {
      const slug = (cat.slug || '').toLowerCase()
      const name = (cat.name || '').toLowerCase()
      return (
        !slug.includes('restaurant') &&
        !slug.includes('fastfood') &&
        slug !== 'cafe' &&
        slug !== 'fast-food-kitchen' &&
        !name.includes('restaurant') &&
        !name.includes('cafe')
      )
    })
    const source = groceryOnly.length >= 2 ? groceryOnly : allDisplayCategories

    const usedIds = new Set<string>()
    const heroes: any[] = []

    // Priority Heroes: CAT-101 (Fruits & Veg) & CAT-116 (Dairy) or slug match
    for (const cat of source) {
      const slug = (cat.slug || '').toLowerCase()
      if (
        cat.id === 'CAT-101' ||
        cat.id === 'CAT-116' ||
        slug === 'fruits-vegetables' ||
        slug === 'dairy-products' ||
        slug === 'dairy-breakfast'
      ) {
        if (!usedIds.has(cat.id) && heroes.length < 2) {
          usedIds.add(cat.id)
          heroes.push(cat)
        }
      }
    }
    if (heroes.length < 2) {
      for (const cat of source) {
        if (!usedIds.has(cat.id)) {
          usedIds.add(cat.id)
          heroes.push(cat)
          if (heroes.length === 2) break
        }
      }
    }

    const compacts = source.filter((cat) => !usedIds.has(cat.id))
    // Exact Flutter rule: 3 columns when divisible by 3 (e.g. 9 items -> 3x3), else 4 columns
    const compactColsClass = compacts.length > 0 && compacts.length % 3 === 0 ? 'grid-cols-3' : 'grid-cols-4'

    return {
      heroCategories: heroes,
      compactCategories: compacts,
      compactColsClass,
    }
  }, [allDisplayCategories])

  const formatCategoryLabel = (category: any, fallbackLabel?: string) => {
    const rawLabel = (fallbackLabel || category.name || '').replace(/^(FastKirana|FastMinute)\s+/i, '').trim()
    if (category.slug === 'household' || category.slug?.includes('household') || category.name?.toLowerCase().includes('household')) {
      return 'Home Care'
    }
    if (category.slug === 'restaurant' || category.slug?.includes('restaurant') || category.name?.toLowerCase().includes('restaurant')) {
      return 'Restaurant'
    }
    if (category.slug === 'cafe' || category.slug?.includes('cafe') || category.name?.toLowerCase().includes('cafe')) {
      return 'Cafe'
    }
    return rawLabel
  }

  const getCategoryHref = (category: any) =>
    category.slug === 'cafe' || category.isCafeSection
      ? '/food/as-cafe'
      : category.slug === 'restaurant'
      ? '/food'
      : `/category/${category.slug}`

  return (
    <section className="py-1 md:py-2.5">
      {/* Unified Section Header (Matches Flutter HomeTopCategoriesGrid) */}
      <div className="flex items-center justify-between mb-2.5 md:mb-3.5 px-0.5">
        <h2 className="text-[16.5px] md:text-[21px] font-black text-[#0F172A] dark:text-white tracking-[-0.025em]">
          Explore by Category
        </h2>
        <Link
          href="/category"
          prefetch={false}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[18px] bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-[0_1px_4px_rgba(15,23,42,0.04)] text-[10.5px] md:text-[11.5px] font-extrabold text-[#E20A22] dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 active:scale-95 transition-all whitespace-nowrap"
        >
          <span>See All</span>
          <ChevronRight className="w-3 h-3 stroke-[2.8]" />
        </Link>
      </div>

      {/* MOBILE: Blinkit Bento — 2 Wide Hero Cards + 4-Column Symmetric Compact Grid */}
      <div className="flex flex-col gap-2.5 md:hidden">
        {/* Top Hero Row (2 Wide 50/50 Luxury Squircle Cards) */}
        {heroCategories.length > 0 && (
          <div className="grid grid-cols-2 gap-2.5">
            {heroCategories.map((category: any) => {
              const config = getCategoryMobileConfig(category)
              const photoSrc = getCategoryPhoto(category)
              const label = formatCategoryLabel(category, config.label)

              return (
                <motion.div key={category.id} whileTap={{ scale: 0.96 }}>
                  <Link
                    href={getCategoryHref(category)}
                    prefetch={false}
                    className="group flex flex-col items-center text-center"
                  >
                    <div
                      className={cn(
                        "w-full h-[100px] rounded-[15px] relative overflow-hidden border border-slate-200/80 dark:border-zinc-800 shadow-[0_4px_10px_rgba(15,23,42,0.05)] flex items-center justify-center p-1.5",
                        config.bg
                      )}
                    >
                      {/* Subtle Ambient Corner Glow Pod */}
                      <div className="absolute -top-3 -right-3 w-12 h-12 rounded-full bg-white/40 dark:bg-white/5 pointer-events-none" />
                      <span className="text-3xl select-none">
                        {category.imageUrl && category.imageUrl.length < 5 ? category.imageUrl : config.emoji}
                      </span>
                      {photoSrc && (
                        <Image
                          src={photoSrc}
                          alt={label}
                          fill
                          sizes="(max-width: 768px) 48vw, 240px"
                          className="object-contain p-1.5 scale-110 transition-transform duration-300 group-hover:scale-115 drop-shadow-[0_3px_6px_rgba(0,0,0,0.08)]"
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none'
                          }}
                        />
                      )}
                    </div>
                    <span className="mt-1.5 text-[11.5px] font-extrabold text-[#0F172A] dark:text-zinc-100 leading-[1.15] tracking-[-0.015em] line-clamp-2 min-h-[26px] flex items-center justify-center px-0.5">
                      {label}
                    </span>
                  </Link>
                </motion.div>
              )
            })}
          </div>
        )}

        {/* Compact Symmetric Grid (3-col for 9 items, 4-col otherwise — matches Flutter) */}
        {compactCategories.length > 0 && (
          <div className={cn("grid gap-x-2 gap-y-2.5", compactColsClass)}>
            {compactCategories.map((category: any) => {
              const config = getCategoryMobileConfig(category)
              const photoSrc = getCategoryPhoto(category)
              const label = formatCategoryLabel(category, config.label)

              return (
                <motion.div key={category.id} whileTap={{ scale: 0.95 }}>
                  <Link
                    href={getCategoryHref(category)}
                    prefetch={false}
                    className="group flex flex-col items-center text-center"
                  >
                    <div
                      className={cn(
                        "w-full h-[74px] rounded-[15px] relative overflow-hidden border border-slate-200/75 dark:border-zinc-800 shadow-[0_3px_8px_rgba(15,23,42,0.04)] flex items-center justify-center p-1",
                        config.bg
                      )}
                    >
                      <div className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-white/40 dark:bg-white/5 pointer-events-none" />
                      <span className="text-2xl select-none">
                        {category.imageUrl && category.imageUrl.length < 5 ? category.imageUrl : config.emoji}
                      </span>
                      {photoSrc && (
                        <Image
                          src={photoSrc}
                          alt={label}
                          fill
                          sizes="84px"
                          className="object-contain p-1 scale-110 transition-transform duration-300 group-hover:scale-115 drop-shadow-[0_2px_4px_rgba(0,0,0,0.06)]"
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none'
                          }}
                        />
                      )}
                    </div>
                    <span className="mt-1.5 text-[10.5px] font-extrabold text-[#0F172A] dark:text-zinc-200 leading-[1.15] tracking-[-0.015em] line-clamp-2 min-h-[26px] flex items-center justify-center px-0.5">
                      {label}
                    </span>
                  </Link>
                </motion.div>
              )
            })}
          </div>
        )}
      </div>

      {/* DESKTOP: 2 Wide Hero Cards + Clean Bento Grid */}
      <div className="hidden md:flex flex-col gap-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {allDisplayCategories.slice(0, 4).map((category: any) => {
            const config = getCategoryMobileConfig(category)
            const photoSrc = getCategoryPhoto(category)
            const label = formatCategoryLabel(category, config.label)
            const itemCount = category._count?.products ?? 0

            return (
              <Link
                key={category.id}
                href={getCategoryHref(category)}
                prefetch={false}
                className={cn(
                  "group relative h-[112px] rounded-[18px] border border-slate-200/80 dark:border-zinc-800 px-4 py-3 flex items-center justify-between overflow-hidden shadow-[0_3px_10px_rgba(15,23,42,0.04)] hover:shadow-[0_10px_24px_rgba(15,23,42,0.08)] hover:-translate-y-0.5 transition-all",
                  config.bg
                )}
              >
                <div className="flex flex-col items-start justify-center z-10 max-w-[58%]">
                  <span className="text-[14px] font-black text-[#0F172A] dark:text-white leading-tight group-hover:text-[#E20A22] transition-colors">
                    {label}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mt-1">
                    {itemCount > 0 ? `${itemCount} items` : 'Explore fresh'}
                  </span>
                </div>
                <div className="relative w-20 h-20 shrink-0">
                  {photoSrc ? (
                    <Image
                      src={photoSrc}
                      alt={label}
                      fill
                      sizes="96px"
                      className="object-contain scale-110 transition-transform duration-300 group-hover:scale-120 drop-shadow-[0_4px_8px_rgba(0,0,0,0.08)]"
                    />
                  ) : (
                    <span className="text-4xl flex items-center justify-center h-full">{config.emoji}</span>
                  )}
                </div>
              </Link>
            )
          })}
        </div>

        {allDisplayCategories.length > 4 && (
          <div className="grid grid-cols-6 lg:grid-cols-8 gap-3">
            {allDisplayCategories.slice(4).map((category: any) => {
              const config = getCategoryMobileConfig(category)
              const photoSrc = getCategoryPhoto(category)
              const label = formatCategoryLabel(category, config.label)
              const IconComponent = iconMap[category.slug] || ShoppingBag

              return (
                <Link
                  key={category.id}
                  href={getCategoryHref(category)}
                  prefetch={false}
                  className="group flex flex-col items-center text-center"
                >
                  <div
                    className={cn(
                      "w-full h-[86px] rounded-[16px] relative overflow-hidden border border-slate-200/75 dark:border-zinc-800 shadow-[0_2px_6px_rgba(15,23,42,0.04)] group-hover:shadow-[0_8px_18px_rgba(15,23,42,0.08)] group-hover:-translate-y-0.5 transition-all flex items-center justify-center p-2",
                      config.bg
                    )}
                  >
                    {photoSrc ? (
                      <Image
                        src={photoSrc}
                        alt={label}
                        fill
                        sizes="110px"
                        className="object-contain p-1.5 scale-105 transition-transform duration-300 group-hover:scale-115 drop-shadow-[0_2px_4px_rgba(0,0,0,0.06)]"
                      />
                    ) : (
                      <IconComponent className="h-7 w-7 text-slate-600 dark:text-zinc-300" />
                    )}
                  </div>
                  <span className="mt-1.5 text-[11.5px] font-bold text-[#0F172A] dark:text-zinc-200 group-hover:text-[#E20A22] transition-colors leading-tight line-clamp-2">
                    {label}
                  </span>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
