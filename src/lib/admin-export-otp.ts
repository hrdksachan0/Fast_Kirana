import { apiUrl } from '@/lib/api-url'
import { toast } from 'sonner'

/**
 * Requests a 1-time 6-digit Export OTP sent to the owner's personal WhatsApp,
 * prompts the admin for the code, and returns headers `{ 'x-export-otp': otp }`.
 * Returns null if cancelled or failed.
 */
export async function requestAdminExportOtp(
  authHeaders: Record<string, string>
): Promise<Record<string, string> | null> {
  try {
    const res = await fetch(`${apiUrl()}/api/admin/export-otp`, {
      method: 'POST',
      headers: authHeaders,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      toast.error(data.detail || data.error || 'Only Super Admin can export bulk data.')
      return null
    }
    const hint = data.channelLabel || 'your registered WhatsApp'
    toast.info(`Export Security OTP sent to ${hint}`)
    const entered = typeof window !== 'undefined'
      ? window.prompt(`Security Verification: Enter the 6-digit Export OTP sent to ${hint}:`)
      : null
    if (!entered || !/^\d{6}$/.test(entered.trim())) {
      toast.error('Export cancelled: valid 6-digit OTP is required.')
      return null
    }
    return { 'x-export-otp': entered.trim() }
  } catch {
    toast.error('Failed to initiate export OTP verification.')
    return null
  }
}
