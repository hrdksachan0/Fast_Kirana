'use client'
import { apiUrl } from '@/lib/api-url';

import { useMemo, useState, useEffect } from 'react'
import { toast } from 'sonner'
import {
  Loader2,
  Search,
  PlusCircle,
  X,
  Download,
  AlertCircle,
  Trash,
  FileText,
  SlidersHorizontal,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { PRODUCT_TEMPLATES, DEFAULT_RESTAURANT_MENU_SECTIONS } from '@/lib/constants'
import { AdminCsvImport } from './admin-csv-import'

interface Product {
  id: string
  name: string
  description: string
  imageUrl: string
  categoryId: string
  vendor?: string
  vendorId?: string
  restaurantId?: string
  mrp: number
  price: number
  unit: string
  stock: number
  isAvailable: boolean
  tags: string[]
  minStock: number
  expiryDate?: string
  costPrice: number
  location: string
  isFlashDeal: boolean
  isTopPick: boolean
  isBestSeller: boolean
  sortOrder: number
  barcode?: string
  category?: { name: string; slug: string }
  variants?: any[]
}

interface Category {
  id: string
  name: string
  slug: string
  parentId?: string | null
}

interface Restaurant {
  id: string
  name: string
  city?: string
  slug?: string
  menuSections?: any
}

interface MenuSection {
  tag: string
  title: string
  emoji: string
}

interface ProductsTabProps {
  products: Product[]
  categories: Category[]
  restaurantsList: Restaurant[]
  settingsMap: Record<string, string>
  filteredProducts: Product[]
  searchQuery: string
  selectedTypeFilter: string
  selectedCategoryFilter: string
  showAddProduct: boolean
  showSortManager: boolean
  showCsvImport: boolean
  showExportModal: boolean
  isExporting: boolean
  isCreatingProduct: boolean
  newProduct: any
  newProductType: 'grocery' | 'cafe' | 'restaurant'
  editProductType: 'grocery' | 'cafe' | 'restaurant'
  newProductVariants: any[]
  editProductVariants: any[]
  hasVariantsNew: boolean
  hasVariantsEdit: boolean
  newCustomTag: string
  editCustomTag: string
  isUploading: boolean
  productPage: number
  productTotal: number
  editingProduct: any
  savingProductId: string | null
  allProducts?: Product[]
  selectedHubId?: string
  storesList?: Array<{ id: string; name: string; city?: string }>
  onSelectHub?: (hubId: string) => void
  // Setters
  setShowAddProduct: (v: boolean) => void
  setShowSortManager: (v: boolean) => void
  setShowCsvImport: (v: boolean) => void
  setShowExportModal: (v: boolean) => void
  setNewProduct: (v: any) => void
  setNewProductType: (v: 'grocery' | 'cafe' | 'restaurant') => void
  setEditProductType: (v: 'grocery' | 'cafe' | 'restaurant') => void
  setNewProductVariants: (v: any[]) => void
  setEditProductVariants: (v: any[]) => void
  setHasVariantsNew: (v: boolean) => void
  setHasVariantsEdit: (v: boolean) => void
  setNewCustomTag: (v: string) => void
  setEditingProduct: (v: any) => void
  setProductPage: (v: number) => void
  setMediaTarget: (v: any) => void
  setShowMediaLibrary: (v: boolean) => void
  setProducts: (v: any[]) => void
  setAllProducts: (v: any[]) => void
  setSearchQuery: (v: string) => void
  setSelectedTypeFilter: (v: any) => void
  setSelectedCategoryFilter: (v: string) => void
  // Handlers
  handleNewProductTypeChange: (type: 'grocery' | 'cafe' | 'restaurant') => void
  handleEditProductTypeChange: (type: 'grocery' | 'cafe' | 'restaurant') => void
  applyProductTemplate: (templateId: string) => void
  toggleTag: (form: 'new' | 'edit', tag: string, checked: boolean) => void
  handleCreateCustomTag: (form: 'new' | 'edit', tagText: string) => void
  handleCreateProduct: (e: React.FormEvent, keepOpen?: boolean) => void
  handleToggleProductAvailability: (productId: string, currentAvailable: boolean) => void
  handleDeleteProduct: (productId: string) => void
  startEditingProduct: (p: any) => void
  handleDuplicateProduct: (p: any) => void
  handleCloudinaryUpload: (file: File, onUploadSuccess: (url: string) => void) => void
  handleExportCsv: (type: 'all' | 'grocery' | 'cafe' | 'filtered') => void
  handleReplenishCsv: () => void
  renderPagination: (
    currentPage: number,
    totalItems: number,
    itemsPerPage: number,
    onPageChange: (p: number) => void
  ) => React.ReactNode
  resetNewProductForm?: () => void
}

export function ProductsTab({
  products,
  categories,
  restaurantsList,
  settingsMap,
  filteredProducts,
  searchQuery,
  selectedTypeFilter,
  selectedCategoryFilter,
  showAddProduct,
  showSortManager,
  showCsvImport,
  showExportModal,
  isExporting,
  isCreatingProduct,
  newProduct,
  newProductType,
  editProductType,
  newProductVariants,
  editProductVariants,
  hasVariantsNew,
  hasVariantsEdit,
  newCustomTag,
  editCustomTag,
  isUploading,
  productPage,
  productTotal,
  editingProduct,
  savingProductId,
  setShowAddProduct,
  setShowSortManager,
  setShowCsvImport,
  setShowExportModal,
  setNewProduct,
  setNewProductType,
  setEditProductType,
  setNewProductVariants,
  setEditProductVariants,
  setHasVariantsNew,
  setHasVariantsEdit,
  setNewCustomTag,
  setEditingProduct,
  setProductPage,
  setMediaTarget,
  setShowMediaLibrary,
  setProducts,
  setAllProducts,
  allProducts = [],
  setSearchQuery,
  setSelectedTypeFilter,
  setSelectedCategoryFilter,
  handleNewProductTypeChange,
  handleEditProductTypeChange,
  applyProductTemplate,
  toggleTag,
  handleCreateCustomTag,
  handleCreateProduct,
  handleToggleProductAvailability,
  handleDeleteProduct,
  startEditingProduct,
  handleDuplicateProduct,
  handleCloudinaryUpload,
  handleExportCsv,
  handleReplenishCsv,
  renderPagination,
  resetNewProductForm,
  selectedHubId,
  storesList,
  onSelectHub,
}: ProductsTabProps) {
  const activeHubObj = storesList?.find((s) => s.id === selectedHubId)
  const currentHubName = selectedHubId === 'all' || !selectedHubId
    ? 'All Stores (Global Master)'
    : (activeHubObj?.name || selectedHubId)
  // Resolve dynamic menu sections for new product strictly based on selected restaurant
  const resolvedNewMenuSections = useMemo(() => {
    if (!newProduct.restaurantId) return []
    const restaurant = restaurantsList.find((r: any) => r.id === newProduct.restaurantId) as any
    if (restaurant?.menuSections) {
      try {
        const raw = typeof restaurant.menuSections === 'string'
          ? JSON.parse(restaurant.menuSections)
          : restaurant.menuSections
        if (Array.isArray(raw) && raw.length > 0) {
          return raw.filter((s: any) => !s.disabled)
        }
      } catch (e) {
        console.error('Error parsing restaurant menuSections for new product:', e)
      }
    }
    return []
  }, [newProduct.restaurantId, restaurantsList])

  const isNewRestaurantMode = !!newProduct.restaurantId
  const selectedNewRestaurant = useMemo(() => {
    return restaurantsList.find((r: any) => r.id === newProduct.restaurantId)
  }, [newProduct.restaurantId, restaurantsList])

  const isNewVegDish = useMemo(() => {
    const tagsLower = (newProduct.tags || '').toLowerCase()
    return tagsLower.includes('veg') && !tagsLower.includes('nonveg') && !tagsLower.includes('non-veg')
  }, [newProduct.tags])

  const handleToggleNewVeg = (veg: boolean) => {
    let cleanTags = (newProduct.tags || '')
      .split(',')
      .map((t: string) => t.trim())
      .filter((t: string) => t.toLowerCase() !== 'veg' && t.toLowerCase() !== 'nonveg' && t.toLowerCase() !== 'non-veg')
    cleanTags.push(veg ? 'veg' : 'nonveg')
    setNewProduct({ ...newProduct, tags: cleanTags.filter(Boolean).join(', ') })
  }

  const newMarginPercent = useMemo(() => {
    const p = parseFloat(newProduct.price) || 0
    const c = parseFloat(newProduct.costPrice) || 0
    if (p > 0 && c > 0 && p >= c) {
      return (((p - c) / p) * 100).toFixed(1)
    }
    return null
  }, [newProduct.price, newProduct.costPrice])

  const [vendorsList, setVendorsList] = useState<{ id: string; name: string; code?: string; companyName?: string }[]>([])
  const [isCustomNewVendor, setIsCustomNewVendor] = useState(false)

  useEffect(() => {
    fetch(`${apiUrl()}/api/admin/vendors`, { credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.vendors)) {
          setVendorsList(
            data.vendors.map((v: any) =>
              typeof v === 'string'
                ? { id: '', name: v, code: '' }
                : { id: v.id, name: v.name, code: v.vendorCode || '', companyName: v.companyName || '' }
            )
          )
        } else if (Array.isArray(data.vendorNames)) {
          setVendorsList(data.vendorNames.map((n: string) => ({ id: '', name: n, code: '' })))
        }
      })
      .catch(() => {})
  }, [])

  const matchedNewVendor = useMemo(() => {
    return vendorsList.find(
      (v) =>
        (newProduct.vendorId && v.id === newProduct.vendorId) ||
        (newProduct.vendor && v.name.toLowerCase() === newProduct.vendor.toLowerCase())
    )
  }, [vendorsList, newProduct.vendorId, newProduct.vendor])

  return (
    <div className="space-y-4 animate-fade-in">

      {/* Unified Products Command Bar (Search + Filters + Primary CTA + Clean Tools Strip) */}
      <div className="bg-card p-3 sm:p-4 rounded-2xl border border-border/80 shadow-2xs space-y-3">
        {/* Row 1: Search + Primary Add Product CTA */}
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
            <input
              type="text"
              placeholder="Search products by name, ID, or barcode..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8.5 pr-8 h-9 w-full text-xs rounded-xl border border-border/80 bg-muted/30 focus:bg-card focus:outline-none focus:border-[#E20A22] font-semibold"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedTypeFilter}
              onChange={(e) => setSelectedTypeFilter(e.target.value)}
              className="flex-1 sm:flex-none h-9 px-2.5 text-xs rounded-xl border border-border/80 bg-card font-bold text-text-secondary focus:outline-none cursor-pointer"
            >
              <option value="all">All Catalog</option>
              <option value="grocery">Grocery Only</option>
              <option value="restaurant">All Restaurants</option>
              {restaurantsList.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>

            {(() => {
              const storeCatIds = new Set(allProducts?.map((p: any) => p.categoryId).filter(Boolean) || [])
              const availableCategories = (allProducts && allProducts.length > 0)
                ? categories.filter(c => storeCatIds.has(c.id))
                : []

              return (
                <select
                  value={selectedCategoryFilter}
                  onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                  className="flex-1 sm:flex-none h-9 px-2.5 text-xs rounded-xl border border-border/80 bg-card font-bold text-text-secondary focus:outline-none cursor-pointer max-w-[175px]"
                >
                  <option value="">
                    {productTotal === 0 ? 'No Categories' : `All Categories (${availableCategories.length})`}
                  </option>
                  {availableCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )
            })()}

            <button
              type="button"
              onClick={() => {
                if (showAddProduct) {
                  if (resetNewProductForm) resetNewProductForm()
                  const formEl = document.getElementById('add-product-form-container')
                  if (formEl) formEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
                } else {
                  if (resetNewProductForm) resetNewProductForm()
                  setShowAddProduct(true)
                }
              }}
              className="h-9 px-3.5 bg-[#0C831F] hover:bg-[#0A6E1A] text-white text-xs font-black rounded-xl transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 shadow-xs shrink-0 whitespace-nowrap"
            >
              <PlusCircle className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>Add Product</span>
            </button>
          </div>
        </div>

        {/* Row 2: Compact Secondary Tools Strip (No Rainbow Clutter) */}
        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-border/50">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            <button
              type="button"
              onClick={() => { setShowSortManager(true) }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-muted/50 hover:bg-muted border border-border/70 text-text-primary text-[11px] font-extrabold rounded-xl transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-text-secondary" />
              <span>Sort Order</span>
            </button>
            <button
              type="button"
              onClick={() => { setShowCsvImport(!showCsvImport); setShowExportModal(false); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 border text-[11px] font-extrabold rounded-xl transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                showCsvImport
                  ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                  : 'bg-muted/50 hover:bg-muted border-border/70 text-text-primary'
              }`}
            >
              <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>Import CSV</span>
            </button>
            <button
              type="button"
              onClick={() => { setShowExportModal(!showExportModal); setShowCsvImport(false); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 border text-[11px] font-extrabold rounded-xl transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                showExportModal
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  : 'bg-muted/50 hover:bg-muted border-border/70 text-text-primary'
              }`}
            >
              <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleReplenishCsv}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-muted/50 hover:bg-muted border border-border/70 text-text-primary text-[11px] font-extrabold rounded-xl transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <AlertCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span>Replenish CSV</span>
            </button>
          </div>

          <span className="hidden lg:inline-flex items-center gap-1.5 text-[10.5px] font-bold text-text-muted shrink-0">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span>{currentHubName}</span>
          </span>
        </div>
      </div>

      {/* CSV Export Options Panel */}
      <AnimatePresence>
        {showExportModal && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="bg-card p-5 border border-border rounded-2xl shadow-sm space-y-4 animate-slide-up"
          >
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <div>
                <h4 className="font-extrabold text-text-primary text-sm">Export Catalog Items</h4>
                <p className="text-[10px] text-text-secondary mt-0.5">Select category type to generate and download product CSV sheet.</p>
              </div>
              <button
                onClick={() => setShowExportModal(false)}
                className="p-1 rounded-lg hover:bg-muted text-text-secondary hover:text-text-primary cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                disabled={isExporting}
                onClick={() => handleExportCsv('all')}
                className="flex-1 flex flex-col items-center justify-center p-3 border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              >
                <span className="text-xs font-black">🌐 Complete Catalog (All Items)</span>
                <span className="text-[10px] opacity-80 mt-0.5">Every product: Grocery + Restaurant dishes</span>
              </button>
              <button
                disabled={isExporting}
                onClick={() => handleExportCsv('grocery')}
                className="flex-1 flex flex-col items-center justify-center p-3 border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              >
                <span className="text-xs font-black">📦 Grocery Mart Items Only</span>
                <span className="text-[10px] opacity-80 mt-0.5">Kirana, staples, snacks & household</span>
              </button>
              <button
                disabled={isExporting}
                onClick={() => handleExportCsv('cafe')}
                className="flex-1 flex flex-col items-center justify-center p-3 border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/15 text-amber-600 dark:text-amber-400 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              >
                <span className="text-xs font-black">🍽️ Restaurant Dishes Only</span>
                <span className="text-[10px] opacity-80 mt-0.5">Kitchen menu, meals & cafe items</span>
              </button>
              {selectedCategoryFilter && (
                <button
                  disabled={isExporting}
                  onClick={() => handleExportCsv('filtered')}
                  className="flex-1 flex flex-col items-center justify-center p-3 border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/15 text-purple-600 dark:text-purple-400 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                >
                  <span className="text-xs font-black">🥬 Selected Category Only</span>
                  <span className="text-[10px] opacity-80 mt-0.5">{categories.find(c => c.id === selectedCategoryFilter)?.name || 'Filtered items'}</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CSV Bulk Import */}
      <AnimatePresence>
        {showCsvImport && (
          <AdminCsvImport
            categories={categories}
            onImportComplete={(imported) => {
              setProducts([...imported, ...products])
              setAllProducts([...imported.map((p: any) => ({ id: p.id, name: p.name, price: p.price, mrp: p.mrp, costPrice: p.costPrice ?? 0, stock: p.stock, minStock: p.minStock, isAvailable: p.isAvailable, tags: p.tags, variants: p.variants, category: { id: p.category?.id, name: p.category?.name, slug: p.category?.slug } })), ...allProducts])
            }}
            onClose={() => setShowCsvImport(false)}
          />
        )}
      </AnimatePresence>

      {/* Add Product Inline Form */}
      {showAddProduct && (
        <form
          id="add-product-form-container"
          onSubmit={handleCreateProduct}
          className="bg-card p-6 border border-border rounded-2xl shadow-xl space-y-5 animate-slide-up"
        >
          {/* Header */}
          <div className="border-b border-border/60 pb-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start justify-between w-full md:w-auto">
              <div>
                <h4 className="font-black text-text-primary text-base">
                  Add New {isNewRestaurantMode ? 'Restaurant Dish' : 'Grocery Product'}
                </h4>
                <p className="text-[11px] text-text-secondary mt-0.5">
                  {isNewRestaurantMode ? `Outlet: ${selectedNewRestaurant?.name || 'Restaurant'}` : 'Define your inventory item specs, MRP and FastMinute pricing.'}
                </p>
              </div>
              <div className="flex md:hidden items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (resetNewProductForm) {
                      resetNewProductForm()
                      toast.info('Form cleared — ready for new product!')
                    }
                  }}
                  className="px-2 py-1 text-[11px] text-text-muted hover:text-text-primary border border-border rounded-lg"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddProduct(false)}
                  className="p-1 text-text-muted hover:text-text-primary rounded-lg"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Store / Outlet Selection */}
              <div className="p-3 rounded-xl border border-primary/20 bg-primary/5 min-w-[280px] space-y-2">
              <div>
                <label className="text-[10px] font-black text-primary uppercase tracking-wider block mb-1">
                  Store / Restaurant Outlet Assignment *
                </label>
                <select
                  value={newProduct.restaurantId}
                  onChange={(e) => {
                    const newRestId = e.target.value
                    setNewProduct({
                      ...newProduct,
                      restaurantId: newRestId,
                      unit: newRestId ? (newProduct.unit || '1 Serving') : (newProduct.unit || '1 kg'),
                    })
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-primary/30 bg-card focus:outline-none focus:border-primary font-bold text-text-primary cursor-pointer shadow-xs"
                >
                  <option value="">🛒 General Kirana / Grocery Store</option>
                  {restaurantsList.map((r) => (
                    <option key={r.id} value={r.id}>
                      🍽️ Restaurant: {r.name} ({r.city || 'Outlet'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Grocery Hub Supplier Toggle / Quick Select */}
              {!newProduct.restaurantId && (
                <div className="pt-2 border-t border-primary/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
                    🏢 Supplier / Vendor:
                  </span>
                  <select
                    value={
                      newProduct.vendorId ||
                      (matchedNewVendor ? matchedNewVendor.id : (newProduct.vendor ? '__custom__' : ''))
                    }
                    onChange={(e) => {
                      const val = e.target.value
                      if (val === '__custom__') {
                        setIsCustomNewVendor(true)
                      } else if (!val) {
                        setIsCustomNewVendor(false)
                        setNewProduct({ ...newProduct, vendor: '', vendorId: undefined })
                      } else {
                        setIsCustomNewVendor(false)
                        const found = vendorsList.find((v) => v.id === val)
                        if (found) {
                          setNewProduct({ ...newProduct, vendor: found.name, vendorId: found.id })
                        }
                      }
                    }}
                    className="px-2.5 py-1.5 text-xs rounded-xl border border-primary/30 bg-card focus:outline-none focus:border-primary font-bold text-text-primary cursor-pointer shadow-2xs"
                  >
                    <option value="">🛒 Direct FastMinute (In-house / No Vendor)</option>
                    {vendorsList.map((v) => (
                      <option key={v.id} value={v.id}>
                        🏢 {v.code ? `[${v.code}] ` : ''}{v.name}
                      </option>
                    ))}
                    <option value="__custom__">✏️ Custom / Unlisted Vendor...</option>
                  </select>
                </div>
              )}
            </div>

            {/* Desktop Clear & Close Actions */}
            <div className="hidden md:flex items-center gap-2 self-center">
              <button
                type="button"
                onClick={() => {
                  if (resetNewProductForm) {
                    resetNewProductForm()
                    toast.info('Form cleared — ready for new product!')
                  }
                }}
                className="px-3 py-2 text-xs text-text-muted hover:text-text-primary border border-border/80 rounded-xl hover:bg-muted/50 font-bold transition-all cursor-pointer shadow-2xs"
                title="Reset all fields to blank"
              >
                Clear Form
              </button>
              <button
                type="button"
                onClick={() => setShowAddProduct(false)}
                className="p-2 text-text-muted hover:text-text-primary rounded-xl hover:bg-muted/50 border border-border/40 transition-all cursor-pointer"
                title="Close Form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

          {/* Preset Product Templates (for Grocery) */}
          {!isNewRestaurantMode && (
            <div className="bg-muted/30 border border-border/40 rounded-xl p-3 space-y-2">
              <span className="text-[10px] font-extrabold text-text-secondary uppercase tracking-wider block">
                ⚡ Frictionless Presets (Pre-fill Form):
              </span>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {PRODUCT_TEMPLATES.map((tmpl) => (
                  <button
                    key={tmpl.id}
                    type="button"
                    onClick={() => applyProductTemplate(tmpl.id)}
                    className="flex flex-col items-start p-2 bg-card hover:bg-muted/60 border border-border/50 rounded-xl text-left cursor-pointer transition-colors"
                  >
                    <span className="text-[11px] font-black text-text-primary">{tmpl.label}</span>
                    <span className="text-[9px] text-text-secondary truncate w-full mt-0.5">{tmpl.description}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Card 1: Core Details (Name, Photo, Description) */}
          <div className="p-4 rounded-xl border border-border bg-card space-y-3.5">
            <h5 className="text-xs font-black text-text-primary uppercase tracking-wider">
              📝 Core Information
            </h5>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="text-[10px] font-bold text-text-secondary block mb-1">
                  {isNewRestaurantMode ? 'Dish Name *' : 'Product Name *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={isNewRestaurantMode ? 'e.g. Paneer Butter Masala' : 'e.g. Fresh Red Apple'}
                  value={newProduct.name}
                  onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-text-secondary block mb-1">
                  {isNewRestaurantMode ? 'Dish Description / Ingredients' : 'Product Description'}
                </label>
                <input
                  type="text"
                  placeholder={isNewRestaurantMode ? 'e.g. Rich cashew gravy with soft paneer cubes.' : 'Product details, origin, health benefits...'}
                  value={newProduct.description}
                  onChange={(e) => setNewProduct({ ...newProduct, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-normal"
                />
              </div>

              {/* Photo Upload & Preview */}
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-text-secondary block mb-1">Photo / Image URL</label>
                <input
                  type="text"
                  placeholder="Paste image absolute URL..."
                  value={newProduct.imageUrl}
                  onChange={(e) => setNewProduct({ ...newProduct, imageUrl: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="new-product-image-file"
                    className="cursor-pointer px-3.5 py-1.5 bg-primary/10 hover:bg-primary/20 text-primary text-xs font-black rounded-xl border border-primary/20 transition-all flex items-center gap-1.5"
                  >
                    {isUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '📤 Upload New Photo'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMediaTarget('newProduct')
                      setShowMediaLibrary(true)
                    }}
                    className="px-3.5 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-400 text-xs font-black rounded-xl border border-amber-500/30 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    🖼️ Choose from Photo Library
                  </button>
                  <input
                    id="new-product-image-file"
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) {
                        handleCloudinaryUpload(file, (url) => {
                          setNewProduct((prev: any) => ({ ...prev, imageUrl: url }))
                        })
                      }
                      e.target.value = ''
                    }}
                    className="sr-only"
                    disabled={isUploading}
                  />
                </div>
                {newProduct.imageUrl && (
                  <div className="h-20 w-20 relative overflow-hidden rounded-xl border border-border bg-white/5 p-1 mt-1">
                    <img src={newProduct.imageUrl} alt="Preview" className="h-full w-full object-contain" />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Card 2A: GROCERY-SPECIFIC CONTROLS */}
          {!isNewRestaurantMode && (
            <div className="p-4 rounded-xl border border-border bg-card space-y-4">
              <h5 className="text-xs font-black text-primary uppercase tracking-wider">
                📦 Grocery Categories, Pricing & Warehouse Inventory
              </h5>

              {/* Main & Sub Categories */}
              {(() => {
                const currentCat = categories.find(c => c.id === newProduct.categoryId)
                const activeParentId = currentCat ? (currentCat.parentId || currentCat.id) : ''
                const activeSubId = currentCat && currentCat.parentId ? currentCat.id : ''
                const parentCategories = categories.filter((c) => !c.parentId).length > 0 ? categories.filter((c) => !c.parentId) : categories
                const availableSubcategories = activeParentId
                  ? categories.filter((c) => c.parentId === activeParentId)
                  : []

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-text-secondary block mb-1">Main Category *</label>
                      <select
                        required
                        value={activeParentId}
                        onChange={(e) => {
                          const newParentId = e.target.value
                          setNewProduct((prev: any) => ({ ...prev, categoryId: newParentId }))
                        }}
                        className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold cursor-pointer"
                      >
                        <option value="">-- Select Parent Category --</option>
                        {parentCategories.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-text-secondary block mb-1">
                        Subcategory {availableSubcategories.length > 0 ? '(Recommended)' : '(Optional)'}
                      </label>
                      <select
                        value={activeSubId}
                        disabled={!activeParentId || availableSubcategories.length === 0}
                        onChange={(e) => {
                          const subId = e.target.value
                          setNewProduct((prev: any) => ({ ...prev, categoryId: subId || activeParentId }))
                        }}
                        className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <option value="">
                          {availableSubcategories.length === 0 ? '(No subcategories)' : '-- All / Main Category --'}
                        </option>
                        {availableSubcategories.map((sub) => (
                          <option key={sub.id} value={sub.id}>└ {sub.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )
              })()}

              {/* Pricing, Cost & Margin */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">MRP Price (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required={!hasVariantsNew}
                    placeholder="e.g. 100"
                    value={newProduct.mrp}
                    onChange={(e) => setNewProduct({ ...newProduct, mrp: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">Selling Price (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required={!hasVariantsNew}
                    placeholder="e.g. 80"
                    value={newProduct.price}
                    onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-bold text-primary"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">
                    Cost Price (₹) {newMarginPercent ? `(Margin: ${newMarginPercent}%)` : ''}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="e.g. 60"
                    value={newProduct.costPrice}
                    onChange={(e) => setNewProduct({ ...newProduct, costPrice: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                  />
                </div>
              </div>

              {/* Vendor / Supplier Assignment (Store Hub Supply & Payout Settlement) */}
              <div className="bg-primary/5 border border-primary/20 p-3.5 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-black uppercase tracking-wider text-primary flex items-center gap-1.5">
                    🏢 Vendor / Supplier Assignment
                  </label>
                  <span className="text-[10px] font-bold text-text-muted">
                    Month-End Excel Payout & Ledger
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[9px] font-bold text-text-secondary block mb-1">
                      Choose Registered Vendor:
                    </label>
                    <select
                      value={
                        newProduct.vendorId ||
                        (matchedNewVendor ? matchedNewVendor.id : (newProduct.vendor ? '__custom__' : ''))
                      }
                      onChange={(e) => {
                        const val = e.target.value
                        if (val === '__custom__') {
                          setIsCustomNewVendor(true)
                        } else if (!val) {
                          setIsCustomNewVendor(false)
                          setNewProduct({ ...newProduct, vendor: '', vendorId: undefined })
                        } else {
                          setIsCustomNewVendor(false)
                          const found = vendorsList.find((v) => v.id === val)
                          if (found) {
                            setNewProduct({ ...newProduct, vendor: found.name, vendorId: found.id })
                          }
                        }
                      }}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-primary/30 bg-card focus:outline-none focus:border-primary font-bold text-text-primary cursor-pointer shadow-xs"
                    >
                      <option value="">🛒 Direct / FastMinute In-House (No Vendor)</option>
                      {vendorsList.map((v) => (
                        <option key={v.id} value={v.id}>
                          🏢 {v.code ? `[${v.code}] ` : ''}{v.name} {v.companyName ? `(${v.companyName})` : ''}
                        </option>
                      ))}
                      <option value="__custom__">✏️ Other / Enter Custom Vendor Name...</option>
                    </select>
                  </div>

                  {(isCustomNewVendor || (newProduct.vendor && !matchedNewVendor)) && (
                    <div>
                      <label className="text-[9px] font-bold text-text-secondary block mb-1">
                        Custom Vendor Name:
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Bansal Foods, Kanpur FMCG"
                        value={newProduct.vendor || ''}
                        onChange={(e) =>
                          setNewProduct({
                            ...newProduct,
                            vendor: e.target.value,
                            vendorId: undefined,
                          })
                        }
                        className="w-full px-3 py-2 text-xs rounded-xl border border-primary/30 bg-background focus:outline-none focus:border-primary font-bold text-text-primary placeholder:text-text-muted/60"
                      />
                    </div>
                  )}
                </div>

                {newProduct.vendor && (
                  <div className="flex items-center gap-1.5 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/20">
                    <span>✅ Linked Vendor:</span>
                    <span className="underline">
                      {matchedNewVendor?.code ? `[${matchedNewVendor.code}] ` : ''}{newProduct.vendor}
                    </span>
                    <span className="text-text-muted font-normal text-[9px]">
                      (Delivered sales auto-link to vendor ledger & WhatsApp PO)
                    </span>
                  </div>
                )}
                <p className="text-[10px] text-text-secondary">
                  Month-end report me is vendor ke bike huye saare items aur total payment (Qty × Cost Price) calculate hoke Excel aur Payout Ledger me aayegi.
                </p>
              </div>

              {/* Inventory, Unit, Stock & Alerts */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">Initial Stock Quantity *</label>
                  <input
                    type="number"
                    required={!hasVariantsNew}
                    placeholder="e.g. 50"
                    value={newProduct.stock}
                    onChange={(e) => setNewProduct({ ...newProduct, stock: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">Min Stock Alert Level</label>
                  <input
                    type="number"
                    placeholder="e.g. 10"
                    value={newProduct.minStock}
                    onChange={(e) => setNewProduct({ ...newProduct, minStock: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">Unit (e.g. 1 kg, 500 gm)</label>
                  <input
                    type="text"
                    placeholder="e.g. 1 kg, 12 pcs"
                    value={newProduct.unit}
                    onChange={(e) => setNewProduct({ ...newProduct, unit: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                  />
                  {/* Quick Unit Pills */}
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {['100 g', '250 g', '500 g', '1 kg', '2 kg', '5 kg', '200 ml', '500 ml', '1 L', '1 pc', '2 pcs', '4 pcs', '6 pcs', '12 pcs', '1 Pack'].map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setNewProduct({ ...newProduct, unit: u })}
                        className={`text-[9px] px-1.5 py-0.5 rounded-md font-bold transition-all cursor-pointer ${
                          newProduct.unit === u
                            ? 'bg-primary text-white shadow-2xs'
                            : 'bg-muted/40 hover:bg-muted text-text-secondary border border-border/60'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Barcode, Aisle & Expiry */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">Barcode (EAN / UPC)</label>
                  <input
                    type="text"
                    placeholder="Scan or enter barcode"
                    value={newProduct.barcode}
                    onChange={(e) => setNewProduct({ ...newProduct, barcode: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">Warehouse / Aisle Location</label>
                  <input
                    type="text"
                    placeholder="e.g. Aisle 2-B"
                    value={newProduct.location}
                    onChange={(e) => setNewProduct({ ...newProduct, location: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={newProduct.expiryDate}
                    onChange={(e) => setNewProduct({ ...newProduct, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                  />
                </div>
              </div>

              {/* Display Priority / Sort Order */}
              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-text-secondary">Display Priority / Sort Order</label>
                <input
                  type="number"
                  placeholder="e.g. 100 for top, -50 for bottom"
                  value={newProduct.sortOrder}
                  onChange={(e) => setNewProduct({ ...newProduct, sortOrder: e.target.value })}
                  className="w-full bg-muted/20 border border-border px-3 py-2 rounded-xl text-xs focus:outline-none focus:border-primary font-bold text-text-primary"
                />
                <p className="text-[9px] text-text-muted">Higher numbers display first/on top. Lower numbers display last. Default is 0.</p>
              </div>

              {/* Badges / Promotion flags */}
              <div className="pt-2 border-t border-border flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-xs font-bold text-text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newProduct.isAvailable}
                    onChange={(e) => setNewProduct({ ...newProduct, isAvailable: e.target.checked })}
                    className="h-4 w-4 text-primary focus:ring-primary border-border rounded cursor-pointer"
                  />
                  <span>🟢 Available for Sale</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newProduct.isBestSeller}
                    onChange={(e) => setNewProduct({ ...newProduct, isBestSeller: e.target.checked })}
                    className="h-4 w-4 text-amber-500 focus:ring-amber-500 border-border rounded cursor-pointer"
                  />
                  <span>🏆 Best Seller</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newProduct.isTopPick}
                    onChange={(e) => setNewProduct({ ...newProduct, isTopPick: e.target.checked })}
                    className="h-4 w-4 text-indigo-500 focus:ring-indigo-500 border-border rounded cursor-pointer"
                  />
                  <span>⭐ Top Pick</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newProduct.isFlashDeal}
                    onChange={(e) => setNewProduct({ ...newProduct, isFlashDeal: e.target.checked })}
                    className="h-4 w-4 text-rose-500 focus:ring-rose-500 border-border rounded cursor-pointer"
                  />
                  <span>⚡ Flash Deal</span>
                </label>
              </div>
            </div>
          )}

          {/* Card 2B: RESTAURANT-SPECIFIC CONTROLS */}
          {isNewRestaurantMode && (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 dark:bg-amber-955/15 space-y-4">
              <h5 className="text-xs font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                🍽️ Restaurant Menu & Kitchen Controls
              </h5>

              {/* Menu Section & Portion Unit */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">
                    Restaurant Menu Section * (Synced with {selectedNewRestaurant?.name || 'Outlet'})
                  </label>
                  <select
                    required
                    value={resolvedNewMenuSections.find((sec: any) => newProduct.tags.split(',').map((t: string) => t.trim().toLowerCase()).includes(sec.tag))?.tag || ''}
                    onChange={(e) => {
                      const val = e.target.value
                      const sectionValues = resolvedNewMenuSections.map((s: any) => s.tag)
                      let cleanTags = newProduct.tags
                        .split(',')
                        .map((t: string) => t.trim())
                        .filter((t: string) => t.length > 0 && !sectionValues.includes(t.toLowerCase()))

                      if (val) cleanTags.push(val)
                      if (!cleanTags.map((t: string) => t.toLowerCase()).includes('restaurant')) cleanTags.push('restaurant')
                      setNewProduct({ ...newProduct, tags: cleanTags.join(', ') })
                    }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-amber-500/40 bg-card focus:outline-none focus:border-amber-500 font-black text-amber-600 dark:text-amber-400 cursor-pointer shadow-xs"
                  >
                    <option value="">
                      {resolvedNewMenuSections.length === 0
                        ? '-- No Sections (Add in Restaurant Menu Manager) --'
                        : '-- Select Menu Section --'}
                    </option>
                    {resolvedNewMenuSections.map((sec: any) => (
                      <option key={sec.tag} value={sec.tag}>
                        {sec.emoji} {sec.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">Serving / Portion Specification</label>
                  <input
                    type="text"
                    placeholder="e.g. 1 Plate, 1 Serving, 2 Pcs, 500 ml"
                    value={newProduct.unit}
                    onChange={(e) => setNewProduct({ ...newProduct, unit: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-amber-500 font-semibold"
                  />
                </div>
              </div>

              {/* Pricing & Cost */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">Menu MRP Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="e.g. 240"
                    value={newProduct.mrp}
                    onChange={(e) => setNewProduct({ ...newProduct, mrp: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-amber-500 font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-text-secondary block mb-1">Restaurant Selling Price (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required={!hasVariantsNew}
                    placeholder="e.g. 220"
                    value={newProduct.price}
                    onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-amber-500 font-black text-amber-600 dark:text-amber-400"
                  />
                </div>
              </div>

              {/* Display Priority / Sort Order */}
              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-text-secondary">Menu Display Order</label>
                <input
                  type="number"
                  placeholder="e.g. 100 for top"
                  value={newProduct.sortOrder}
                  onChange={(e) => setNewProduct({ ...newProduct, sortOrder: e.target.value })}
                  className="w-full bg-card border border-border px-3 py-2 rounded-xl text-xs focus:outline-none focus:border-primary font-bold text-text-primary"
                />
              </div>

              {/* Food Type (Veg / Non-Veg) & Kitchen Flags */}
              <div className="pt-2 border-t border-amber-500/20 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold text-text-secondary">Food Type:</span>
                  <div className="flex rounded-lg p-0.5 bg-muted/40 border border-border">
                    <button
                      type="button"
                      onClick={() => handleToggleNewVeg(true)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-black transition-all cursor-pointer ${
                        isNewVegDish ? 'bg-emerald-500 text-white shadow-xs' : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      🟢 Pure Veg
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleNewVeg(false)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-black transition-all cursor-pointer ${
                        !isNewVegDish ? 'bg-rose-500 text-white shadow-xs' : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      🔴 Non-Veg
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-text-primary cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={parseInt(newProduct.stock) > 0 || (newProduct.stock === '' && newProduct.isAvailable)}
                      onChange={(e) => {
                        const inStock = e.target.checked
                        setNewProduct({
                          ...newProduct,
                          stock: inStock ? '999' : '0'
                        })
                      }}
                      className="h-4 w-4 text-emerald-500 focus:ring-emerald-500 border-border rounded cursor-pointer"
                    />
                    <span>🍲 Kitchen Ready (In Stock)</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-text-primary cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newProduct.isAvailable}
                      onChange={(e) => setNewProduct({ ...newProduct, isAvailable: e.target.checked })}
                      className="h-4 w-4 text-blue-500 focus:ring-blue-500 border-border rounded cursor-pointer"
                    />
                    <span>👁️ Show on Storefront</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-text-primary cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newProduct.isBestSeller}
                      onChange={(e) => setNewProduct({ ...newProduct, isBestSeller: e.target.checked })}
                      className="h-4 w-4 text-amber-500 focus:ring-amber-500 border-border rounded cursor-pointer"
                    />
                    <span>⭐ Chef Special</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Card 3: Multi-Variants (Portions / Pack Sizes) */}
          <div className="p-4 rounded-xl border border-border bg-card space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-text-primary flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasVariantsNew}
                  onChange={(e) => setHasVariantsNew(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary h-4 w-4 cursor-pointer"
                />
                <span>{isNewRestaurantMode ? 'This dish has portion sizes (e.g. Half / Full)' : 'This product has multiple size/weight options (Variants)'}</span>
              </label>
            </div>

            {hasVariantsNew && (
              <div className="space-y-3 pt-2 border-t border-border">
                {/* Quick Presets for Variants */}
                <div className="flex flex-wrap items-center gap-1.5 bg-muted/30 p-2 rounded-xl border border-border/60">
                  <span className="text-[10px] font-extrabold text-text-secondary">⚡ Quick Presets:</span>
                  <button
                    type="button"
                    onClick={() => {
                      const baseP = parseFloat(newProduct.price) || 100
                      const baseMrp = parseFloat(newProduct.mrp) || baseP
                      setNewProductVariants([
                        { name: '250 g', price: String(Math.round(baseP * 0.3)), mrp: String(Math.round(baseMrp * 0.3)), costPrice: '0', stock: '100' },
                        { name: '500 g', price: String(Math.round(baseP * 0.55)), mrp: String(Math.round(baseMrp * 0.55)), costPrice: '0', stock: '100' },
                        { name: '1 kg', price: String(baseP), mrp: String(baseMrp), costPrice: '0', stock: '100' }
                      ])
                    }}
                    className="px-2 py-0.5 bg-background hover:bg-muted border border-border text-[10px] font-bold rounded-md transition-all cursor-pointer"
                  >
                    + Weight (250g / 500g / 1kg)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const baseP = parseFloat(newProduct.price) || 100
                      const baseMrp = parseFloat(newProduct.mrp) || baseP
                      setNewProductVariants([
                        { name: '1 kg', price: String(baseP), mrp: String(baseMrp), costPrice: '0', stock: '100' },
                        { name: '2 kg', price: String(Math.round(baseP * 1.95)), mrp: String(Math.round(baseMrp * 1.95)), costPrice: '0', stock: '100' },
                        { name: '5 kg', price: String(Math.round(baseP * 4.7)), mrp: String(Math.round(baseMrp * 4.7)), costPrice: '0', stock: '100' }
                      ])
                    }}
                    className="px-2 py-0.5 bg-background hover:bg-muted border border-border text-[10px] font-bold rounded-md transition-all cursor-pointer"
                  >
                    + Bulk Weight (1kg / 2kg / 5kg)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const baseP = parseFloat(newProduct.price) || 100
                      const baseMrp = parseFloat(newProduct.mrp) || baseP
                      setNewProductVariants([
                        { name: '1 pc', price: String(baseP), mrp: String(baseMrp), costPrice: '0', stock: '100' },
                        { name: 'Pack of 2', price: String(Math.round(baseP * 1.9)), mrp: String(Math.round(baseMrp * 2)), costPrice: '0', stock: '100' },
                        { name: 'Pack of 4', price: String(Math.round(baseP * 3.7)), mrp: String(Math.round(baseMrp * 4)), costPrice: '0', stock: '100' }
                      ])
                    }}
                    className="px-2 py-0.5 bg-background hover:bg-muted border border-border text-[10px] font-bold rounded-md transition-all cursor-pointer"
                  >
                    + Pieces (1 / 2 / 4 pcs)
                  </button>
                  {isNewRestaurantMode && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const baseP = parseFloat(newProduct.price) || 100
                          const baseMrp = parseFloat(newProduct.mrp) || baseP
                          setNewProductVariants([
                            { name: 'Half', price: String(Math.round(baseP * 0.6)), mrp: String(Math.round(baseMrp * 0.6)), costPrice: '0', stock: '999' },
                            { name: 'Full', price: String(baseP), mrp: String(baseMrp), costPrice: '0', stock: '999' }
                          ])
                        }}
                        className="px-2 py-0.5 bg-background hover:bg-muted border border-border text-[10px] font-bold rounded-md transition-all cursor-pointer text-amber-600"
                      >
                        + Half / Full
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const baseP = parseFloat(newProduct.price) || 100
                          const baseMrp = parseFloat(newProduct.mrp) || baseP
                          setNewProductVariants([
                            { name: 'Regular (7")', price: String(Math.round(baseP * 0.75)), mrp: String(Math.round(baseMrp * 0.75)), costPrice: '0', stock: '999' },
                            { name: 'Medium (9")', price: String(baseP), mrp: String(baseMrp), costPrice: '0', stock: '999' },
                            { name: 'Large (12")', price: String(Math.round(baseP * 1.45)), mrp: String(Math.round(baseMrp * 1.45)), costPrice: '0', stock: '999' }
                          ])
                        }}
                        className="px-2 py-0.5 bg-background hover:bg-muted border border-border text-[10px] font-bold rounded-md transition-all cursor-pointer text-amber-600"
                      >
                        + Pizza Sizes (Reg / Med / Large)
                      </button>
                    </>
                  )}
                </div>
                {newProductVariants.length > 0 && (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {newProductVariants.map((v, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl border border-border/80 bg-muted/15 space-y-1.5 shadow-2xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-black uppercase text-primary tracking-wider">Option #{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() => setNewProductVariants(newProductVariants.filter((_, i) => i !== idx))}
                            className="text-[10px] text-rose-500 hover:text-rose-600 font-extrabold cursor-pointer"
                          >
                            Remove ✕
                          </button>
                        </div>
                        <div className={`grid grid-cols-2 ${!isNewRestaurantMode ? 'sm:grid-cols-5' : 'sm:grid-cols-3'} gap-2 items-center`}>
                          <div>
                            <label className="text-[9px] font-bold text-text-muted block mb-0.5">Name</label>
                            <input
                              type="text"
                              value={v.name}
                              onChange={(e) => {
                                const updated = [...newProductVariants]
                                updated[idx] = { ...updated[idx], name: e.target.value }
                                setNewProductVariants(updated)
                              }}
                              className="w-full px-2 py-1 text-xs font-bold rounded-lg border bg-background focus:outline-none focus:border-primary"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-bold text-text-muted block mb-0.5">MRP (₹)</label>
                            <input
                              type="number"
                              step="0.01"
                              value={v.mrp}
                              onChange={(e) => {
                                const updated = [...newProductVariants]
                                updated[idx] = { ...updated[idx], mrp: e.target.value }
                                setNewProductVariants(updated)
                              }}
                              className="w-full px-2 py-1 text-xs font-semibold rounded-lg border bg-background focus:outline-none focus:border-primary"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-bold text-text-muted block mb-0.5">Selling Price (₹)</label>
                            <input
                              type="number"
                              step="0.01"
                              value={v.price}
                              onChange={(e) => {
                                const updated = [...newProductVariants]
                                updated[idx] = { ...updated[idx], price: e.target.value }
                                setNewProductVariants(updated)
                              }}
                              className="w-full px-2 py-1 text-xs font-extrabold text-accent rounded-lg border bg-background focus:outline-none focus:border-primary"
                            />
                          </div>
                          {!isNewRestaurantMode && (
                            <div>
                              <label className="text-[9px] font-bold text-text-muted block mb-0.5">
                                Cost Price (₹)
                                {parseFloat(v.price) > 0 && parseFloat(v.costPrice) > 0 && (
                                  <span className="text-[8px] text-emerald-600 dark:text-emerald-400 ml-1 font-bold">
                                    ({Math.round(((parseFloat(v.price) - parseFloat(v.costPrice)) / parseFloat(v.price)) * 100)}%)
                                  </span>
                                )}
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                placeholder="Cost"
                                value={v.costPrice || ''}
                                onChange={(e) => {
                                  const updated = [...newProductVariants]
                                  updated[idx] = { ...updated[idx], costPrice: e.target.value }
                                  setNewProductVariants(updated)
                                }}
                                className="w-full px-2 py-1 text-xs font-semibold rounded-lg border bg-background focus:outline-none focus:border-primary"
                              />
                            </div>
                          )}
                          {!isNewRestaurantMode && (
                            <div>
                              <label className="text-[9px] font-bold text-text-muted block mb-0.5">Stock</label>
                              <input
                                type="number"
                                value={v.stock}
                                onChange={(e) => {
                                  const updated = [...newProductVariants]
                                  updated[idx] = { ...updated[idx], stock: e.target.value }
                                  setNewProductVariants(updated)
                                }}
                                className="w-full px-2 py-1 text-xs font-bold rounded-lg border bg-background focus:outline-none focus:border-primary"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className={`grid grid-cols-2 ${!isNewRestaurantMode ? 'sm:grid-cols-6' : 'sm:grid-cols-4'} gap-2 items-end`}>
                  <div>
                    <label className="text-[9px] font-bold text-text-secondary block mb-1">
                      {isNewRestaurantMode ? 'Portion Name (e.g. Half / Full)' : 'Variant Name'}
                    </label>
                    <input
                      type="text"
                      id="new-var-name"
                      placeholder={isNewRestaurantMode ? 'Half Plate' : '500 gm'}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border bg-muted/10 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-bold text-text-secondary block mb-1">MRP Price (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      id="new-var-mrp"
                      placeholder="MRP"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border bg-muted/10 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-bold text-text-secondary block mb-1">Selling Price (₹) *</label>
                    <input
                      type="number"
                      step="0.01"
                      id="new-var-price"
                      placeholder="Price"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border bg-muted/10 focus:outline-none font-bold"
                    />
                  </div>
                  {!isNewRestaurantMode && (
                    <div>
                      <label className="text-[9px] font-bold text-text-secondary block mb-1">Cost Price (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        id="new-var-cost"
                        placeholder="Cost"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border bg-muted/10 focus:outline-none font-semibold"
                      />
                    </div>
                  )}
                  {!isNewRestaurantMode && (
                    <div>
                      <label className="text-[9px] font-bold text-text-secondary block mb-1">Stock (Units)</label>
                      <input
                        type="number"
                        id="new-var-stock"
                        placeholder="100"
                        defaultValue="100"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border bg-muted/10 focus:outline-none font-bold"
                      />
                    </div>
                  )}
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        const nameInput = document.getElementById('new-var-name') as HTMLInputElement
                        const mrpInput = document.getElementById('new-var-mrp') as HTMLInputElement
                        const priceInput = document.getElementById('new-var-price') as HTMLInputElement
                        const costInput = document.getElementById('new-var-cost') as HTMLInputElement | null
                        const stockInput = document.getElementById('new-var-stock') as HTMLInputElement | null

                        const name = nameInput.value.trim()
                        const mrp = mrpInput.value.trim() || priceInput.value.trim()
                        const price = priceInput.value.trim()
                        const costPrice = costInput ? costInput.value.trim() || '0' : '0'
                        const stock = stockInput ? stockInput.value.trim() || '100' : (isNewRestaurantMode ? '9999' : '100')

                        if (!name || !price) {
                          toast.error('Please enter portion name and price')
                          return
                        }

                        const newVars = [...newProductVariants, { name, mrp, price, costPrice, stock }]
                        newVars.sort((a, b) => (parseFloat(a.price) || 0) - (parseFloat(b.price) || 0))
                        setNewProductVariants(newVars)
                        nameInput.value = ''
                        mrpInput.value = ''
                        priceInput.value = ''
                        if (costInput) costInput.value = ''
                        if (stockInput) stockInput.value = '100'
                      }}
                      className="w-full py-2 text-[10px] font-black bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 rounded-lg transition-colors cursor-pointer"
                    >
                      + Add Option
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Card 4: Search Keywords & Custom Tags */}
          <div className="p-4 rounded-xl border border-border bg-card space-y-2.5">
            <h5 className="text-xs font-black text-text-secondary uppercase tracking-wider">
              🏷️ Search Keywords & Tags (Customer Search Indexing)
            </h5>
            <div className="flex gap-2 max-w-md">
              <input
                type="text"
                placeholder="Add keyword (e.g. butter, tandoori, organic)"
                value={newCustomTag}
                onChange={(e) => setNewCustomTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleCreateCustomTag('new', newCustomTag)
                  }
                }}
                className="flex-1 px-3 py-1.5 text-xs rounded-xl border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
              />
              <button
                type="button"
                onClick={() => handleCreateCustomTag('new', newCustomTag)}
                className="px-3 py-1.5 bg-primary/10 hover:bg-primary/20 text-primary text-[10px] font-black rounded-xl border border-primary/20 transition-all cursor-pointer"
              >
                + Add Tag
              </button>
            </div>
            {newProduct.tags.trim() && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {newProduct.tags.split(',').map((t: string) => t.trim()).filter(Boolean).map((tag: string) => (
                  <span key={tag} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-muted text-[11px] font-bold text-text-primary">
                    <span>{tag}</span>
                    <button
                      type="button"
                      onClick={() => toggleTag('new', tag, false)}
                      className="text-text-muted hover:text-rose-500 font-extrabold text-[10px] ml-0.5 cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (resetNewProductForm) resetNewProductForm()
                  setShowAddProduct(false)
                }}
                className="px-4 py-2 border border-border rounded-xl text-xs font-bold hover:bg-muted/50 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (resetNewProductForm) {
                    resetNewProductForm()
                    toast.info('Form cleared — ready for new product!')
                  }
                }}
                className="px-3.5 py-2 border border-border/70 rounded-xl text-xs font-bold text-text-muted hover:text-text-primary hover:bg-muted/50 transition-all cursor-pointer"
                title="Reset all inputs to blank"
              >
                Clear / Blank Form
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isCreatingProduct}
                onClick={(e) => handleCreateProduct(e, true)}
                className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl transition-all shadow-md cursor-pointer disabled:opacity-50"
                title="Save product and keep form open with clean blank fields for next entry"
              >
                {isCreatingProduct ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  '⚡ Save & Add Next'
                )}
              </button>
            <button
              type="submit"
              disabled={isCreatingProduct}
              className="flex items-center gap-1.5 px-6 py-2 bg-primary text-white text-xs font-black rounded-xl hover:bg-primary/90 transition-all shadow-md cursor-pointer disabled:opacity-50"
            >
              {isCreatingProduct ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Creating...</span>
                </>
              ) : (
                'Add & Close'
              )}
            </button>
            </div>
          </div>
        </form>
      )}

      {/* Products Inventory List */}
      <div className="bg-card border border-border rounded-2xl p-6 shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="font-extrabold text-text-primary text-base">Stock Levels & Pricing</h3>
            <p className="text-[11px] text-text-muted">
              Live inventory and availability for <span className="font-bold text-accent">{currentHubName}</span>
            </p>
          </div>
          {selectedHubId && selectedHubId !== 'all' && (
            <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 px-2.5 py-1 rounded-full text-[10px] font-black">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>{activeHubObj?.name || selectedHubId}</span>
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-text-secondary uppercase tracking-wider font-bold">
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 w-[110px]">MRP (₹)</th>
                <th className="py-3 px-4 w-[110px]">Price (₹)</th>
                <th className="py-3 px-4 w-[110px]">
                  <div className="flex flex-col">
                    <span>Stock</span>
                    <span className="text-[9px] font-semibold text-accent normal-case tracking-normal">
                      {selectedHubId && selectedHubId !== 'all' ? (activeHubObj?.name?.split(' ')[0] || 'Hub') : 'Global'}
                    </span>
                  </div>
                </th>
                <th className="py-3 px-4 w-[110px]">Location</th>
                <th className="py-3 px-4 w-[100px] text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>

              </tr>
            </thead>
            <tbody className="divide-y divide-border/40 font-semibold">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-text-secondary">
                    No products found matching your search.
                  </td>
                </tr>

              ) : (
                filteredProducts.map((p) => {
                  const isLowStock = p.stock < 15

                  return (
                    <tr key={p.id} className="hover:bg-muted/30">
                      {/* Item Info */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <span className="text-xl h-9 w-9 bg-muted/60 flex items-center justify-center rounded-lg border">
                            {p.imageUrl && p.imageUrl.length < 5 ? p.imageUrl : '📦'}
                          </span>
                          <div>
                            <div className="font-bold text-text-primary">{p.name}</div>
                            <div className="text-[10px] text-text-muted font-normal flex items-center gap-1.5">
                              <span>{p.unit}</span>
                              {p.barcode && (
                                <span className="text-[9px] bg-blue-500/10 text-blue-600 dark:text-blue-450 px-1 py-0.5 rounded font-mono">
                                  {p.barcode}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Category / Restaurant Outlet */}
                      <td className="py-3 px-4">
                        {(p as any).restaurant || p.restaurantId ? (
                          <span className="inline-flex items-center gap-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25 px-2 py-0.5 text-[10px] rounded font-bold uppercase tracking-wider">
                            <span>🍽️</span>
                            <span>{(p as any).restaurant?.name || 'Restaurant'}</span>
                          </span>
                        ) : (
                          <span className="bg-muted px-2 py-0.5 border border-border/80 text-[10px] text-text-secondary rounded font-bold uppercase tracking-wider">
                            {p.category?.name || 'General'}
                          </span>
                        )}
                      </td>

                      {/* MRP */}
                      <td className="py-3 px-4 text-text-secondary">
                        <span>₹{p.mrp}</span>
                      </td>

                      {/* price */}
                      <td className="py-3 px-4">
                        <span className="text-accent font-extrabold">₹{p.price}</span>
                      </td>

                      {/* Stock */}
                      <td className="py-3 px-4">
                        {p.restaurantId ? (
                          p.stock <= 0 ? (
                            <span className="text-[10px] font-black text-rose-500 bg-rose-500/10 px-2 py-0.5 rounded-full border border-rose-500/20">
                              Sold Out
                            </span>
                          ) : (
                            <span className="text-[10px] font-black text-emerald-600 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                              In Stock
                            </span>
                          )
                        ) : p.stock <= 0 ? (
                          <span className="text-[10px] font-black text-rose-500 bg-rose-500/10 px-2 py-0.5 rounded-full border border-rose-500/20">
                            Out of Stock
                          </span>
                        ) : (
                          <div className="flex items-center gap-1">
                            <span className={`font-bold ${isLowStock ? 'text-discount font-extrabold' : 'text-text-primary'}`}>
                              {p.stock}
                            </span>
                            {isLowStock && (
                              <span title="Low stock warning">
                                <AlertCircle className="h-3.5 w-3.5 text-discount" />
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Location */}
                      <td className="py-3 px-4 text-text-secondary">
                        {p.location ? (
                          <span className="font-mono text-[10px] bg-muted px-2 py-0.5 rounded border border-border/80">
                            {p.location}
                          </span>
                        ) : (
                          <span className="text-text-muted text-[11px]">—</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleProductAvailability(p.id, p.isAvailable)}
                          className={`px-2.5 py-0.5 rounded-full text-[9px] font-black transition-all border cursor-pointer hover:scale-105 active:scale-95 ${
                            p.isAvailable
                              ? 'bg-accent/15 text-accent border-accent/30 hover:bg-accent/25'
                              : 'bg-muted text-text-muted border-border hover:bg-muted/80'
                          }`}
                          title={p.isAvailable ? "Click to Disable Product" : "Click to Enable Product"}
                        >
                          {p.isAvailable ? 'Active ✓' : 'Disabled ✗'}
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleDuplicateProduct(p)}
                            className="px-2.5 py-1 border border-border bg-blue-500/5 hover:bg-blue-500/10 text-[10px] font-bold rounded-lg text-blue-600 dark:text-blue-400 transition-all"
                            title="Duplicate / Copy Product"
                          >
                            Copy
                          </button>
                          <button
                            onClick={() => startEditingProduct(p)}
                            className="px-2.5 py-1 border border-border hover:bg-muted text-[10px] font-bold rounded-lg text-text-secondary transition-all"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(p.id)}
                            className="p-1.5 border border-border text-discount hover:bg-discount/10 hover:border-discount/20 rounded-lg transition-colors"
                          >
                            <Trash className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        {renderPagination(productPage, productTotal, 10, setProductPage)}
      </div>

    </div>
  )
}
