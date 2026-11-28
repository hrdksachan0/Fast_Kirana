'use client';
import { apiUrl } from '@/lib/api-url';

import { useState, useEffect, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { Address } from '@/types'
import { toast } from 'sonner'
import { triggerHaptic } from '@/lib/haptic'
import { getDistanceKm } from '@/lib/distance'
import { getLast10Digits } from '@/lib/phone'
import { DEFAULT_STORE_PINCODE, resolveStorePincode } from '@/lib/checkout'
import { useUIStore } from '@/stores/ui-store'

export interface AddressFormData {
  label: string
  houseNo: string
  street: string
  area: string
  city: string
  pincode: string
  phone: string
  isDefault: boolean
  lat?: number | null
  lng?: number | null
}

interface UseCheckoutAddressProps {
  storeLat: number
  storeLng: number
  deliveryRadius: number
  storeSettingsMap: Record<string, string>
}

export function useCheckoutAddress({
  storeLat,
  storeLng,
  deliveryRadius,
  storeSettingsMap,
}: UseCheckoutAddressProps) {
  const { data: session } = useSession()
  const activeCity = useUIStore((s) => s.activeCity) || 'Ghatampur'
  const activePincode = resolveStorePincode(storeSettingsMap) || DEFAULT_STORE_PINCODE
  const prefilledPhoneRef = useRef(false)
  const activeCheckoutAddressRef = useRef<{ id: string; addresses: Address[] } | null>(null)

  const [addresses, setAddresses] = useState<Address[]>([])
  const [selectedAddressId, setSelectedAddressId] = useState<string>('')
  const [isAddressesLoading, setIsAddressesLoading] = useState(true)

  const [showNewAddressForm, setShowNewAddressForm] = useState(false)
  const [isSavingAddress, setIsSavingAddress] = useState(false)
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null)
  const [isChangingAddress, setIsChangingAddress] = useState(false)
  const [showMapPicker, setShowMapPicker] = useState(false)
  const [isDetectingLocation, setIsDetectingLocation] = useState(false)

  const [addressForm, setAddressForm] = useState<AddressFormData>({
    label: 'Home',
    houseNo: '.',
    street: '',
    area: '.',
    city: activeCity,
    pincode: activePincode,
    phone: '',
    isDefault: false,
    lat: null,
    lng: null,
  })

  // Pre-fill phone number from session if available
  useEffect(() => {
    const sessionPhone = (session?.user as any)?.phone
    if (sessionPhone && !prefilledPhoneRef.current) {
      prefilledPhoneRef.current = true
      let phoneVal = sessionPhone
      if (phoneVal.startsWith('wa-') && phoneVal.includes('@')) {
        phoneVal = phoneVal.split('@')[0].replace('wa-', '')
      }
      const digits = getLast10Digits(phoneVal)
      const cleanPhone = digits.length > 10 && digits.startsWith('91') ? digits.slice(-10) : digits

      setAddressForm((prev) => ({
        ...prev,
        phone: prev.phone || cleanPhone || phoneVal,
      }))
    }
  }, [session])

  // Scroll new address form into view when opened
  useEffect(() => {
    if (showNewAddressForm) {
      setTimeout(() => {
        const el = document.getElementById('new-address-form')
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }, 150)
    }
  }, [showNewAddressForm])

  // Fetch Saved Addresses
  useEffect(() => {
    async function loadAddresses() {
      try {
        setIsAddressesLoading(true)
        const res = await fetch(`${apiUrl()}/api/addresses`)
        if (res.ok) {
          const data = await res.json()
          const deliveryAddrs = Array.isArray(data)
            ? data.filter(
                (a: any) =>
                  a && !['STORE_PICKUP', 'STORE_PICKUP_RESTAURANT', 'STORE_PICKUP_CAFE'].includes(a.label)
              )
            : []
          setAddresses(deliveryAddrs)
          if (deliveryAddrs.length > 0) {
            const def = deliveryAddrs.find((a: any) => a.isDefault)
            setSelectedAddressId(def ? def.id : deliveryAddrs[0].id)
            setShowNewAddressForm(false)
            setIsChangingAddress(false)
          } else {
            setSelectedAddressId('')
            setShowNewAddressForm(true)
          }
        }
      } catch (err) {
        toast.error('Failed to load saved addresses')
      } finally {
        setIsAddressesLoading(false)
      }
    }
    loadAddresses()
  }, [])

  const handleDetectLocationForCheckout = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser')
      return
    }

    setIsDetectingLocation(true)
    const toastId = toast.loading('Detecting your GPS location...')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords

        // Calculate distance from store
        const dist = getDistanceKm(storeLat, storeLng, latitude, longitude)

        if (dist > deliveryRadius) {
          toast.dismiss(toastId)
          setIsDetectingLocation(false)
          toast.error(
            `Detected location is outside our delivery zone (${dist.toFixed(1)} km away). If you are ordering for home, please type your ${activeCity} address manually.`,
            { duration: 6000 }
          )
          return
        }

        ;(async () => {
          try {
            let streetName = ''
            let city = activeCity || 'Ghatampur'
            let postcode = activePincode || DEFAULT_STORE_PINCODE

            // 1. Try primary /api/geocode
            try {
              const res = await fetch(`${apiUrl()}/api/geocode?lat=${latitude}&lng=${longitude}`)
              if (res.ok) {
                const resData = await res.json()
                const results = resData.data?.results
                if (results && results.length > 0) {
                  const firstResult = results[0]
                  const addressComponents = firstResult.address_components || []
                  let route = ''
                  let sublocality = ''
                  addressComponents.forEach((comp: any) => {
                    if (comp.types.includes('route')) route = comp.long_name
                    if (
                      comp.types.includes('sublocality') ||
                      comp.types.includes('sublocality_level_1') ||
                      comp.types.includes('sublocality_level_2')
                    ) {
                      sublocality = comp.long_name
                    }
                    if (comp.types.includes('locality')) city = comp.long_name
                    if (comp.types.includes('postal_code')) postcode = comp.long_name
                  })
                  const streetParts = [sublocality, route].filter(Boolean)
                  streetName =
                    streetParts.length > 0
                      ? streetParts.join(', ')
                      : (firstResult.formatted_address || '').split(',')[0]
                }
              }
            } catch (_) {}

            // 2. Fallback to OpenStreetMap Nominatim if primary geocode failed
            if (!streetName) {
              try {
                const nomRes = await fetch(
                  `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`
                )
                if (nomRes.ok) {
                  const nomData = await nomRes.json()
                  const addr = nomData?.address || {}
                  streetName = [addr.road, addr.suburb || addr.neighbourhood || addr.village || addr.town]
                    .filter(Boolean)
                    .join(', ') || nomData?.display_name?.split(',')[0] || ''
                  if (addr.city || addr.town || addr.county) {
                    city = addr.city || addr.town || addr.county
                  }
                  if (addr.postcode) postcode = addr.postcode
                }
              } catch (_) {}
            }

            // 3. Always populate GPS coords even if reverse-geocode is unavailable
            setAddressForm((prev) => ({
              ...prev,
              label: prev.label || 'Home',
              houseNo: '.',
              street: streetName || `${activeCity || 'Ghatampur'} (Current GPS Location)`,
              area: '.',
              city: city || 'Ghatampur',
              pincode: postcode || DEFAULT_STORE_PINCODE,
              lat: latitude,
              lng: longitude,
            }))
            toast.dismiss(toastId)
            toast.success(streetName ? 'Location detected!' : 'GPS coordinates pinned! Please enter your house/street.')
          } catch (_) {
            toast.dismiss(toastId)
            toast.error('Unable to detect location details. Please enter your address manually.')
          } finally {
            setIsDetectingLocation(false)
          }
        })()
      },
      (error) => {
        toast.dismiss(toastId)
        setIsDetectingLocation(false)
        toast.error('Unable to fetch GPS. Please allow location permissions.')
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  // Reusable core address saving logic for both explicit submit and on-the-fly checkout auto-save
  const saveAddressCore = async (): Promise<{
    savedAddress: Address
    newAddresses: Address[]
  } | null> => {
    const { label, street, pincode, phone, isDefault } = addressForm

    if (!street || !pincode || !phone) {
      toast.error('Please fill in all address details, including pincode and phone number')
      return null
    }

    const cleanPincode = pincode.trim().replace(/\s+/g, '')

    if (!/^\d{6}$/.test(cleanPincode)) {
      toast.error('Pincode must be a 6-digit number')
      return null
    }

    const serviceablePincode = resolveStorePincode(storeSettingsMap)
    const { availableHubs } = useUIStore.getState()
    const dynamicHubPincodes = availableHubs
      .map((h: any) => h.id ? (h.id.match(/\b\d{6}\b/) || [])[0] : null)
      .filter(Boolean) as string[]

    const configuredPincodes = (storeSettingsMap.serviceable_pincodes || '')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)

    const allowedPincodes = Array.from(new Set([
      serviceablePincode,
      DEFAULT_STORE_PINCODE,
      '209206',
      '224122',
      '816107',
      '209201',
      '209214',
      '209208',
      '208001',
      '208002',
      '208011',
      '208012',
      '208020',
      ...dynamicHubPincodes,
      ...configuredPincodes,
    ]))

    if (!allowedPincodes.includes(cleanPincode)) {
      toast.error(`Pincode ${cleanPincode} is not currently serviceable in this delivery zone.`)
      return null
    }

    const trimmedPhone = phone.trim()
    let cleanPhone = getLast10Digits(trimmedPhone)
    if (cleanPhone.length > 10 && cleanPhone.startsWith('91')) {
      cleanPhone = cleanPhone.slice(-10)
    }

    if (cleanPhone.length !== 10) {
      toast.error('Mobile number must be a valid 10-digit number')
      return null
    }

    let inferredCity = addressForm.city
    if (!inferredCity || inferredCity === 'Ghatampur') {
      if (cleanPincode === '224122') inferredCity = 'Akbarpur'
      else if (cleanPincode === '816107') inferredCity = 'Pakur'
      else if (activeCity) inferredCity = activeCity
      else inferredCity = 'Ghatampur'
    }

    setIsSavingAddress(true)
    try {
      let finalLat = addressForm.lat
      let finalLng = addressForm.lng

      // Fallback: If coordinates are not set, try a quick geocode (max 1.5s timeout)
      if (!finalLat || !finalLng) {
        try {
          const searchQuery = `${street.trim()}, ${inferredCity}, ${cleanPincode}`
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 1500)
          const geoRes = await fetch(`${apiUrl()}/api/geocode?address=${encodeURIComponent(searchQuery)}`, {
            signal: controller.signal,
          })
          clearTimeout(timer)
          if (geoRes.ok) {
            const geoData = await geoRes.json()
            const results = geoData.data?.results
            if (results && results.length > 0) {
              finalLat = results[0].geometry.location.lat
              finalLng = results[0].geometry.location.lng
            }
          }
        } catch {
          // Non-blocking fallback
        }
      }

      const payload: any = {
        label: label || 'Home',
        houseNo: addressForm.houseNo || '.',
        street: street.trim(),
        area: addressForm.area || '.',
        city: inferredCity,
        pincode: cleanPincode,
        phone: cleanPhone,
        isDefault: !!isDefault,
        lat: finalLat,
        lng: finalLng,
      }

      if (editingAddressId) {
        payload.id = editingAddressId
      }

      const res = await fetch(`${apiUrl()}/api/addresses`, {
        method: editingAddressId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (res.ok) {
        const savedAddress: Address = await res.json()
        let nextAddresses: Address[]
        if (editingAddressId) {
          nextAddresses = addresses.map((a) => (a.id === editingAddressId ? savedAddress : a))
          toast.success('Address updated successfully!')
        } else {
          nextAddresses = [savedAddress, ...addresses.filter((a) => a.id !== savedAddress.id)]
          toast.success('Address saved successfully!')
        }
        setAddresses(nextAddresses)
        setSelectedAddressId(savedAddress.id)
        activeCheckoutAddressRef.current = { id: savedAddress.id, addresses: nextAddresses }
        setShowNewAddressForm(false)
        setEditingAddressId(null)
        setAddressForm({
          label: 'Home',
          houseNo: '.',
          street: '',
          area: '.',
          city: 'Ghatampur',
          pincode: DEFAULT_STORE_PINCODE,
          phone: addressForm.phone,
          isDefault: false,
          lat: null,
          lng: null,
        })
        return { savedAddress, newAddresses: nextAddresses }
      } else {
        const errorData = await res.json().catch(() => ({}))
        toast.error(errorData.error || 'Failed to save address')
        return null
      }
    } catch (err) {
      console.error('Error saving address:', err)
      toast.error('Something went wrong saving address')
      return null
    } finally {
      setIsSavingAddress(false)
    }
  }

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault()
    await saveAddressCore()
  }

  const handleEditAddressClick = (addr: any) => {
    triggerHaptic('light')
    setEditingAddressId(addr.id)
    setAddressForm({
      label: addr.label || 'Home',
      houseNo: addr.houseNo || '.',
      street: addr.street || '',
      area: addr.area || '.',
      city: addr.city || 'Ghatampur',
      pincode: addr.pincode || DEFAULT_STORE_PINCODE,
      phone: addr.phone || '',
      isDefault: addr.isDefault || false,
      lat: addr.lat || null,
      lng: addr.lng || null,
    })
    setShowNewAddressForm(true)
  }

  const handleCancelAddressForm = () => {
    triggerHaptic('light')
    setShowNewAddressForm(false)
    setEditingAddressId(null)
    setIsChangingAddress(false)
    setShowMapPicker(false)
    setAddressForm({
      label: 'Home',
      houseNo: '.',
      street: '',
      area: '.',
      city: 'Ghatampur',
      pincode: DEFAULT_STORE_PINCODE,
      phone: addressForm.phone,
      isDefault: false,
      lat: null,
      lng: null,
    })
  }

  const handleUpdateAddressCoordinates = async (
    addressId: string,
    lat: number,
    lng: number,
    houseNo?: string,
    label?: string,
    street?: string
  ): Promise<boolean> => {
    try {
      const payload: any = { id: addressId, lat, lng }
      if (houseNo) payload.houseNo = houseNo
      if (label) payload.label = label
      if (street) payload.street = street

      const res = await fetch(`${apiUrl()}/api/addresses`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        const updated = await res.json()
        setAddresses((prev) =>
          prev.map((a) =>
            a.id === addressId
              ? {
                  ...a,
                  lat: updated.lat ?? lat,
                  lng: updated.lng ?? lng,
                  houseNo: updated.houseNo ?? a.houseNo,
                  label: updated.label ?? a.label,
                  street: updated.street ?? a.street,
                }
              : a
          )
        )
        triggerHaptic('light')
        toast.success('Address & exact pin saved successfully! 📍')
        return true
      } else {
        const err = await res.json().catch(() => ({}))
        toast.error(err.error || 'Failed to update address')
        return false
      }
    } catch {
      toast.error('Network error updating address')
      return false
    }
  }

  const selectedAddress = addresses.find((a) => a.id === selectedAddressId)

  return {
    addresses,
    setAddresses,
    selectedAddressId,
    setSelectedAddressId,
    selectedAddress,
    isAddressesLoading,
    showNewAddressForm,
    setShowNewAddressForm,
    isSavingAddress,
    editingAddressId,
    setEditingAddressId,
    isChangingAddress,
    setIsChangingAddress,
    showMapPicker,
    setShowMapPicker,
    isDetectingLocation,
    addressForm,
    setAddressForm,
    activeCheckoutAddressRef,
    handleDetectLocationForCheckout,
    saveAddressCore,
    handleSaveAddress,
    handleEditAddressClick,
    handleCancelAddressForm,
    handleUpdateAddressCoordinates,
  }
}
