'use client'

import { useUIStore } from '@/stores/ui-store'
import { useCart } from '@/hooks/use-cart'
import { X, Plus, Minus, Check } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import React, { useMemo, useEffect, useState, Component, ErrorInfo, ReactNode } from 'react'
import { cn, isCafeProduct, getProductLimit, isProductStoreClosed } from '@/lib/utils'
import { ProductImage } from '@/components/product/product-image'
import { useLiveStock } from '@/components/providers/live-stock-provider'
import { Product } from '@/types'
import { toast } from 'sonner'

class DrawerErrorBoundary extends Component<{ onClose: () => void; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('VariantSelectorDrawer Error:', error, errorInfo)
    toast.error('Could not load product options. Please try again.')
    setTimeout(() => {
      this.props.onClose()
      this.setState({ hasError: false })
    }, 50)
  }

  render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}

function isVegProduct(p: any): boolean {
  if (!p) return true
  const rawTags = Array.isArray(p.tags)
    ? p.tags
    : typeof p.tags === 'string'
    ? p.tags.split(',')
    : []
  const tags = rawTags
    .filter((t: any) => typeof t === 'string')
    .map((t: string) => t.trim().toLowerCase())

  if (tags.includes('veg') || tags.includes('pure-veg') || tags.includes('pureveg')) {
    return true
  }

  if (
    tags.some((t: string) =>
      t === 'non-veg' ||
      t === 'nonveg' ||
      t === 'egg' ||
      t === 'chicken' ||
      t === 'mutton' ||
      t === 'fish' ||
      t.includes('non-veg') ||
      t.includes('nonveg')
    )
  ) {
    return false
  }

  const nl = String(p.name || '').toLowerCase()
  const words = nl.split(/[^a-z0-9]+/).filter(Boolean)
  if (
    words.includes('chicken') ||
    words.includes('egg') ||
    words.includes('eggs') ||
    words.includes('mutton') ||
    words.includes('fish') ||
    words.includes('meat')
  ) {
    return false
  }
  return true
}

function VegNonVegBadge({ isVeg, size = 15 }: { isVeg: boolean; size?: number }) {
  const color = isVeg ? '#00875A' : '#DC2626'
  return (
    <div
      className="rounded-[3.5px] border-[1.4px] bg-white flex items-center justify-center shrink-0"
      style={{ width: size, height: size, borderColor: color }}
    >
      {isVeg ? (
        <div
          className="rounded-full"
          style={{ width: size * 0.45, height: size * 0.45, backgroundColor: color }}
        />
      ) : (
        <div
          className="w-0 h-0 border-l-[3.5px] border-l-transparent border-r-[3.5px] border-r-transparent border-b-[6px]"
          style={{ borderBottomColor: color }}
        />
      )}
    </div>
  )
}

interface GroceryVariantCardProps {
  variant: any
  product: Product
  cafeOpen: boolean
  groceryMartOpen: boolean
  restaurantOpen: boolean
}

function GroceryVariantCard({
  variant,
  product,
  cafeOpen,
  groceryMartOpen,
  restaurantOpen,
}: GroceryVariantCardProps) {
  const { getItemQuantity, addItem, updateQuantity } = useCart()
  const resolvedName = String(variant?.name || variant?.title || variant?.unit || 'Option')
  const resolvedId = `${product.id}_${resolvedName}`
  const quantity = getItemQuantity(resolvedId)

  const liveState = useLiveStock(resolvedId)
  const baseStock = variant?.stock !== undefined ? Number(variant.stock) : Number(product.stock ?? 10)
  const basePrice = Number(variant?.price) || Number(product.price) || 0
  const baseMrp = Number(variant?.mrp) || Number(product.mrp) || basePrice

  const resolvedStock = liveState !== null ? Number(liveState.stock) : baseStock
  const resolvedPrice = liveState !== null ? Number(liveState.price) : basePrice
  const resolvedMrp = liveState !== null ? Number(liveState.mrp) : baseMrp
  const resolvedIsAvailable = liveState !== null ? Boolean(liveState.isAvailable) : (product.isAvailable ?? true)

  const discount =
    resolvedMrp > resolvedPrice && resolvedMrp > 0
      ? Math.max(0, Math.round(((resolvedMrp - resolvedPrice) / resolvedMrp) * 100))
      : 0

  const categoryStatus = useUIStore((s) => s.categoryStatus) || {}
  const isStoreClosed = isProductStoreClosed(
    product,
    { groceryMartOpen, cafeOpen, restaurantOpen },
    categoryStatus
  )

  const cartProduct = useMemo(
    () => ({
      id: resolvedId,
      name: `${product.name} (${resolvedName})`,
      slug: product.slug,
      imageUrl: product.imageUrl,
      mrp: resolvedMrp,
      price: resolvedPrice,
      discount: discount,
      unit: resolvedName || product.unit,
      stock: resolvedStock,
      isAvailable: resolvedIsAvailable,
      category: product.category,
      tags: product.tags,
      restaurantId: (product as any).restaurantId || (product as any).restaurant?.id,
      restaurantName: (product as any).restaurantName || (product as any).restaurant?.name,
      restaurant: (product as any).restaurant,
      menuSection: (product as any).menuSection || null,
      selectedVariant: resolvedName || (variant as any)?.name || product.unit || null,
      variant: resolvedName || (variant as any)?.name || product.unit || null,
    }),
    [product, resolvedName, resolvedId, resolvedMrp, resolvedPrice, discount, resolvedStock, resolvedIsAvailable, variant]
  )

  const isVariantSoldOut =
    (typeof resolvedStock === 'number' ? resolvedStock : 0) <= 0 || resolvedIsAvailable === false

  const handleAdd = () => {
    if (isVariantSoldOut) {
      toast.error(`Sorry, ${cartProduct.name} is currently out of stock!`)
      return
    }
    addItem(cartProduct)
  }

  const handleIncrement = () => {
    if (isVariantSoldOut) {
      toast.error(`Sorry, ${cartProduct.name} is currently out of stock!`)
      return
    }
    updateQuantity(resolvedId, cartProduct.name, quantity + 1)
  }

  const handleDecrement = () => {
    updateQuantity(resolvedId, cartProduct.name, quantity - 1)
  }

  const isSelected = quantity > 0

  // Compute Flutter-style per-100g / per-100ml unit rate if pack size is parseable
  const unitRateStr = useMemo(() => {
    const match = String(variant.name || '').toLowerCase().match(/(\d+(?:\.\d+)?)\s*(kg|g|gm|ml|l|ltr)\b/)
    if (!match || !resolvedPrice) return null
    const val = parseFloat(match[1])
    const u = match[2]
    if (!val || val <= 0) return null
    if (u === 'g' || u === 'gm') {
      const per100 = (resolvedPrice / val) * 100
      return `₹${per100 < 10 ? per100.toFixed(1) : Math.round(per100)}/100 g`
    }
    if (u === 'kg') {
      const per100 = (resolvedPrice / (val * 1000)) * 100
      return `₹${per100 < 10 ? per100.toFixed(1) : Math.round(per100)}/100 g`
    }
    if (u === 'ml') {
      const per100 = (resolvedPrice / val) * 100
      return `₹${per100 < 10 ? per100.toFixed(1) : Math.round(per100)}/100 ml`
    }
    if (u === 'l' || u === 'ltr') {
      const per100 = (resolvedPrice / (val * 1000)) * 100
      return `₹${per100 < 10 ? per100.toFixed(1) : Math.round(per100)}/100 ml`
    }
    return null
  }, [variant.name, resolvedPrice])

  const variantImg = (variant as any)?.imageUrl || product.imageUrl

  return (
    <div
      className={cn(
        'flex flex-col p-2.5 rounded-[16px] transition-all duration-200 border',
        isSelected
          ? 'bg-[#F3FAF1] dark:bg-emerald-950/30 border-[#318616] dark:border-emerald-600 shadow-[0_2px_10px_rgba(49,134,22,0.12)]'
          : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-slate-300 shadow-[0_1.5px_4px_rgba(15,23,42,0.04)]'
      )}
    >
      {/* 1. Product Image Box with Floating ADD / Stepper at Bottom-Right (Flutter _buildGroceryPackSizeSheet) */}
      <div className="relative w-full h-[110px] rounded-[12px] bg-[#F8FAFC] dark:bg-zinc-950 overflow-hidden flex items-center justify-center p-2">
        <ProductImage
          src={variantImg}
          alt={`${product.name} ${variant.name}`}
          categorySlug={product.category?.slug}
          className="h-full w-full object-contain scale-105"
        />

        {/* Top-Left Discount Pill */}
        {discount > 0 && (
          <span className="absolute top-1.5 left-1.5 z-10 text-[9.5px] font-black text-white bg-[#0C831F] px-1.5 py-0.5 rounded-[5px] leading-none shadow-xs">
            {discount}% OFF
          </span>
        )}

        {/* Bottom-Right Floating ADD / Stepper */}
        <div className="absolute bottom-1.5 right-1.5 z-20 h-[32px] w-[66px]">
          {isVariantSoldOut ? (
            <div className="w-full h-full bg-slate-100 dark:bg-zinc-800 text-slate-400 text-[10px] font-bold rounded-[8px] border border-slate-200 dark:border-zinc-700 flex items-center justify-center select-none cursor-not-allowed">
              Sold Out
            </div>
          ) : isStoreClosed ? (
            <div className="w-full h-full bg-slate-100 dark:bg-zinc-800 text-slate-400 text-[10px] font-bold rounded-[8px] border border-slate-200 dark:border-zinc-700 flex items-center justify-center select-none cursor-not-allowed">
              Closed
            </div>
          ) : quantity === 0 ? (
            <button
              type="button"
              onClick={handleAdd}
              className="w-full h-full bg-white dark:bg-zinc-900 hover:bg-[#318616] text-[#318616] hover:text-white border-[1.4px] border-[#318616] text-[12px] font-black rounded-[8.5px] transition-all duration-150 flex items-center justify-center cursor-pointer shadow-[0_2px_6px_rgba(0,0,0,0.08)] active:scale-95 tracking-wide"
            >
              ADD
            </button>
          ) : (
            <div className="flex h-full w-full items-center justify-between rounded-[8.5px] bg-[#318616] text-white font-black overflow-hidden shadow-[0_2px_8px_rgba(49,134,22,0.28)]">
              <button
                type="button"
                onClick={handleDecrement}
                className="flex-1 flex h-full items-center justify-center hover:bg-black/15 active:scale-90 transition-all cursor-pointer"
                aria-label="Decrease quantity"
              >
                <Minus className="h-3.5 w-3.5 stroke-[3]" />
              </button>
              <span className="w-4.5 shrink-0 flex items-center justify-center text-[12px] font-black select-none tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                onClick={handleIncrement}
                disabled={resolvedStock > 0 && quantity >= resolvedStock}
                className="flex-1 flex h-full items-center justify-center hover:bg-black/15 active:scale-90 transition-all disabled:opacity-50 cursor-pointer"
                aria-label="Increase quantity"
              >
                <Plus className="h-3.5 w-3.5 stroke-[3]" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. Pack Size, Unit Rate & Price Below Image */}
      <div className="pt-2 px-0.5 text-left space-y-0.5">
        <span className="text-[13.5px] font-black text-[#0F172A] dark:text-white leading-tight block truncate">
          {variant.name}
        </span>
        {unitRateStr && (
          <span className="text-[10px] font-semibold text-slate-400 dark:text-zinc-500 block leading-tight tabular-nums">
            {unitRateStr}
          </span>
        )}
        <div className="flex items-baseline gap-1.5 pt-0.5">
          <span className="text-[14.5px] font-black text-[#0F172A] dark:text-white tabular-nums">
            ₹{resolvedPrice}
          </span>
          {resolvedMrp > resolvedPrice && (
            <span className="text-[11px] text-slate-400 dark:text-zinc-500 line-through font-semibold tabular-nums">
              ₹{resolvedMrp}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export function VariantSelectorDrawer() {
  const activeProduct = useUIStore((s) => s.activeVariantProduct)
  const setActiveProduct = useUIStore((s) => s.setActiveVariantProduct)
  const cafeOpen = useUIStore((s) => s.cafeOpen)
  const groceryMartOpen = useUIStore((s) => s.groceryMartOpen)
  const restaurantOpen = useUIStore((s) => s.restaurantOpen)
  const categoryStatus = useUIStore((s) => s.categoryStatus) || {}

  const { addItem, updateQuantity } = useCart()

  // Restaurant Food customization state
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(0)
  const [foodQuantity, setFoodQuantity] = useState(1)
  const [selectedAddons, setSelectedAddons] = useState<Record<string, string[]>>({})

  const isOpen = activeProduct !== null
  const isFood = activeProduct ? isCafeProduct(activeProduct) : false

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
      setSelectedVariantIndex(0)
      setFoodQuantity(1)
      setSelectedAddons({})
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen])

  const variantsList = useMemo(() => {
    if (!activeProduct || !activeProduct.variants) return []
    let list: any[] = []
    if (Array.isArray(activeProduct.variants)) {
      list = [...activeProduct.variants]
    } else if (typeof activeProduct.variants === 'string') {
      try {
        const parsed = JSON.parse(activeProduct.variants)
        if (Array.isArray(parsed)) list = parsed
      } catch {}
    }
    return list
      .filter((v) => v && typeof v === 'object')
      .map((v, i) => {
        const name = String(v.name || v.title || v.unit || `Option ${i + 1}`)
        const price = Number(v.price) || Number(activeProduct.price) || 0
        const mrp = Number(v.mrp) || Number(v.price) || Number(activeProduct.mrp) || price
        const stock = v.stock !== undefined ? Number(v.stock) : Number(activeProduct.stock ?? 10)
        return { ...v, name, price, mrp, stock }
      })
      .sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0))
  }, [activeProduct])

  const addonGroups: { title: string; required: boolean; maxSelect: number; items: { name: string; price: number }[] }[] = useMemo(() => {
    if (!activeProduct || !(activeProduct as any).addons) return []
    let raw = (activeProduct as any).addons
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw)
      } catch {
        return []
      }
    }
    if (Array.isArray(raw)) {
      return raw.map((g: any) => ({
        title: String(g.title || ''),
        required: g.required === true,
        maxSelect: Number(g.maxSelect) || 5,
        items: Array.isArray(g.items)
          ? g.items.map((i: any) => ({
              name: String(i?.name || ''),
              price: Number(i?.price) || 0,
            }))
          : [],
      }))
    }
    return []
  }, [activeProduct])

  const isStoreClosed = activeProduct
    ? isProductStoreClosed(
        activeProduct,
        { groceryMartOpen, cafeOpen, restaurantOpen },
        categoryStatus
      )
    : false

  // Calculate addon total
  const selectedAddonList = useMemo(() => {
    const list: { name: string; price: number }[] = []
    addonGroups.forEach((g) => {
      const selected = selectedAddons[g.title] || []
      g.items.forEach((item) => {
        if (selected.includes(item.name)) {
          list.push(item)
        }
      })
    })
    return list
  }, [addonGroups, selectedAddons])

  const addonTotalPerUnit = selectedAddonList.reduce((sum, item) => sum + item.price, 0)

  // Handlers for Food customization flow
  const safeVariantIndex = Math.min(selectedVariantIndex, Math.max(0, variantsList.length - 1))
  const currentVariant = variantsList[safeVariantIndex] || variantsList[0] || {}
  const baseVariantPrice = Number(currentVariant.price) || (activeProduct ? Number(activeProduct.price) : 0) || 0
  const baseVariantMrp = Number(currentVariant.mrp) || (activeProduct ? Number(activeProduct.mrp) : baseVariantPrice) || baseVariantPrice
  const currentPrice = (baseVariantPrice + addonTotalPerUnit) * foodQuantity
  const currentMrp = (baseVariantMrp + addonTotalPerUnit) * foodQuantity
  const hasDiscount = currentMrp > currentPrice

  const handleAddFoodItem = () => {
    if (!activeProduct || !currentVariant || isStoreClosed) return

    // Validate required addon groups
    for (const group of addonGroups) {
      if (group.required) {
        const selected = selectedAddons[group.title] || []
        if (selected.length === 0) {
          toast.error(`Please select an option for "${group.title}"`)
          return
        }
      }
    }

    const addonSuffix =
      selectedAddonList.length > 0
        ? ` + ${selectedAddonList.map((a) => a.name).join(', ')}`
        : ''
    const addonIdSuffix =
      selectedAddonList.length > 0
        ? `_addons_${selectedAddonList.map((a) => a.name.replace(/\s+/g, '-')).join('_')}`
        : ''

    const resolvedId = `${activeProduct.id}_${currentVariant.name || 'default'}${addonIdSuffix}`
    const finalUnitPrice = baseVariantPrice + addonTotalPerUnit
    const finalUnitMrp = baseVariantMrp + addonTotalPerUnit
    const discount =
      finalUnitMrp > finalUnitPrice
        ? Math.max(0, Math.round(((finalUnitMrp - finalUnitPrice) / finalUnitMrp) * 100))
        : 0

    const cartProduct = {
      id: resolvedId,
      name: `${activeProduct.name} (${currentVariant.name || 'Regular'})${addonSuffix}`,
      slug: activeProduct.slug,
      imageUrl: activeProduct.imageUrl,
      mrp: finalUnitMrp,
      price: finalUnitPrice,
      discount: discount,
      unit: currentVariant.name || activeProduct.unit,
      stock: currentVariant.stock ?? activeProduct.stock,
      isAvailable: activeProduct.isAvailable ?? true,
      category: activeProduct.category,
      tags: activeProduct.tags,
      selectedVariant: currentVariant.name,
      variant: currentVariant.name,
      menuSection: (activeProduct as any).menuSection || null,
      restaurantId: (activeProduct as any).restaurantId || (activeProduct as any).restaurant?.id,
      restaurantName: (activeProduct as any).restaurantName || (activeProduct as any).restaurant?.name,
      restaurant: (activeProduct as any).restaurant,
      selectedAddons: selectedAddonList,
    }

    addItem(cartProduct)
    if (foodQuantity > 1) {
      updateQuantity(resolvedId, cartProduct.name, foodQuantity)
    }
    setActiveProduct(null)
  }

  const isVeg = activeProduct ? isVegProduct(activeProduct) : true
  const minPrice = variantsList.length > 0 ? variantsList[0].price : (activeProduct?.price ?? 0)

  return (
    <DrawerErrorBoundary onClose={() => setActiveProduct(null)}>
      <AnimatePresence>
        {isOpen && activeProduct && (
          <motion.div
            key="variant-drawer-root"
            className="fixed inset-0 z-[70] flex items-end justify-center select-none"
          >
            {/* Dark Backdrop */}
            <motion.div
              key="variant-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs cursor-pointer"
              onClick={() => setActiveProduct(null)}
            />

            {/* ========================================================================= */}
            {/* 1. RESTAURANT / FOOD CUSTOMIZATION MODAL (Swiggy / Image 1 UI)           */}
            {/* ========================================================================= */}
            {isFood ? (
              <motion.div
                key="variant-food-sheet"
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 26, stiffness: 240 }}
                className="gpu-accelerated relative w-full max-w-md flex flex-col max-h-[85dvh] md:max-h-[85vh] overflow-visible"
              >
              {/* Floating Dark Circular Close Button above sheet (Image 1) */}
              <button
                onClick={() => setActiveProduct(null)}
                className="self-center mb-2.5 w-9 h-9 rounded-full bg-[#2b2f38] hover:bg-[#3b3f48] text-white flex items-center justify-center shadow-lg transition-all cursor-pointer shrink-0 z-10"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Modal Body Card */}
              <div className="w-full bg-[#f8f9fa] border-t border-zinc-200 rounded-t-3xl shadow-2xl flex flex-col flex-1 overflow-hidden">
                {/* Product Info Header */}
                <div className="bg-white p-4 border-b border-zinc-200 flex items-center gap-3 shrink-0">
                  <div className="h-12 w-12 rounded-xl bg-zinc-100 border border-zinc-200 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                    <ProductImage
                      src={activeProduct.imageUrl}
                      alt={activeProduct.name || ''}
                      categorySlug={activeProduct.category?.slug}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="flex-1 min-w-0 text-left">
                    <h3 className="text-base font-extrabold text-zinc-900 leading-tight truncate">
                      {activeProduct.name}
                    </h3>
                  </div>
                </div>

                {/* Scrollable Customization Content */}
                <div className="p-4 flex-1 overflow-y-auto space-y-3">
                  {variantsList.length > 0 && (
                    <>
                      <div className="text-left">
                        <h4 className="text-[15px] font-extrabold text-zinc-900">Choose Option</h4>
                        <p className="text-xs text-zinc-500 font-medium mt-0.5">Select any 1</p>
                      </div>

                      {/* Options Box (White Card with Radio Rows - Image 1) */}
                      <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs divide-y divide-zinc-100 overflow-hidden">
                    {variantsList.map((v, index) => {
                      const isSelected = index === safeVariantIndex
                      return (
                        <div
                          key={v.name || `variant-${index}`}
                          onClick={() => setSelectedVariantIndex(index)}
                          className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-zinc-50/70 cursor-pointer transition-colors"
                        >
                        <div className="flex items-center gap-2.5 min-w-0 pr-2">
                          <VegNonVegBadge isVeg={isVeg} size={15} />
                          <span className="text-sm font-semibold text-zinc-900 truncate">
                            {v.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          {Number(v.price) > 0 && (
                            <span className="text-xs sm:text-sm font-semibold text-zinc-600">
                              ₹{v.price}
                            </span>
                          )}

                          {/* Radio Selector Circle (Image 1) */}
                          <div
                            className={cn(
                              'w-5 h-5 rounded-full border flex items-center justify-center transition-all',
                              isSelected
                                ? 'border-[#00875a] border-2'
                                : 'border-zinc-400 border-[1.5px]'
                            )}
                          >
                            {isSelected && (
                              <div className="w-2.5 h-2.5 rounded-full bg-[#00875a]" />
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
                  </>
                )}

                {/* Add-on / Extras Groups */}
                {addonGroups.map((group) => {
                  const selected = selectedAddons[group.title] || []
                  const isRadio = group.maxSelect === 1

                  return (
                    <div key={group.title} className="space-y-2 pt-1">
                      <div className="text-left">
                        <h4 className="text-[15px] font-extrabold text-zinc-900">
                          {group.title}
                        </h4>
                        <p className="text-xs text-zinc-500 font-medium mt-0.5">
                          {isRadio
                            ? `Select any 1${group.required ? ' (Required)' : ''}`
                            : `Select upto ${group.maxSelect}${group.required ? ' (Required)' : ''}`}
                        </p>
                      </div>

                      <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs divide-y divide-zinc-100 overflow-hidden">
                        {group.items.map((item) => {
                          const isChecked = selected.includes(item.name)

                          const handleToggle = () => {
                            setSelectedAddons((prev) => {
                              const curr = prev[group.title] || []
                              if (isRadio) {
                                if (curr.includes(item.name)) {
                                  return { ...prev, [group.title]: [] }
                                }
                                return { ...prev, [group.title]: [item.name] }
                              } else {
                                if (curr.includes(item.name)) {
                                  return {
                                    ...prev,
                                    [group.title]: curr.filter((name) => name !== item.name),
                                  }
                                }
                                if (curr.length < group.maxSelect) {
                                  return { ...prev, [group.title]: [...curr, item.name] }
                                }
                                return prev
                              }
                            })
                          }

                          return (
                            <div
                              key={item.name}
                              onClick={handleToggle}
                              className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-zinc-50/70 cursor-pointer transition-colors"
                            >
                              <span className="text-sm font-semibold text-zinc-900 truncate">
                                {item.name}
                              </span>

                              <div className="flex items-center gap-3 shrink-0">
                                {item.price > 0 ? (
                                  <span className="text-xs sm:text-sm font-semibold text-zinc-600">
                                    + ₹{item.price}
                                  </span>
                                ) : (
                                  <span className="text-xs font-bold text-emerald-600">
                                    Free
                                  </span>
                                )}

                                {isRadio ? (
                                  <div
                                    className={cn(
                                      'w-5 h-5 rounded-full border flex items-center justify-center transition-all',
                                      isChecked
                                        ? 'border-[#00875a] border-2'
                                        : 'border-zinc-400 border-[1.5px]'
                                    )}
                                  >
                                    {isChecked && (
                                      <div className="w-2.5 h-2.5 rounded-full bg-[#00875a]" />
                                    )}
                                  </div>
                                ) : (
                                  <div
                                    className={cn(
                                      'w-5 h-5 rounded-md border flex items-center justify-center transition-all',
                                      isChecked
                                        ? 'bg-[#00875a] border-[#00875a]'
                                        : 'border-zinc-400 border-[1.5px] bg-white'
                                    )}
                                  >
                                    {isChecked && (
                                      <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Sticky Bottom Bar with Stepper & Add Item Button (Image 1) */}
              <div className="bg-white border-t border-zinc-200 p-4 shrink-0 flex items-center gap-3">
                {/* Stepper [- 1 +] */}
                <div className="h-11 px-1 rounded-xl border border-zinc-300 bg-white flex items-center shrink-0">
                  <button
                    onClick={() => setFoodQuantity(Math.max(1, foodQuantity - 1))}
                    disabled={foodQuantity <= 1}
                    className="w-8 h-full flex items-center justify-center text-[#00875a] disabled:text-zinc-300 hover:bg-zinc-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Minus className="w-4 h-4 stroke-[2.5]" />
                  </button>
                  <span className="w-6 text-center text-sm font-extrabold text-[#00875a]">
                    {foodQuantity}
                  </span>
                  <button
                    onClick={() => setFoodQuantity(foodQuantity + 1)}
                    className="w-8 h-full flex items-center justify-center text-[#00875a] hover:bg-zinc-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </div>

                {/* Add Item Button */}
                <button
                  onClick={handleAddFoodItem}
                  disabled={isStoreClosed}
                  className="flex-1 h-11 rounded-xl bg-[#00875a] hover:bg-[#00704a] text-white font-extrabold text-sm flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                >
                  <span>
                    {isStoreClosed ? 'Store Closed' : `Add Item | ₹${currentPrice}`}
                  </span>
                  {hasDiscount && !isStoreClosed && (
                    <span className="text-xs text-white/70 line-through font-normal">
                      ₹{currentMrp}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        ) : (
          /* ========================================================================= */
          /* 2. GROCERY PACK SIZE DRAWER (Zepto / Blinkit / Image 2 UI)               */
          /* ========================================================================= */
          <motion.div
            key="variant-grocery-sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 220 }}
            className="gpu-accelerated relative w-full max-w-md bg-white border-t border-zinc-200 rounded-t-3xl shadow-2xl flex flex-col max-h-[82dvh] md:max-h-[82vh] overflow-hidden"
          >
            {/* Header Drag Handle (Image 2) */}
            <div className="w-11 h-1.5 bg-zinc-300 rounded-full mx-auto my-2.5 shrink-0" />

            {/* Product Header (Image 2) */}
            <div className="px-4 py-2 flex items-center justify-between gap-3 border-b border-zinc-100 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative h-14 w-14 rounded-xl border border-zinc-200 bg-zinc-50 p-1 flex-shrink-0 flex items-center justify-center overflow-hidden">
                  <ProductImage
                    src={activeProduct.imageUrl}
                    alt={activeProduct.name}
                    categorySlug={activeProduct.category?.slug}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="flex-1 min-w-0 text-left">
                  <h3 className="text-base font-extrabold text-zinc-900 leading-tight truncate">
                    {activeProduct.name}
                  </h3>
                  <span className="text-xs text-zinc-500 font-semibold block mt-0.5">
                    {variantsList.length > 0
                      ? `${variantsList.length} Options (from ₹${minPrice})`
                      : activeProduct.unit || 'Options available'}
                  </span>
                </div>
              </div>

              {/* Close Button 'X' (Image 2) */}
              <button
                onClick={() => setActiveProduct(null)}
                className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Section Header (Image 2: "SELECT OPTION / PACK SIZE") */}
            <div className="px-4 pt-3 pb-1 text-left">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                SELECT OPTION / PACK SIZE
              </span>
            </div>

            {/* Scrollable 2-Column Image-Wise Variant Cards Grid (Matches Flutter _buildGroceryPackSizeSheet) */}
            <div className="px-4 py-2.5 pb-7 flex-1 overflow-y-auto grid grid-cols-2 gap-3">
              {variantsList.map((v, index) => (
                <GroceryVariantCard
                  key={v.name || `variant-${index}`}
                  variant={v}
                  product={activeProduct}
                  cafeOpen={cafeOpen}
                  groceryMartOpen={groceryMartOpen}
                  restaurantOpen={restaurantOpen}
                />
              ))}
            </div>
          </motion.div>
        )}
          </motion.div>
        )}
      </AnimatePresence>
    </DrawerErrorBoundary>
  )
}
