'use client';
import { apiUrl } from '@/lib/api-url';

import { useState, Suspense, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { signIn } from 'next-auth/react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, ShoppingBag, ArrowLeft, Mail, KeyRound, User, Phone } from 'lucide-react'
import { getLast10Digits, isValidIndianPhone } from '@/lib/phone'

const getRoleRedirect = (role: string, email: string, callbackUrl: string) => {
  const cleanEmail = (email || '').toLowerCase().trim()
  const cleanPhone = cleanEmail.replace(/\D/g, '')
  
  const isMaster =
    role === 'ADMIN' ||
    cleanEmail === 'hardiksachan26@gmail.com' ||
    cleanEmail === 'yuvrajyadavgtm26@gmail.com' ||
    cleanEmail.startsWith('admin') ||
    cleanEmail.startsWith('superadmin') ||
    cleanPhone.endsWith('7054470303') ||
    cleanPhone.endsWith('9170942500')

  if (isMaster) return '/admin'
  if (cleanEmail.startsWith('restaurant') || role === 'RESTAURANT_OWNER') return '/restaurant-kitchen'
  if (role === 'CHEF' || cleanEmail.startsWith('chef')) return '/cafe-kitchen'
  if (role === 'PICKER' || cleanEmail.startsWith('picker')) return '/picker'
  if (role === 'DELIVERY' || cleanEmail.startsWith('delivery')) return '/delivery'
  
  if (callbackUrl && callbackUrl !== '/') return callbackUrl
  return '/'
}

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const callbackUrl = searchParams.get('callbackUrl') || '/'
  const errorParam = searchParams.get('error')

  useEffect(() => {
    if (errorParam) {
      console.error('NextAuth Error Parameter:', errorParam)
      if (errorParam === 'OAuthAccountNotLinked') {
        toast.error('Email is already registered. Please login with email/OTP instead, or link accounts.')
      } else if (errorParam === 'Callback') {
        toast.error('Sign-in failed. This could be due to a configuration or database issue. Please try again.')
      } else {
        toast.error(`Authentication error: ${errorParam}`)
      }
    }
  }, [errorParam])
  
  // Auth steps: 'EMAIL' | 'PASSWORD' | 'ADMIN_2FA' | 'OTP' | 'PROFILE'
  const [step, setStep] = useState<'EMAIL' | 'PASSWORD' | 'ADMIN_2FA' | 'OTP' | 'PROFILE'>('EMAIL')
  const [twoFactorOtp, setTwoFactorOtp] = useState('')
  const [twoFactorHint, setTwoFactorHint] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [loginType, setLoginType] = useState<'WHATSAPP' | 'EMAIL'>('WHATSAPP')

  // Fields state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')


  
  // Role-based state from /api/auth/email/check
  const [isWorker, setIsWorker] = useState(false)
  const [hasPassword, setHasPassword] = useState(true)
  const [needsProfileSetup, setNeedsProfileSetup] = useState(false)
  const [userRole, setUserRole] = useState<string>('')

  // Test mode helper
  const [testOtp, setTestOtp] = useState<string | null>(null)

  // Errors state
  const [errors, setErrors] = useState<{ email?: string; password?: string; otp?: string; name?: string; phone?: string }>({})

  const isPhoneNumber = (val: string) => {
    const cleaned = getLast10Digits(val)
    return cleaned.length === 10 || (cleaned.length === 12 && cleaned.startsWith('91'))
  }

  const normalizePhoneNumber = (val: string) => {
    const cleaned = getLast10Digits(val)
    if (cleaned.length === 10) return `+91${cleaned}`
    if (cleaned.length === 12 && cleaned.startsWith('91')) return `+${cleaned}`
    return val
  }

  const validateIdentifier = (val: string) => {
    const trimmed = val.trim().toLowerCase()
    if (trimmed === 'superadmin' || trimmed === 'admin') return null
    if (loginType === 'WHATSAPP') {
      if (!trimmed) return 'Mobile number is required'
      if (!isPhoneNumber(trimmed)) return 'Please enter a valid 10-digit mobile number'
      return null
    } else {
      if (!trimmed) return 'Email or 10-digit mobile number is required'
      if (!isPhoneNumber(trimmed) && !/\S+@\S+\.\S+/.test(trimmed)) {
        return 'Please enter a valid email address or 10-digit mobile number'
      }
      return null
    }
  }

  const formatIdentifierDisplay = (val: string): string => {
    if (val.startsWith('wa-') && val.includes('@')) {
      const phoneDigits = val.split('@')[0].replace('wa-', '')
      const cleanPhone = phoneDigits.length === 12 && phoneDigits.startsWith('91')
        ? phoneDigits.slice(2)
        : phoneDigits
      return `+91 ${cleanPhone}`
    }
    if (val.startsWith('phone:')) {
      const phoneDigits = val.replace('phone:', '')
      return `+91 ${phoneDigits}`
    }
    if (isPhoneNumber(val)) {
      return `+91 ${getLast10Digits(val)}`
    }
    return val
  }

  const validateOtp = (val: string) => {
    if (!val) return 'OTP code is required'
    if (val.length !== 6 || isNaN(Number(val))) return 'OTP must be a 6-digit number'
    return null
  }

  const validateProfile = () => {
    const errs: { name?: string; phone?: string } = {}
    if (!name.trim()) errs.name = 'Full name is required'
    if (!phone.trim()) {
      errs.phone = 'Mobile number is required'
    } else if (!isValidIndianPhone(phone.trim())) {
      errs.phone = 'Mobile number must be at least 10 digits'
    }
    return errs
  }

  // Step 1: Check email/phone type via API
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const idErr = validateIdentifier(email)
    if (idErr) {
      setErrors({ email: idErr })
      return
    }
    setErrors({})
    setIsLoading(true)

    const isInputPhone = isPhoneNumber(email)
    let normalizedInput = isInputPhone ? normalizePhoneNumber(email) : email.toLowerCase().trim()
    if (normalizedInput === 'superadmin') normalizedInput = 'yuvrajyadavgtm26@gmail.com'
    if (normalizedInput === 'admin') normalizedInput = 'hardiksachan26@gmail.com'

    // Instant WhatsApp OTP: Skip redundant email/check round-trip for 10-digit mobile numbers
    if (loginType === 'WHATSAPP' || isInputPhone) {
      const phoneDigits = getLast10Digits(normalizedInput)
      setEmail(phoneDigits)
      setPhone(`+91${phoneDigits}`)
      try {
        await sendOtp(normalizedInput)
      } finally {
        setIsLoading(false)
      }
      return
    }

    try {
      const res = await fetch(`${apiUrl()}/api/auth/email/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedInput }),
      })

      const json = await res.json()

      const isStaffFormat = /^(admin|superadmin|chef|restaurant|picker|delivery)/i.test(normalizedInput)
      const data = json.data || json
      const isWorkerUser = data.isWorker || (data.role && data.role !== 'USER') || isStaffFormat

      if (!res.ok) {
        if (isStaffFormat) {
          toast.info('Please enter your password to continue.')
          setHasPassword(true)
          setIsWorker(true)
          setStep('PASSWORD')
        } else {
          await sendOtp(normalizedInput)
        }
        return
      }

      // Store role info from response
      setIsWorker(isWorkerUser)
      setHasPassword(Boolean(data.hasPassword))
      setNeedsProfileSetup(data.needsProfileSetup ?? false)
      setUserRole(data.role ?? '')

      const finalEmail = data.email || normalizedInput
      setEmail(finalEmail)

      if (isWorkerUser && data.hasPassword) {
        // Staff/Admin/Chef who has a password set → password step directly
        setStep('PASSWORD')
      } else {
        // Normal customer OR Staff/Admin without a password → send OTP
        await sendOtp(finalEmail)
      }
    } catch {
      const isStaffFormat = /^(admin|chef|restaurant|picker|delivery)/i.test(normalizedInput)
      if (isStaffFormat) {
        toast.info('Please enter your password to continue.')
        setHasPassword(true)
        setIsWorker(true)
        setStep('PASSWORD')
      } else {
        await sendOtp(normalizedInput)
      }
    } finally {
      setIsLoading(false)
    }
  }

  // Send OTP helper (used for customer flow)
  const sendOtp = async (targetEmail?: string) => {
    const emailToUse = targetEmail || email
    try {
      const res = await fetch(`${apiUrl()}/api/auth/otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailToUse.toLowerCase().trim() }),
      })

      const data = await res.json()

      if (!res.ok) {
        toast.error(data.error || 'Failed to send OTP code')
        if (res.status === 403 && String(data.error || '').toLowerCase().includes('password')) {
          setIsWorker(true)
          setHasPassword(true)
          setStep('PASSWORD')
        }
      } else {
        toast.success(`Verification code sent to ${formatIdentifierDisplay(emailToUse)}`)
        setStep('OTP')
      }
    } catch {
      toast.error('Something went wrong. Please try again.')
    }
  }

  // Step 2a: Worker/Admin password login (with mandatory 2FA OTP for Admins)
  const completeCredentialSignIn = async (otp2fa?: string) => {
    const res = await signIn('credentials', {
      email: email.toLowerCase().trim(),
      password,
      ...(otp2fa ? { twoFactorOtp: otp2fa } : {}),
      redirect: false,
    })

    if (res?.error) {
      toast.error(otp2fa ? 'Invalid or expired 2FA OTP. Please try again.' : 'Invalid password. Please try again.')
      return false
    }

    toast.success('Successfully logged in!')
    let activeRole = userRole
    try {
      const sessRes = await fetch(`${apiUrl()}/api/auth/session`)
      const sessData = await sessRes.json()
      if (sessData?.user?.role) {
        activeRole = sessData.user.role
      }
      const fastToken = sessData?.fastapiToken || sessData?.user?.fastapiToken
      if (fastToken) {
        localStorage.setItem('fastapi_token', fastToken)
        localStorage.setItem('fastkirana_token', fastToken)
        document.cookie = `fastapi_token=${fastToken}; path=/; max-age=43200; SameSite=Lax; Secure`
        document.cookie = `fastkirana_token=${fastToken}; path=/; max-age=43200; SameSite=Lax; Secure`
      }
    } catch {
      // ignore
    }
    const redirectUrl = getRoleRedirect(activeRole, email, callbackUrl)
    window.location.href = redirectUrl
    return true
  }

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password) {
      setErrors({ password: 'Password is required' })
      return
    }
    setErrors({})
    setIsLoading(true)

    try {
      const preCheck = await fetch(`${apiUrl()}/api/auth/admin-2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.toLowerCase().trim(), password }),
      })
      const preData = await preCheck.json().catch(() => ({}))

      if (!preCheck.ok) {
        toast.error(preData.error || 'Invalid password. Please try again.')
        return
      }

      if (preData.requires2FA) {
        setTwoFactorHint(preData.channelLabel || 'your registered email / WhatsApp')
        setTwoFactorOtp('')
        setStep('ADMIN_2FA')
        toast.success(`2FA Security Code sent to ${preData.channelLabel || 'your registered email / WhatsApp'}`)
        return
      }

      await completeCredentialSignIn()
    } catch {
      toast.error('Authentication failed. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleAdmin2faSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const otpErr = validateOtp(twoFactorOtp)
    if (otpErr) {
      setErrors({ otp: otpErr })
      return
    }
    setErrors({})
    setIsLoading(true)
    try {
      await completeCredentialSignIn(twoFactorOtp)
    } catch {
      toast.error('2FA verification failed. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  // Step 2b: Customer OTP verification
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    const otpErr = validateOtp(otp)
    if (otpErr) {
      setErrors({ otp: otpErr })
      return
    }
    setErrors({})
    setIsLoading(true)

    try {
      const res = await fetch(`${apiUrl()}/api/auth/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.toLowerCase().trim(), otp, forNextAuth: true }),
      })

      const data = await res.json()

      if (!res.ok) {
        toast.error(data.error || 'Verification failed')
      } else {
        if (data.needsProfileSetup) {
          toast.info('Please enter your full name to finish account setup.')
          setNeedsProfileSetup(true)
          if (isPhoneNumber(email)) {
            setPhone(getLast10Digits(email))
          }
          setStep('PROFILE')
        } else {
          // Existing customer — sign in directly
          await triggerNextAuthSignIn()
        }
      }
    } catch {
      toast.error('Failed to verify OTP. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  // Step 3: Save profile and login (new customers only)
  const handleSaveProfileAndLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    const profileErrs = validateProfile()
    if (Object.keys(profileErrs).length > 0) {
      setErrors(profileErrs)
      return
    }
    setErrors({})
    setIsLoading(true)

    try {
      await triggerNextAuthSignIn(name, phone)
    } catch {
      toast.error('Failed to complete login. Please try again.')
      setIsLoading(false)
    }
  }

  // NextAuth OTP sign-in (customers)
  const triggerNextAuthSignIn = async (userName?: string, userPhone?: string) => {
    const res = await signIn('otp', {
      email: email.toLowerCase().trim(),
      otp,
      name: userName || '',
      phone: userPhone || '',
      redirect: false,
    })

    if (res?.error) {
      toast.error(res.error || 'Failed to authenticate. OTP may be expired.')
      setIsLoading(false)
    } else {
      toast.success('Successfully logged in!')
      try {
        sessionStorage.removeItem('fk_login_step')
        sessionStorage.removeItem('fk_login_email')
        sessionStorage.removeItem('fk_login_type')
      } catch (e) {
        // ignore
      }
      let activeRole = userRole
      try {
        const sessRes = await fetch(`${apiUrl()}/api/auth/session`)
        const sessData = await sessRes.json()
        if (sessData?.user?.role) {
          activeRole = sessData.user.role
        }
        const fastToken = sessData?.fastapiToken || sessData?.user?.fastapiToken
        if (fastToken) {
          localStorage.setItem('fastapi_token', fastToken)
          localStorage.setItem('fastkirana_token', fastToken)
          document.cookie = `fastapi_token=${fastToken}; path=/; max-age=2592000; SameSite=Lax; Secure`
          document.cookie = `fastkirana_token=${fastToken}; path=/; max-age=2592000; SameSite=Lax; Secure`
        }
      } catch (e) {
        // ignore
      }
      const redirectUrl = getRoleRedirect(activeRole, email, callbackUrl)
      window.location.href = redirectUrl
    }
  }

  // Resend OTP for customer flow
  const handleResendOtp = async () => {
    setIsLoading(true)
    try {
      await sendOtp()
    } finally {
      setIsLoading(false)
    }
  }

  const handleGoogleLogin = async () => {
    setIsGoogleLoading(true)
    try {
      await signIn('google', { callbackUrl })
    } catch {
      toast.error('Failed to log in with Google')
      setIsGoogleLoading(false)
    }
  }

  const handleQuickLogin = async (identifier: string, bypassPassword?: string) => {
    setIsLoading(true)
    try {
      if (bypassPassword) {
        // Staff/Admin bypass login
        const res = await signIn('credentials', {
          redirect: false,
          email: identifier,
          password: bypassPassword,
          callbackUrl,
        })
        if (res?.error) {
          toast.error(res?.error || 'Failed to sign in')
        } else {
          toast.success('Logged in successfully as Admin!')
          window.location.href = getRoleRedirect('ADMIN', identifier, callbackUrl)
        }
      } else {
        // Customer Quick OTP login
        setLoginType('WHATSAPP')
        setEmail(identifier)
        
        const checkRes = await fetch(`${apiUrl()}/api/auth/email/check`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizePhoneNumber(identifier) }),
        })
        const checkJson = await checkRes.json()
        if (!checkRes.ok) {
          toast.error(checkJson.error || 'Failed to check account status')
          return
        }

        const checkData = checkJson.data || checkJson
        const finalEmail = checkData.email || normalizePhoneNumber(identifier)
        
        const otpRes = await fetch(`${apiUrl()}/api/auth/otp/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: finalEmail.toLowerCase().trim() }),
        })
        const otpData = await otpRes.json()
        if (!otpRes.ok) {
          toast.error(otpData.error || 'Failed to send OTP')
          return
        }

        if (otpData.otp) {
          setTestOtp(otpData.otp)
          setOtp(otpData.otp)
          toast.success('Verification code auto-filled for quick login!')
          
          const signinRes = await signIn('credentials', {
            redirect: false,
            email: finalEmail.toLowerCase().trim(),
            otp: otpData.otp,
            callbackUrl,
          })
          if (signinRes?.error) {
            toast.error(signinRes.error)
          } else {
            toast.success('Logged in successfully!')
            window.location.href = callbackUrl
          }
        } else {
          setStep('OTP')
          toast.info('Verification code sent. Please enter the OTP to complete login.')
        }
      }
    } catch (err) {
      toast.error('Quick login failed')
      console.error(err)
    } finally {
      setIsLoading(false)
    }
  }

  // Reset to email step
  const goBackToEmail = () => {
    setStep('EMAIL')
    setPassword('')
    setOtp('')
    setTestOtp(null)
    setName('')
    setPhone('')
    setErrors({})
    setIsWorker(false)
    setHasPassword(true)
    setNeedsProfileSetup(false)
    setUserRole('')

    // If it's a placeholder email, convert it back to the 10-digit phone number
    if (email.startsWith('wa-') && email.includes('@')) {
      const phoneDigits = email.split('@')[0].replace('wa-', '')
      const cleanPhone = phoneDigits.length === 12 && phoneDigits.startsWith('91')
        ? phoneDigits.slice(2)
        : phoneDigits
      setEmail(cleanPhone)
      setLoginType('WHATSAPP')
    } else if (email.startsWith('phone:')) {
      setEmail(email.replace('phone:', ''))
      setLoginType('WHATSAPP')
    }
  }

  return (
    <div className="flex min-h-[85vh] items-center justify-center px-4 py-6 sm:py-12 sm:px-6 lg:px-8 bg-zinc-50 dark:bg-zinc-950/20 relative overflow-hidden">
      {/* Decorative gradient blobs in background for a modern visual feel */}
      <div className="absolute top-1/4 left-1/4 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-primary/8 dark:bg-primary/10 blur-[100px] pointer-events-none animate-float-slow" />
      <div className="absolute bottom-1/4 right-1/4 translate-x-1/2 translate-y-1/2 w-96 h-96 rounded-full bg-accent/8 dark:bg-accent/10 blur-[110px] pointer-events-none animate-float-reverse" />
      <div className="absolute top-1/2 right-1/3 w-64 h-64 rounded-full bg-rose-400/5 dark:bg-rose-400/5 blur-[90px] pointer-events-none animate-float" />

      <div className="w-full max-w-md space-y-5 sm:space-y-8 rounded-3xl border border-white/20 dark:border-white/10 bg-white/70 dark:bg-zinc-900/60 p-5 min-[375px]:p-6 sm:p-8 shadow-2xl backdrop-blur-2xl relative overflow-hidden transition-all duration-300 hover:shadow-primary/5">
        
        {/* Background glow decoration inside card */}
        <div className="absolute top-0 right-0 -mr-16 -mt-16 h-36 w-36 rounded-full bg-primary/10 blur-2xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 -ml-16 -mb-16 h-36 w-36 rounded-full bg-accent/10 blur-2xl pointer-events-none" />

        <div className="flex flex-col items-center text-center relative z-10">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#e20a22] to-[#ff4d62] text-white shadow-lg shadow-primary/25 hover:rotate-6 transition-transform">
            <ShoppingBag className="h-7 w-7 animate-float" />
          </div>
          <h2 className="mt-4 sm:mt-6 text-xl md:text-3xl font-black tracking-tight text-text-primary bg-gradient-to-r from-text-primary via-text-primary to-text-secondary bg-clip-text">
            {step === 'EMAIL' && (loginType === 'WHATSAPP' ? 'Login with WhatsApp no.' : 'Staff & Admin Login')}
            {step === 'PASSWORD' && 'Enter Password'}
            {step === 'OTP' && (loginType === 'WHATSAPP' || isPhoneNumber(email) || email.startsWith('wa-') || email.startsWith('phone:') ? 'Verify WhatsApp OTP' : 'Verify Email')}
            {step === 'PROFILE' && 'Complete Profile'}
          </h2>
          <p className="mt-1.5 sm:mt-2 text-xs md:text-sm text-text-muted max-w-[280px]">
            {step === 'EMAIL' && (loginType === 'WHATSAPP' ? 'Enter your 10-digit WhatsApp number for instant OTP' : 'Log in with your official staff credentials')}
            {step === 'PASSWORD' && `Enter password for ${email}`}
            {step === 'OTP' && `We sent a 6-digit OTP code to WhatsApp number ${isPhoneNumber(email) ? email : formatIdentifierDisplay(email)}`}
            {step === 'PROFILE' && 'Enter your full name to finish account setup'}
          </p>
        </div>

         {/* STEP 1: ENTER WHATSAPP OR EMAIL */}
        {step === 'EMAIL' && (
          <form
            className="mt-4 sm:mt-6 space-y-4 sm:space-y-5 animate-slide-down relative z-10"
            onSubmit={handleEmailSubmit}
          >

            <div className="space-y-1.5">
              <Label htmlFor="email" className="font-bold text-xs text-text-secondary">
                {loginType === 'WHATSAPP' ? 'WhatsApp Mobile Number' : 'Email Address or 10-digit Mobile Number'}
              </Label>
              <div className="relative group">
                {loginType === 'WHATSAPP' ? (
                  <Phone className="absolute left-3.5 top-3.5 h-5 w-5 text-text-muted group-focus-within:text-primary transition-colors" />
                ) : (
                  <Mail className="absolute left-3.5 top-3.5 h-5 w-5 text-text-muted group-focus-within:text-primary transition-colors" />
                )}
                <Input
                  id="email"
                  type={loginType === 'WHATSAPP' ? 'tel' : 'text'}
                  placeholder={loginType === 'WHATSAPP' ? 'Enter 10-digit mobile number' : 'Enter email or 10-digit mobile number'}
                  value={email}
                  onChange={(e) => {
                    let val = e.target.value
                    if (loginType === 'WHATSAPP') {
                      val = getLast10Digits(val).slice(0, 10)
                    }
                    setEmail(val)
                  }}
                  className="pl-11 h-12 rounded-xl border-border bg-white/50 dark:bg-black/20 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60 font-medium"
                  disabled={isLoading}
                  required
                  autoFocus
                />
              </div>
              {errors.email && (
                <p className="text-xs font-bold text-danger animate-slide-down">{errors.email}</p>
              )}
            </div>

            <Button
              type="submit"
              className="w-full h-12 bg-gradient-to-r from-primary to-primary-light text-white font-black rounded-xl hover:scale-[1.01] active:scale-95 transition-all shadow-lg shadow-primary/20 cursor-pointer flex items-center justify-center gap-1.5"
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Sending OTP...
                </>
              ) : (
                loginType === 'WHATSAPP' ? 'Get OTP on WhatsApp' : 'Continue'
              )}
            </Button>

            <div className="relative flex items-center justify-center text-xs uppercase my-3 sm:my-4">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border/60"></div>
              </div>
              <span className="relative bg-[#fafafa] dark:bg-zinc-900 px-3 text-text-muted font-bold text-[10px] tracking-wider">Or continue with</span>
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full h-12 border-border bg-white/40 dark:bg-black/10 hover:bg-white/60 dark:hover:bg-black/20 text-xs font-black rounded-xl hover:scale-[1.01] active:scale-95 transition-all cursor-pointer shadow-sm flex items-center justify-center gap-2"
              onClick={handleGoogleLogin}
              disabled={isLoading || isGoogleLoading}
            >
              {isGoogleLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <svg className="h-5 w-5 shrink-0" aria-hidden="true" focusable="false" data-prefix="fab" data-icon="google" role="img" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 488 512">
                  <path fill="currentColor" d="M488 261.8C488 403.3 391.1 504 248 504 110.8 504 0 393.2 0 256S110.8 8 248 8c66.8 0 123 24.5 166.3 64.9l-67.5 64.9C258.5 52.6 94.3 116.6 94.3 256c0 86.5 69.1 156.6 153.7 156.6 98.2 0 135-70.4 140.8-106.9H248v-85.3h236.1c2.3 12.7 3.9 24.9 3.9 41.4z"></path>
                </svg>
              )}
              Google Sign In
            </Button>

            {/* Toggle Link for Staff/Admin Login */}
            <div className="text-center pt-2.5">
              {loginType === 'WHATSAPP' ? (
                <button
                  type="button"
                  onClick={() => {
                    setLoginType('EMAIL')
                    setEmail('')
                    setErrors({})
                  }}
                  className="text-[10px] font-black text-text-muted hover:text-primary transition-colors underline cursor-pointer active:scale-98"
                >
                  Are you an Admin or Staff? Login with Email / Password
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setLoginType('WHATSAPP')
                    setEmail('')
                    setErrors({})
                  }}
                  className="text-[10px] font-black text-text-muted hover:text-primary transition-colors underline cursor-pointer active:scale-98"
                >
                  ← Login with WhatsApp no.
                </button>
              )}
            </div>

          </form>
        )}

        {/* Plain-Language Legal & Age Notice */}
        <div className="pt-3 text-center">
          <p className="text-[11px] text-text-muted leading-relaxed">
            By continuing, you agree to our{' '}
            <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-primary font-semibold hover:underline">
              Terms of Service
            </a>{' '}
            and acknowledge our{' '}
            <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" className="text-primary font-semibold hover:underline">
              Privacy Policy
            </a>.
          </p>
          <p className="text-[10px] text-text-muted/70 mt-0.5">
            For users aged 18 and above (or with guardian consent under India&apos;s DPDP Act 2023).
          </p>
        </div>

        {/* STEP 2a-2: ADMIN MANDATORY 2FA OTP */}
        {step === 'ADMIN_2FA' && (
          <form
            className="mt-4 sm:mt-6 space-y-4 sm:space-y-5 animate-slide-down relative z-10"
            onSubmit={handleAdmin2faSubmit}
          >
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-medium text-amber-900 dark:text-amber-200">
              Admin 2FA Security: Enter the 6-digit code sent to <strong>{twoFactorHint}</strong>.
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-2fa-otp" className="font-bold text-xs text-text-secondary">6-Digit 2FA Code</Label>
              <Input
                id="admin-2fa-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="Enter 6-digit code"
                value={twoFactorOtp}
                onChange={(e) => setTwoFactorOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="h-12 text-center text-lg tracking-widest font-black rounded-xl border-border bg-white/50 dark:bg-black/20"
                disabled={isLoading}
                required
                autoFocus
              />
              {errors.otp && (
                <p className="text-xs font-bold text-danger animate-slide-down">{errors.otp}</p>
              )}
            </div>

            <Button
              type="submit"
              className="w-full h-12 bg-gradient-to-r from-primary to-primary-light text-white font-black rounded-xl shadow-lg shadow-primary/20 cursor-pointer flex items-center justify-center gap-1.5"
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Verifying 2FA...
                </>
              ) : (
                'Verify & Enter Admin'
              )}
            </Button>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (isLoading) return
                  setIsLoading(true)
                  try {
                    const res = await fetch(`${apiUrl()}/api/auth/admin-2fa`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ email: email.toLowerCase().trim(), password, channel: 'whatsapp' }),
                    })
                    const d = await res.json().catch(() => ({}))
                    if (res.ok && d.requires2FA) {
                      setTwoFactorHint(d.channelLabel || 'your registered WhatsApp')
                      toast.success(`2FA code sent on WhatsApp (${d.channelLabel || ''})`)
                    } else {
                      toast.error(d.error || 'Could not send 2FA code on WhatsApp')
                    }
                  } catch {
                    toast.error('Network error sending WhatsApp 2FA code')
                  } finally {
                    setIsLoading(false)
                  }
                }}
                className="text-xs font-bold text-primary hover:underline cursor-pointer"
                disabled={isLoading}
              >
                Send code on WhatsApp instead
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('PASSWORD')
                  setTwoFactorOtp('')
                  setErrors({})
                }}
                className="text-xs font-medium text-text-muted hover:text-text-primary cursor-pointer"
                disabled={isLoading}
              >
                ← Back to Password
              </button>
            </div>
          </form>
        )}

        {/* STEP 2a: WORKER PASSWORD LOGIN */}
        {step === 'PASSWORD' && (
          <form
            className="mt-4 sm:mt-6 space-y-4 sm:space-y-5 animate-slide-down relative z-10"
            onSubmit={handlePasswordSubmit}
          >
            <div className="space-y-1.5">
              <Label htmlFor="password" className="font-bold text-xs text-text-secondary">Password</Label>
              <div className="relative group">
                <KeyRound className="absolute left-3.5 top-3.5 h-5 w-5 text-text-muted group-focus-within:text-primary transition-colors" />
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-11 h-12 rounded-xl border-border bg-white/50 dark:bg-black/20 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60"
                  disabled={isLoading}
                  required
                  autoFocus
                />
              </div>
              {errors.password && (
                <p className="text-xs font-bold text-danger animate-slide-down">{errors.password}</p>
              )}
            </div>

            <Button
              type="submit"
              className="w-full h-12 bg-gradient-to-r from-primary to-primary-light text-white font-black rounded-xl hover:scale-[1.01] active:scale-95 transition-all shadow-lg shadow-primary/20 cursor-pointer flex items-center justify-center gap-1.5"
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Logging in...
                </>
              ) : (
                'Login with Password'
              )}
            </Button>

            <div className="flex flex-col gap-2.5 mt-2">
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  setIsLoading(true)
                  await sendOtp(email)
                  setIsLoading(false)
                }}
                className="w-full h-11 border-dashed border-primary/40 text-primary hover:bg-primary/5 text-xs font-bold rounded-xl flex items-center justify-center gap-2"
                disabled={isLoading}
              >
                <Phone className="h-4 w-4" />
                Login with WhatsApp / SMS OTP instead
              </Button>
              <button
                type="button"
                onClick={goBackToEmail}
                className="text-xs font-bold text-text-muted hover:underline cursor-pointer text-center mt-1"
                disabled={isLoading}
              >
                Use another mobile or email address
              </button>
            </div>
          </form>
        )}

        {/* STEP 2b: CUSTOMER OTP VERIFICATION */}
        {step === 'OTP' && (
          <form
            className="mt-4 sm:mt-6 space-y-4 sm:space-y-5 animate-slide-down relative z-10"
            onSubmit={handleVerifyOtp}
          >
            <div className="space-y-1.5">
              <Label htmlFor="otp" className="font-bold text-xs text-text-secondary">Enter 6-Digit OTP</Label>
              <div className="relative group">
                <KeyRound className="absolute left-3.5 top-3.5 h-5 w-5 text-text-muted group-focus-within:text-accent transition-colors" />
                <Input
                  id="otp"
                  type="text"
                  maxLength={6}
                  placeholder="••••••"
                  value={otp}
                  onChange={(e) => setOtp(getLast10Digits(e.target.value))}
                  className="pl-11 h-12 tracking-[0.6em] text-center font-black text-lg focus:tracking-[0.6em] rounded-xl border-border bg-white/50 dark:bg-black/20 focus:border-accent focus:ring-2 focus:ring-accent/20 transition-all placeholder:text-text-muted/40 placeholder:tracking-normal"
                  disabled={isLoading}
                  required
                  autoFocus
                />
              </div>
              {errors.otp && (
                <p className="text-xs font-bold text-danger animate-slide-down">{errors.otp}</p>
              )}
            </div>

            <div className="flex gap-3.5">
              <Button
                type="button"
                variant="outline"
                onClick={goBackToEmail}
                className="flex-1 h-12 border-border bg-white/40 dark:bg-black/10 hover:bg-white/60 dark:hover:bg-black/20 text-xs font-black rounded-xl hover:scale-[1.01] active:scale-95 transition-all cursor-pointer shadow-sm flex items-center justify-center gap-1.5"
                disabled={isLoading}
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              <Button
                type="submit"
                className="flex-[2] h-12 bg-gradient-to-r from-accent to-accent-light text-white text-xs font-black rounded-xl hover:scale-[1.01] active:scale-95 transition-all shadow-lg shadow-accent/20 cursor-pointer flex items-center justify-center gap-1.5"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  'Verify Code'
                )}
              </Button>
            </div>

            <div className="flex flex-col gap-2 mt-2">
              <button
                type="button"
                onClick={handleResendOtp}
                className="w-full text-xs font-black text-accent dark:text-emerald-400 hover:underline cursor-pointer text-center"
                disabled={isLoading}
              >
                Resend OTP code
              </button>
              {hasPassword && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep('PASSWORD')}
                  className="w-full h-10 border-dashed border-zinc-400/60 text-zinc-700 dark:text-zinc-300 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Login with Password instead
                </Button>
              )}
            </div>
          </form>
        )}

        {/* STEP 3: CONFIGURE PROFILE (new customers only) */}
        {step === 'PROFILE' && (
          <form
            className="mt-4 sm:mt-6 space-y-4 sm:space-y-5 animate-slide-down relative z-10"
            onSubmit={handleSaveProfileAndLogin}
          >
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="name" className="font-bold text-xs text-text-secondary">Full Name</Label>
                <div className="relative group">
                  <User className="absolute left-3.5 top-3.5 h-5 w-5 text-text-muted group-focus-within:text-primary transition-colors" />
                  <Input
                    id="name"
                    type="text"
                    placeholder="Enter your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="pl-11 h-12 rounded-xl border-border bg-white/50 dark:bg-black/20 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60"
                    disabled={isLoading}
                    required
                    autoFocus
                  />
                </div>
                {errors.name && (
                  <p className="text-xs font-bold text-danger animate-slide-down">{errors.name}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="phone" className="font-bold text-xs text-text-secondary">Mobile Number</Label>
                <div className="relative group">
                  <Phone className="absolute left-3.5 top-3.5 h-5 w-5 text-text-muted group-focus-within:text-primary transition-colors" />
                  <Input
                    id="phone"
                    type="tel"
                    placeholder="Enter 10-digit mobile number"
                    value={phone}
                    onChange={(e) => setPhone(getLast10Digits(e.target.value))}
                    className="pl-11 h-12 rounded-xl border-border bg-white/50 dark:bg-black/20 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60"
                    disabled={isLoading}
                    required
                  />
                </div>
                {errors.phone && (
                  <p className="text-xs font-bold text-danger animate-slide-down">{errors.phone}</p>
                )}
              </div>
            </div>

            <div className="flex gap-3.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setStep('OTP')
                }}
                className="flex-1 h-12 border-border bg-white/40 dark:bg-black/10 hover:bg-white/60 dark:hover:bg-black/20 text-xs font-black rounded-xl hover:scale-[1.01] active:scale-95 transition-all cursor-pointer shadow-sm flex items-center justify-center gap-1.5"
                disabled={isLoading}
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              <Button
                type="submit"
                className="flex-[2] h-12 bg-gradient-to-r from-primary to-primary-light text-white text-xs font-black rounded-xl hover:scale-[1.01] active:scale-95 transition-all shadow-lg shadow-primary/20 cursor-pointer flex items-center justify-center gap-1.5"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save & Sign In'
                )}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-[80vh] items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    }>
      <LoginForm />
    </Suspense>
  )
}
