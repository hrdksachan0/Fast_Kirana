'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { ProductEditForm } from '@/components/admin/product-edit-modal'
import { PRODUCT_TEMPLATES } from '@/lib/constants'
import { toast } from 'sonner'
import { apiUrl } from '@/lib/api-url'

interface UseAdminProductsProps {
  initialProducts?: any[]
  initialAllProducts?: any[]
  categories: any[]
  selectedHubId: string
  sessionUserId?: string
  sessionUserRole?: string
  sessionUserEmail?: string
  sessionUserPhone?: string
  sessionFastToken?: string
  activeTab?: string
}

export function useAdminProducts({
  initialProducts,
  initialAllProducts,
  categories,
  selectedHubId,
  sessionUserId,
  sessionUserRole,
  sessionUserEmail,
  sessionUserPhone,
  sessionFastToken,
  activeTab,
}: UseAdminProductsProps) {
  const authHeaders = useMemo(() => {
    const fastToken =
      sessionFastToken ||
      (typeof window !== 'undefined'
        ? localStorage.getItem('fastapi_token') || localStorage.getItem('fastkirana_token')
        : null)
    return {
      'Content-Type': 'application/json',
      ...(fastToken ? { 'Authorization': `Bearer ${fastToken}` } : {}),
      ...(sessionUserId ? { 'x-user-id': sessionUserId } : {}),
      ...(sessionUserRole ? { 'x-user-role': sessionUserRole } : { 'x-user-role': 'ADMIN' }),
      ...(sessionUserEmail ? { 'x-user-email': sessionUserEmail } : {}),
      ...(sessionUserPhone ? { 'x-user-phone': sessionUserPhone } : {}),
    }
  }, [sessionUserId, sessionUserRole, sessionUserEmail, sessionUserPhone, sessionFastToken])

  const [products, setProducts] = useState<any[]>(Array.isArray(initialProducts) ? initialProducts : [])
  const [allProducts, setAllProducts] = useState<any[]>(Array.isArray(initialAllProducts) ? initialAllProducts : [])
  const [productPage, setProductPage] = useState(1)
  const [productTotal, setProductTotal] = useState(Array.isArray(initialProducts) ? initialProducts.length : 0)
  const [isLoadingProducts, setIsLoadingProducts] = useState(false)

  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('')
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('all')

  const [editingProduct, setEditingProduct] = useState<any | null>(null)
  const [savingProductId, setSavingProductId] = useState<string | null>(null)

  const [productEditForm, setProductEditForm] = useState<ProductEditForm>({
    name: '',
    description: '',
    imageUrl: '',
    categoryId: '',
    restaurantId: '',
    mrp: '',
    price: '',
    unit: '',
    stock: '',
    isAvailable: true,
    tags: '',
    minStock: '10',
    expiryDate: '',
    costPrice: '0',
    location: '',
    isFlashDeal: false,
    isTopPick: false,
    isBestSeller: false,
    sortOrder: '0',
    barcode: '',
    vendor: '',
    vendorId: '',
  })

  const [showAddProduct, setShowAddProduct] = useState(false)
  const [showSortManager, setShowSortManager] = useState(false)
  const [showCsvImport, setShowCsvImport] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [isCreatingProduct, setIsCreatingProduct] = useState(false)

  const [newProduct, setNewProduct] = useState({
    name: '',
    description: '',
    imageUrl: '',
    categoryId: categories?.find((c: any) => !c.parentId)?.id || categories?.[0]?.id || '',
    restaurantId: '',
    mrp: '',
    price: '',
    unit: '1 pc',
    stock: '10',
    isAvailable: true,
    tags: '',
    minStock: '10',
    expiryDate: '',
    costPrice: '0',
    location: '',
    isFlashDeal: false,
    isTopPick: false,
    isBestSeller: false,
    sortOrder: '0',
    barcode: '',
    vendor: '',
    vendorId: '',
  })

  const [newProductType, setNewProductType] = useState<'grocery' | 'cafe' | 'restaurant'>('grocery')
  const [editProductType, setEditProductType] = useState<'grocery' | 'cafe' | 'restaurant'>('grocery')
  const [newCustomTag, setNewCustomTag] = useState('')
  const [editCustomTag, setEditCustomTag] = useState('')
  const [newProductVariants, setNewProductVariants] = useState<any[]>([])
  const [editProductVariants, setEditProductVariants] = useState<any[]>([])
  const [hasVariantsNew, setHasVariantsNew] = useState(false)
  const [hasVariantsEdit, setHasVariantsEdit] = useState(false)

  // Auto-sync initial categoryId when categories finish loading
  useEffect(() => {
    if (!newProduct.categoryId && Array.isArray(categories) && categories.length > 0) {
      const rootCat = categories.find((c: any) => !c.parentId)?.id || categories[0].id
      setNewProduct((prev) => ({
        ...prev,
        categoryId: prev.categoryId || rootCat,
      }))
    }
  }, [categories, newProduct.categoryId])

  const isNewProductCafe = newProductType === 'cafe'
  const isEditProductCafe = editProductType === 'cafe'
  const isNewProductRestaurant = newProductType === 'restaurant'
  const isEditProductRestaurant = editProductType === 'restaurant'

  const resetNewProductForm = useCallback((preserveContext: boolean = false) => {
    const rootCategory = categories?.find((c: any) => !c.parentId)?.id || categories?.[0]?.id || ''
    setNewProduct((prev) => ({
      name: '',
      description: '',
      imageUrl: '',
      categoryId: preserveContext ? (prev.categoryId || rootCategory) : rootCategory,
      restaurantId: preserveContext ? prev.restaurantId : '',
      mrp: '',
      price: '',
      unit: preserveContext ? (prev.unit || '1 pc') : '1 pc',
      stock: '10',
      isAvailable: true,
      tags: '',
      minStock: '10',
      expiryDate: '',
      costPrice: '0',
      location: preserveContext ? prev.location : '',
      isFlashDeal: false,
      isTopPick: false,
      isBestSeller: false,
      sortOrder: '0',
      barcode: '',
      vendor: preserveContext ? prev.vendor : '',
      vendorId: preserveContext ? prev.vendorId : '',
    }))
    setNewProductVariants([])
    setHasVariantsNew(false)
    setNewCustomTag('')
    if (!preserveContext) {
      setNewProductType('grocery')
    }

    if (typeof document !== 'undefined') {
      const vName = document.getElementById('new-var-name') as HTMLInputElement | null
      if (vName) vName.value = ''
      const vMrp = document.getElementById('new-var-mrp') as HTMLInputElement | null
      if (vMrp) vMrp.value = ''
      const vPrice = document.getElementById('new-var-price') as HTMLInputElement | null
      if (vPrice) vPrice.value = ''
      const vCost = document.getElementById('new-var-cost') as HTMLInputElement | null
      if (vCost) vCost.value = ''
      const vStock = document.getElementById('new-var-stock') as HTMLInputElement | null
      if (vStock) vStock.value = ''
      const fileInput = document.getElementById('new-product-image-file') as HTMLInputElement | null
      if (fileInput) fileInput.value = ''
    }
  }, [categories])

  useEffect(() => {
    setProductPage(1)
  }, [selectedCategoryFilter, searchQuery, selectedTypeFilter, selectedHubId])

  const fetchProducts = useCallback(async () => {
    setIsLoadingProducts(true)
    try {
      const storeQuery =
        selectedHubId && selectedHubId !== 'all'
          ? `&storeId=${encodeURIComponent(selectedHubId)}`
          : ''
      const res = await fetch(
        `${apiUrl()}/api/admin/products?page=${productPage}&limit=10&categoryId=${selectedCategoryFilter}&search=${encodeURIComponent(
          searchQuery
        )}&type=${selectedTypeFilter}${storeQuery}&t=${Date.now()}`,
        { headers: authHeaders }
      )
      if (res.ok) {
        const data = await res.json()
        const fetchedProducts = Array.isArray(data)
          ? data
          : Array.isArray(data?.products)
          ? data.products
          : []
        setProducts(fetchedProducts)
        setProductTotal(typeof data?.total === 'number' ? data.total : fetchedProducts.length)
      }
    } catch (err) {
      console.error('Failed to fetch products:', err)
    } finally {
      setIsLoadingProducts(false)
    }
  }, [productPage, selectedCategoryFilter, searchQuery, selectedTypeFilter, selectedHubId, authHeaders])

  useEffect(() => {
    const catalogTabs = ['products', 'categories', 'alerts', 'inward', 'bulk-update', 'csv-import', 'reports', 'analytics', 'forecast', 'banners', 'restaurant-report']
    if (activeTab && catalogTabs.includes(activeTab)) {
      fetchProducts()
    }
  }, [fetchProducts, activeTab])

  useEffect(() => {
    // Only load 1000 products if user is viewing product/catalog tabs
    const catalogTabs = ['products', 'categories', 'alerts', 'inward', 'bulk-update', 'csv-import', 'reports', 'analytics', 'forecast', 'banners', 'restaurant-report']
    if (!activeTab || !catalogTabs.includes(activeTab) || allProducts.length > 0) {
      return
    }

    let active = true
    const loadAllProducts = async () => {
      try {
        const storeQuery =
          selectedHubId && selectedHubId !== 'all'
            ? `&storeId=${encodeURIComponent(selectedHubId)}`
            : ''
        const res = await fetch(`${apiUrl()}/api/products?limit=1000${storeQuery}&admin=true&includeUnavailable=true&t=${Date.now()}`, { headers: authHeaders })
        if (res.ok && active) {
          const data = await res.json()
          if (Array.isArray(data?.products)) {
            setAllProducts(data.products)
          } else if (Array.isArray(data)) {
            setAllProducts(data)
          }
        }
      } catch (err) {
        console.error('Failed to load full products list:', err)
      }
    }
    loadAllProducts()
    return () => {
      active = false
    }
  }, [selectedHubId, activeTab, allProducts.length, authHeaders])

  const handleNewProductTypeChange = (type: 'grocery' | 'cafe' | 'restaurant') => {
    setNewProductType(type)
    if (type === 'restaurant' || type === 'cafe') {
      setNewProduct((prev) => ({ ...prev, expiryDate: '' }))
    } else {
      const firstCatId = categories[0]?.id || ''
      setNewProduct((prev) => ({ ...prev, categoryId: firstCatId }))
    }
  }

  const handleEditProductTypeChange = (type: 'grocery' | 'cafe' | 'restaurant') => {
    setEditProductType(type)
    if (type === 'restaurant' || type === 'cafe') {
      setProductEditForm((prev) => ({ ...prev, expiryDate: '' }))
    } else {
      const firstCatId = categories[0]?.id || ''
      setProductEditForm((prev) => ({ ...prev, categoryId: firstCatId }))
    }
  }

  const applyProductTemplate = (templateId: string) => {
    const template = PRODUCT_TEMPLATES.find((t) => t.id === templateId)
    if (!template) return

    let categoryId = ''
    if (template.categoryName === 'FastMinute Cafe') {
      const cafeCat = categories.find((c) => c.slug === 'cafe')
      categoryId = cafeCat?.id || ''
      handleNewProductTypeChange('cafe')
    } else {
      const matchedCat = categories.find(
        (c) => (c.name || '').toLowerCase().trim() === (template.categoryName || '').toLowerCase().trim()
      )
      categoryId = matchedCat?.id || categories.find((c) => c.slug !== 'cafe')?.id || ''
      handleNewProductTypeChange('grocery')
    }

    setNewProduct((prev) => ({
      ...prev,
      categoryId,
      unit: template.unit,
      minStock: template.minStock.toString(),
      tags: template.tags,
    }))
    toast.success(`Applied ${template.label} template!`)
  }

  const toggleTag = (form: 'new' | 'edit', tag: string, checked: boolean) => {
    const currentForm = form === 'new' ? newProduct : productEditForm
    const setForm: any = form === 'new' ? setNewProduct : setProductEditForm

    const tagsList = currentForm.tags
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0 && t.toLowerCase() !== tag.toLowerCase())

    if (checked) {
      tagsList.push(tag)
    }

    setForm((prev: any) => ({
      ...prev,
      tags: tagsList.join(', '),
    }))
  }

  const handleCreateCustomTag = (form: 'new' | 'edit', tagText: string) => {
    const cleanTag = tagText.trim().toLowerCase().replace(/\s+/g, '-')
    if (!cleanTag) return

    const currentForm = form === 'new' ? newProduct : productEditForm
    const setForm: any = form === 'new' ? setNewProduct : setProductEditForm

    const tagsList = currentForm.tags
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0)

    if (!tagsList.map((t) => t.toLowerCase()).includes(cleanTag)) {
      tagsList.push(cleanTag)
    }

    setForm((prev: any) => ({
      ...prev,
      tags: tagsList.join(', '),
    }))

    if (form === 'new') {
      setNewCustomTag('')
    } else {
      setEditCustomTag('')
    }
  }

  const handleDuplicateProduct = (p: any) => {
    const isCafe =
      (p.tags || []).map((t: string) => t.trim().toLowerCase()).includes('cafe') ||
      categories.find((c) => c.id === p.categoryId)?.slug === 'cafe'
    setNewProductType(isCafe ? 'cafe' : 'grocery')

    const hasVariants = p.variants && Array.isArray(p.variants) && p.variants.length > 0
    setHasVariantsNew(hasVariants)
    const baseProductCost = p.costPrice != null && Number(p.costPrice) > 0 ? Number(p.costPrice) : 0
    setNewProductVariants(
      hasVariants
        ? (p.variants as any[]).map((v) => {
            const vCost = v.costPrice ?? v.cp ?? v.cost
            const resolvedCost = vCost != null && Number(vCost) > 0 ? Number(vCost) : baseProductCost
            return {
              name: v.name,
              price: String(v.price),
              mrp: String(v.mrp),
              costPrice: String(resolvedCost),
              stock: String(v.stock),
            }
          })
        : []
    )

    setNewProduct({
      name: `${p.name} (Copy)`,
      description: p.description || '',
      imageUrl: p.imageUrl || '',
      categoryId: p.categoryId || '',
      restaurantId: p.restaurantId || '',
      mrp: String(p.mrp || ''),
      price: String(p.price || ''),
      unit: p.unit || '',
      stock: String(p.stock || ''),
      isAvailable: p.isAvailable !== false,
      tags: p.tags ? p.tags.join(', ') : '',
      minStock: String(p.minStock ?? 10),
      expiryDate: p.expiryDate ? String(p.expiryDate) : '',
      costPrice: String(p.costPrice ?? 0),
      location: p.location || '',
      isFlashDeal: p.isFlashDeal || false,
      isTopPick: p.isTopPick || false,
      isBestSeller: p.isBestSeller || false,
      sortOrder: String(p.sortOrder ?? 0),
      barcode: '',
      vendor: p.vendor || '',
      vendorId: (p as any).vendorId || '',
    })

    setShowAddProduct(true)
    setShowCsvImport(false)

    setTimeout(() => {
      const formElement = document.getElementById('add-product-form-container')
      if (formElement) {
        formElement.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }, 50)
  }

  const handleExportCsv = async (type: 'all' | 'grocery' | 'cafe' | 'filtered') => {
    setIsExporting(true)
    try {
      // For full catalog export ('all'), omit storeId so all products across all categories and outlets are exported
      const storeQuery = type !== 'all' && selectedHubId && selectedHubId !== 'all' ? `&storeId=${encodeURIComponent(selectedHubId)}` : ''
      const categoryQuery = type === 'filtered' && selectedCategoryFilter ? `&categoryId=${encodeURIComponent(selectedCategoryFilter)}` : ''
      const typeParam = type !== 'all' && type !== 'filtered' ? `&type=${type}` : ''
      const url = `${apiUrl()}/api/admin/products?limit=10000${typeParam}${categoryQuery}${storeQuery}`
      const res = await fetch(url, { headers: authHeaders })
      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch products for export')
      }

      const exportProducts = data.products || []

      if (exportProducts.length === 0) {
        toast.warning('No products found to export.')
        setIsExporting(false)
        return
      }

      const headers = [
        'Item ID',
        'Name',
        'Type',
        'Status',
        'Category / Section',
        'Outlet / Restaurant',
        'Vendor',
        'Unit',
        'MRP',
        'Price',
        'Discount %',
        'Stock',
        'Tags',
        'Description',
        'Image URL',
        'Cost Price',
        'Min Stock',
        'Location',
        'Barcode',
        'Display Order',
        'Variants',
        'System ID',
      ]

      const csvRows = [headers.join(',')]

      exportProducts.forEach((p: any) => {
        const itemType = p.restaurantId ? 'Restaurant Dish' : 'Grocery'
        const categoryOrSection = p.category?.name || (p.restaurantId ? (p.restaurant?.name ? `${p.restaurant.name} Menu` : 'Restaurant Menu') : '')
        const outletName = p.restaurant?.name || 'FastKirana'

        const row = [
          p.readableId?.toString() || p.id || '',
          p.name || '',
          itemType,
          p.isAvailable !== false ? 'Active' : 'Inactive',
          categoryOrSection,
          outletName,
          p.vendor || '',
          p.unit || '',
          p.mrp?.toString() || '0',
          p.price?.toString() || '0',
          p.discount?.toString() || '0',
          p.stock?.toString() || '0',
          Array.isArray(p.tags) ? p.tags.join(', ') : p.tags || '',
          p.description || '',
          p.imageUrl || '',
          (() => {
            let effectiveCost = Number(p.costPrice) || 0
            if (effectiveCost <= 0 && Array.isArray(p.variants) && p.variants.length > 0) {
              const matchVar = p.variants.find((v: any) => Number(v?.price) === Number(p.price) && (Number(v?.costPrice) > 0 || Number(v?.cp) > 0))
              if (matchVar) {
                effectiveCost = Number(matchVar.costPrice || matchVar.cp) || 0
              } else {
                const firstWithCost = p.variants.find((v: any) => Number(v?.costPrice) > 0 || Number(v?.cp) > 0)
                if (firstWithCost) {
                  effectiveCost = Number(firstWithCost.costPrice || firstWithCost.cp) || 0
                }
              }
            }
            return effectiveCost.toString()
          })(),
          p.minStock?.toString() || '10',
          p.location || '',
          p.barcode || '',
          p.sortOrder?.toString() || '0',
          p.variants
            ? Array.isArray(p.variants)
              ? (p.variants as any[])
                  .map((v) => {
                    const parts = [
                      v.name || '',
                      v.price?.toString() || '0',
                      v.mrp?.toString() || '0',
                      v.stock?.toString() || '0',
                    ]
                    if (v.costPrice !== undefined) {
                      parts.push(v.costPrice.toString())
                    }
                    return parts.join(':')
                  })
                  .join(' | ')
              : typeof p.variants === 'string'
              ? p.variants
              : ''
            : '',
          p.id || '',
        ]

        const escapedRow = row.map((cell) => {
          const cleanCell = cell.replace(/"/g, '""').replace(/\r?\n/g, ' ')
          if (cleanCell.includes(',') || cleanCell.includes('\n') || cleanCell.includes('"')) {
            return `"${cleanCell}"`
          }
          return cleanCell
        })

        csvRows.push(escapedRow.join(','))
      })

      // \uFEFF BOM ensures Microsoft Excel on Windows parses UTF-8 encoding cleanly
      const csvContent = '\uFEFF' + csvRows.join('\n')
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
      const urlBlob = URL.createObjectURL(blob)

      const link = document.createElement('a')
      link.href = urlBlob

      const selectedCatObj = categories?.find((c: any) => c.id === selectedCategoryFilter)
      const exportLabel = type === 'filtered' ? (selectedCatObj?.slug || 'category') : type
      const filename = `fastkirana_products_${exportLabel}_${
        new Date().toISOString().split('T')[0]
      }.csv`
      link.setAttribute('download', filename)
      link.click()
      URL.revokeObjectURL(urlBlob)

      toast.success(`Successfully exported ${exportProducts.length} items to Excel/CSV!`)
      setShowExportModal(false)
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || 'Failed to export products')
    } finally {
      setIsExporting(false)
    }
  }

  const handleReplenishCsv = async () => {
    setIsExporting(true)
    try {
      const url = `${apiUrl()}/api/admin/products?limit=5000`
      const res = await fetch(url, { headers: authHeaders })
      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch products for replenish PO')
      }

      const replenishProducts = (data.products || []).filter(
        (p: any) => p.stock <= (p.minStock ?? 10)
      )

      if (replenishProducts.length === 0) {
        toast.success('Excellent! No products are currently below min stock levels.')
        setIsExporting(false)
        return
      }

      const headers = [
        'Name',
        'Category',
        'Unit',
        'MRP',
        'Price',
        'Stock',
        'Tags',
        'Description',
        'Image URL',
        'Cost Price',
        'Min Stock',
        'Location',
      ]

      const csvRows = [headers.join(',')]

      replenishProducts.forEach((p: any) => {
        const row = [
          p.name || '',
          p.category?.name || '',
          p.unit || '',
          p.mrp?.toString() || '0',
          p.price?.toString() || '0',
          p.stock?.toString() || '0',
          Array.isArray(p.tags) ? p.tags.join(', ') : p.tags || '',
          p.description || '',
          p.imageUrl || '',
          p.costPrice?.toString() || '0',
          p.minStock?.toString() || '10',
          p.location || '',
        ]

        const escapedRow = row.map((cell) => {
          const cleanCell = cell.replace(/"/g, '""')
          if (cleanCell.includes(',') || cleanCell.includes('\n') || cleanCell.includes('"')) {
            return `"${cleanCell}"`
          }
          return cleanCell
        })

        csvRows.push(escapedRow.join(','))
      })

      const csvContent = csvRows.join('\n')
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
      const urlBlob = URL.createObjectURL(blob)

      const link = document.createElement('a')
      link.href = urlBlob

      const filename = `fastkirana_replenish_po_${new Date().toISOString().split('T')[0]}.csv`
      link.setAttribute('download', filename)
      link.click()
      URL.revokeObjectURL(urlBlob)

      toast.success(`Generated replenishment PO with ${replenishProducts.length} items!`)
    } catch (err: any) {
      toast.error(err.message || 'Error generating replenishment PO')
    } finally {
      setIsExporting(false)
    }
  }

  const startEditingProduct = (p: any) => {
    setEditingProduct(p)
    const isCafe =
      (p.tags || []).map((t: string) => t.trim().toLowerCase()).includes('cafe') ||
      categories.find((c) => c.id === p.categoryId)?.slug === 'cafe'
    const isRestaurant =
      (p.tags || []).map((t: string) => t.trim().toLowerCase()).includes('restaurant') ||
      categories.find((c) => c.id === p.categoryId)?.slug === 'restaurant'
    setEditProductType(isRestaurant ? 'restaurant' : isCafe ? 'cafe' : 'grocery')

    const hasVariants = p.variants && Array.isArray(p.variants) && p.variants.length > 0
    setHasVariantsEdit(hasVariants)
    const baseProductCost = p.costPrice != null && Number(p.costPrice) > 0 ? Number(p.costPrice) : 0
    setEditProductVariants(
      hasVariants
        ? (p.variants as any[]).map((v) => {
            const vCost = v.costPrice ?? v.cp ?? v.cost
            const resolvedCost =
              vCost != null && Number(vCost) > 0
                ? Number(vCost)
                : (p.variants.length === 1 ? baseProductCost : 0)
            return {
              name: v.name,
              price: String(v.price),
              mrp: String(v.mrp),
              costPrice: String(resolvedCost),
              stock: String(v.stock),
            }
          })
        : []
    )

    setProductEditForm({
      name: p.name || '',
      description: p.description || '',
      imageUrl: p.imageUrl || '',
      categoryId: p.categoryId || '',
      restaurantId: p.restaurantId || '',
      mrp: String(p.mrp || ''),
      price: String(p.price || ''),
      unit: p.unit || '',
      stock: String(p.stock || ''),
      isAvailable: p.isAvailable !== false,
      tags: p.tags ? p.tags.join(', ') : '',
      minStock: String(p.minStock ?? 10),
      expiryDate: p.expiryDate ? String(p.expiryDate) : '',
      costPrice: String(p.costPrice ?? 0),
      location: p.location || '',
      isFlashDeal: p.isFlashDeal || false,
      isTopPick: p.isTopPick || false,
      isBestSeller: p.isBestSeller || false,
      sortOrder: String(p.sortOrder ?? 0),
      barcode: p.barcode || '',
      vendor: p.vendor || '',
      vendorId: (p as any).vendorId || '',
    })
  }

  const saveProductChanges = async (e: React.FormEvent, customAddons?: any[]) => {
    e.preventDefault()
    const requiresBasePrice = !hasVariantsEdit
    const isRestaurant = isEditProductRestaurant || !!productEditForm.restaurantId
    const isSpecialProduct = isEditProductCafe || isRestaurant
    const hasCategory = productEditForm.categoryId || isSpecialProduct

    if (isRestaurant && !productEditForm.restaurantId) {
      toast.error('Please select a Restaurant Outlet for this dish *')
      return
    }

    if (
      !productEditForm.name ||
      !hasCategory ||
      (requiresBasePrice && (!productEditForm.price || !productEditForm.mrp))
    ) {
      toast.error('Please fill in all required fields')
      return
    }
    if (hasVariantsEdit && editProductVariants.length === 0) {
      toast.error('Please add at least one variant option')
      return
    }

    setSavingProductId(editingProduct.id)
    try {
      const tagsArray = productEditForm.tags
        ? productEditForm.tags
            .split(',')
            .map((t) => t.trim())
            .filter((t) => t.length > 0)
        : []

      let parsedExpiryISO: string | null = null
      if (productEditForm.expiryDate) {
        const d = new Date(productEditForm.expiryDate)
        if (!isNaN(d.getTime())) {
          parsedExpiryISO = d.toISOString()
        }
      }

      const sortedEditVariants =
        hasVariantsEdit && editProductVariants.length > 0
          ? [...editProductVariants].sort(
              (a, b) => (parseFloat(a.price) || 0) - (parseFloat(b.price) || 0)
            )
          : []
      const lowestEditVariant = sortedEditVariants[0]
      const lowestEditPrice = lowestEditVariant
        ? parseFloat(lowestEditVariant.price) || 0
        : parseFloat(productEditForm.price)
      const lowestEditMrp = lowestEditVariant
        ? parseFloat(lowestEditVariant.mrp) || lowestEditPrice
        : parseFloat(productEditForm.mrp)
      const resolvedEditUnit =
        lowestEditVariant &&
        (!productEditForm.unit ||
          productEditForm.unit === '1 pc' ||
          productEditForm.unit === '1 unit')
          ? lowestEditVariant.name
          : (productEditForm.unit?.trim() || editingProduct.unit || (productEditForm.restaurantId ? '1 Serving' : '1 pc'))

      const res = await fetch(`${apiUrl()}/api/products/${editingProduct.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(sessionUserId ? { 'x-user-id': sessionUserId } : {}),
          ...(sessionUserRole ? { 'x-user-role': sessionUserRole } : { 'x-user-role': 'ADMIN' }),
          ...(sessionUserEmail ? { 'x-user-email': sessionUserEmail } : {}),
          ...(sessionUserPhone ? { 'x-user-phone': sessionUserPhone } : {}),
        },
        body: JSON.stringify({
          name: productEditForm.name,
          description: productEditForm.description,
          imageUrl: productEditForm.imageUrl,
          categoryId: productEditForm.restaurantId ? null : productEditForm.categoryId,
          restaurantId: productEditForm.restaurantId || null,
          mrp: lowestEditMrp,
          price: lowestEditPrice,
          unit: resolvedEditUnit,
          stock:
            isEditProductCafe || isEditProductRestaurant || productEditForm.restaurantId
              ? 99999
              : sortedEditVariants.length > 0
              ? sortedEditVariants.reduce((sum, v) => sum + (parseInt(v.stock) || 0), 0)
              : parseInt(productEditForm.stock) || 0,
          minStock:
            isEditProductCafe || isEditProductRestaurant || productEditForm.restaurantId
              ? 0
              : parseInt(productEditForm.minStock) || 10,
          isAvailable: productEditForm.isAvailable,
          tags: tagsArray,
          expiryDate: parsedExpiryISO,
          costPrice: parseFloat(productEditForm.costPrice) || 0,
          location: productEditForm.location || null,
          isFlashDeal: productEditForm.isFlashDeal,
          isTopPick: productEditForm.isTopPick,
          isBestSeller: productEditForm.isBestSeller,
          sortOrder: parseInt(productEditForm.sortOrder) || 0,
          barcode: productEditForm.barcode || null,
          vendor: productEditForm.vendor?.trim() || null,
          vendorId: productEditForm.vendorId || null,
          storeId: selectedHubId && selectedHubId !== 'all' ? selectedHubId : undefined,
          variants:
            sortedEditVariants.length > 0
              ? sortedEditVariants.map((v) => {
                  const vCost = parseFloat(v.costPrice) || 0
                  const parentCost = parseFloat(productEditForm.costPrice) || 0
                  return {
                    name: v.name,
                    price: parseFloat(v.price) || 0,
                    mrp: parseFloat(v.mrp) || 0,
                    costPrice: vCost > 0 ? vCost : (sortedEditVariants.length === 1 && parentCost > 0 ? parentCost : 0),
                    stock: parseInt(v.stock) || 0,
                  }
                })
              : null,
          addons:
            customAddons !== undefined
              ? customAddons
              : (editingProduct.addons || undefined),
        }),
      })

      if (res.ok) {
        const updated = await res.json()
        setProducts(products.map((p) => (p.id === editingProduct.id ? updated : p)))
        setAllProducts(
          allProducts.map((p) => (p.id === editingProduct.id ? { ...p, ...updated } : p))
        )
        toast.success('Product updated successfully!')
        setEditingProduct(null)
      } else {
        const errorData = await res.json().catch(() => ({}))
        toast.error(errorData.error || errorData.detail || 'Failed to update product details')
      }
    } catch (err: any) {
      console.error('Error saving product changes:', err)
      toast.error(err?.message || 'Error saving product changes')
    } finally {
      setSavingProductId(null)
    }
  }

  const handleToggleProductAvailability = async (
    productId: string,
    currentAvailable: boolean
  ) => {
    try {
      const res = await fetch(`${apiUrl()}/api/products/${productId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(sessionUserId ? { 'x-user-id': sessionUserId } : {}),
          ...(sessionUserRole ? { 'x-user-role': sessionUserRole } : { 'x-user-role': 'ADMIN' }),
          ...(sessionUserEmail ? { 'x-user-email': sessionUserEmail } : {}),
          ...(sessionUserPhone ? { 'x-user-phone': sessionUserPhone } : {}),
        },
        body: JSON.stringify({
          isAvailable: !currentAvailable,
        }),
      })

      if (res.ok) {
        const updated = await res.json()
        setProducts(products.map((p) => (p.id === productId ? updated : p)))
        setAllProducts(
          allProducts.map((p) => (p.id === productId ? { ...p, ...updated } : p))
        )
        toast.success(
          `Product "${updated.name}" ${!currentAvailable ? 'enabled' : 'disabled'} successfully!`
        )
      } else {
        const errData = await res.json().catch(() => ({}))
        toast.error(errData.error || errData.detail || 'Failed to update product availability')
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error updating product status')
    }
  }

  const handleCreateProduct = async (e: React.FormEvent, keepOpen = false) => {
    e.preventDefault()
    const requiresBasePrice = !hasVariantsNew
    const isRestaurant = isNewProductRestaurant || !!newProduct.restaurantId
    const isSpecialProduct = isNewProductCafe || isRestaurant

    if (!newProduct.name?.trim()) {
      toast.error('Please enter product name *')
      return
    }

    if (isRestaurant && !newProduct.restaurantId) {
      toast.error('Please select a Restaurant Outlet for this dish *')
      return
    }

    let resolvedCategoryId = newProduct.categoryId
    if (!resolvedCategoryId && !isSpecialProduct && Array.isArray(categories) && categories.length > 0) {
      resolvedCategoryId = categories.find((c: any) => !c.parentId)?.id || categories[0].id
    }

    if (!isSpecialProduct && !resolvedCategoryId) {
      toast.error('Please select a product category *')
      return
    }

    if (requiresBasePrice && (!newProduct.price || !newProduct.mrp)) {
      toast.error('Please enter valid MRP and Selling Price *')
      return
    }

    if (!isSpecialProduct && !hasVariantsNew && (newProduct.stock === '' || newProduct.stock === undefined || newProduct.stock === null)) {
      toast.error('Please enter initial stock quantity (e.g. 10) *')
      return
    }

    if (hasVariantsNew && newProductVariants.length === 0) {
      toast.error('Please add at least one variant option')
      return
    }

    setIsCreatingProduct(true)
    try {
      const tagsArray = newProduct.tags
        ? newProduct.tags
            .split(',')
            .map((t) => t.trim())
            .filter((t) => t.length > 0)
        : []

      if (newProduct.restaurantId) {
        resolvedCategoryId = newProduct.categoryId || categories?.[0]?.id || ''
      }

      const sortedNewVariants =
        hasVariantsNew && newProductVariants.length > 0
          ? [...newProductVariants].sort(
              (a, b) => (parseFloat(a.price) || 0) - (parseFloat(b.price) || 0)
            )
          : []
      const lowestNewVariant = sortedNewVariants[0]
      const lowestNewPrice = lowestNewVariant
        ? parseFloat(lowestNewVariant.price) || 0
        : parseFloat(newProduct.price) || 0
      const lowestNewMrp = lowestNewVariant
        ? parseFloat(lowestNewVariant.mrp) || lowestNewPrice
        : parseFloat(newProduct.mrp) || lowestNewPrice || 0
      const resolvedNewUnit =
        lowestNewVariant &&
        (!newProduct.unit || newProduct.unit === '1 pc' || newProduct.unit === '1 unit')
          ? lowestNewVariant.name
          : (newProduct.unit?.trim() || (newProduct.restaurantId ? '1 Serving' : '1 pc'))

      let parsedExpiryISO: string | null = null
      if (newProduct.expiryDate) {
        const d = new Date(newProduct.expiryDate)
        if (!isNaN(d.getTime())) {
          parsedExpiryISO = d.toISOString()
        }
      }

      // Build clean payload — do NOT spread ...newProduct to prevent stale field leaks
      const createPayload: Record<string, any> = {
        name: newProduct.name.trim(),
        description: newProduct.description || '',
        imageUrl: newProduct.imageUrl || '',
        categoryId: newProduct.restaurantId ? null : (resolvedCategoryId || newProduct.categoryId || null),
        restaurantId: newProduct.restaurantId || null,
        mrp: lowestNewMrp,
        price: lowestNewPrice,
        unit: resolvedNewUnit,
        stock:
          isNewProductCafe || isNewProductRestaurant || newProduct.restaurantId
            ? 99999
            : sortedNewVariants.length > 0
            ? sortedNewVariants.reduce((sum, v) => sum + (parseInt(v.stock) || 0), 0)
            : parseInt(newProduct.stock) || 0,
        isAvailable: newProduct.isAvailable !== false,
        tags: tagsArray,
        minStock:
          isNewProductCafe || isNewProductRestaurant || newProduct.restaurantId
            ? 0
            : parseInt(newProduct.minStock) || 10,
        expiryDate: parsedExpiryISO,
        costPrice: parseFloat(newProduct.costPrice) || 0,
        location: newProduct.location?.trim() || null,
        isFlashDeal: !!newProduct.isFlashDeal,
        isTopPick: !!newProduct.isTopPick,
        isBestSeller: !!newProduct.isBestSeller,
        sortOrder: parseInt(newProduct.sortOrder) || 0,
        barcode: newProduct.barcode?.trim() || null,
        vendor: newProduct.vendor?.trim() || null,
        vendorId: newProduct.vendorId || null,
        variants:
          sortedNewVariants.length > 0
            ? sortedNewVariants.map((v) => {
                const vCost = parseFloat(v.costPrice) || 0
                const parentCost = parseFloat(newProduct.costPrice) || 0
                return {
                  name: v.name,
                  price: parseFloat(v.price) || 0,
                  mrp: parseFloat(v.mrp) || 0,
                  costPrice: vCost > 0 ? vCost : (parentCost > 0 ? parentCost : 0),
                  stock: parseInt(v.stock) || 0,
                }
              })
            : null,
      }

      if (selectedHubId && selectedHubId !== 'all') {
        createPayload.storeId = selectedHubId
      }

      const res = await fetch(`/api/products`, {
        method: 'POST',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify(createPayload),
      })

      if (res.ok) {
        const createdRaw = await res.json()
        const created = createdRaw?.product || createdRaw
        setProducts((prev) => [created, ...prev])
        setAllProducts((prev) => [created, ...prev])
        setProductTotal((prev) => prev + 1)
        toast.dismiss()
        toast.success(`Product "${created.name || 'Item'}" created successfully!`, {
          id: `product-created-${created.id || Date.now()}`,
          duration: 3000,
        })
        resetNewProductForm(keepOpen)
        if (!keepOpen) {
          setShowAddProduct(false)
        } else {
          setTimeout(() => {
            const formElement = document.getElementById('add-product-form-container')
            if (formElement) {
              formElement.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          }, 50)
        }
        setProductPage(1)
        fetchProducts()
      } else {
        const errData = await res.json().catch(() => ({}))
        const errMsg = errData.error || errData.message || 'Failed to create product'
        console.error('[Product Create Error]', errData)
        toast.error(errMsg)
      }
    } catch (err: any) {
      console.error('Error creating product:', err)
      toast.error(err?.message || 'Error creating product')
    } finally {
      setIsCreatingProduct(false)
    }
  }

  const handleDeleteProduct = async (productId: string) => {
    if (
      !confirm(
        '⚠️ Are you sure you want to PERMANENTLY delete this product? This action cannot be undone.'
      )
    ) {
      return
    }

    try {
      const res = await fetch(`${apiUrl()}/api/products/${productId}`, {
        method: 'DELETE',
        headers: {
          ...(sessionUserId ? { 'x-user-id': sessionUserId } : {}),
          ...(sessionUserRole ? { 'x-user-role': sessionUserRole } : { 'x-user-role': 'ADMIN' }),
          ...(sessionUserEmail ? { 'x-user-email': sessionUserEmail } : {}),
          ...(sessionUserPhone ? { 'x-user-phone': sessionUserPhone } : {}),
        },
      })

      if (res.ok) {
        setProducts(products.filter((p) => p.id !== productId))
        setAllProducts(allProducts.filter((p) => p.id !== productId))
        toast.success('Product permanently deleted.')
      } else {
        const data = await res.json()
        toast.error(data.error || 'Failed to delete product')
      }
    } catch (err) {
      toast.error('Error deleting product')
    }
  }

  return {
    products,
    setProducts,
    allProducts,
    setAllProducts,
    productPage,
    setProductPage,
    productTotal,
    isLoadingProducts,
    searchQuery,
    setSearchQuery,
    selectedCategoryFilter,
    setSelectedCategoryFilter,
    selectedTypeFilter,
    setSelectedTypeFilter,
    editingProduct,
    setEditingProduct,
    savingProductId,
    setSavingProductId,
    productEditForm,
    setProductEditForm,
    showAddProduct,
    setShowAddProduct,
    showSortManager,
    setShowSortManager,
    showCsvImport,
    setShowCsvImport,
    showExportModal,
    setShowExportModal,
    isExporting,
    setIsExporting,
    isCreatingProduct,
    newProduct,
    setNewProduct,
    newProductType,
    setNewProductType,
    editProductType,
    setEditProductType,
    newCustomTag,
    setNewCustomTag,
    editCustomTag,
    setEditCustomTag,
    newProductVariants,
    setNewProductVariants,
    editProductVariants,
    setEditProductVariants,
    hasVariantsNew,
    setHasVariantsNew,
    hasVariantsEdit,
    setHasVariantsEdit,
    isNewProductCafe,
    isEditProductCafe,
    isNewProductRestaurant,
    isEditProductRestaurant,
    fetchProducts,
    handleNewProductTypeChange,
    handleEditProductTypeChange,
    applyProductTemplate,
    toggleTag,
    handleCreateCustomTag,
    handleDuplicateProduct,
    handleExportCsv,
    handleReplenishCsv,
    startEditingProduct,
    saveProductChanges,
    handleToggleProductAvailability,
    handleCreateProduct,
    handleDeleteProduct,
    resetNewProductForm,
  }
}
