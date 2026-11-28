'use client'

import { useUIStore } from '@/stores/ui-store'
import { useCartStore } from '@/stores/cart-store'
import Link from 'next/link'
import { MapPin, Phone, Mail, Clock, ArrowUpRight } from 'lucide-react'
import { Logo } from '@/components/layout/logo'
import { formatPhone, cn } from '@/lib/utils'
import { usePathname } from 'next/navigation'

export function Footer() {
  const pathname = usePathname()
  const settings = useUIStore((s) => s.settings) || {}
  const hasCartItems = useCartStore((s) => (s?.items?.length || 0) > 0)

  // Hide storefront footer on admin & kitchen/staff consoles
  if (
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/restaurant-kitchen') ||
    pathname?.startsWith('/cafe-kitchen') ||
    pathname?.startsWith('/picker') ||
    pathname?.startsWith('/delivery')
  ) {
    return null
  }

  const isLoaded = Object.keys(settings).length > 0
  const trustedText = isLoaded
    ? settings.trusted_text || 'Trusted by 5,000+ families in your town'
    : 'Trusted by 5,000+ families in your town'
  const contactPhone = settings.contact_phone || '+91 70544 70303'
  const contactEmail = settings.contact_email || 'help@fastminute.in'
  const contactTimings = settings.contact_timings || '6 AM – 12 AM'
  const contactAddress = settings.contact_address || 'NH34, Ghatampur, Kanpur Nagar'
  const cleanTel = contactPhone.replace(/[^+\d]/g, '')

  return (
    <footer
      className={cn(
        'relative bg-[#161922] dark:bg-[#0D0F14] text-slate-300 border-t border-white/10 md:pb-10 select-none',
        hasCartItems ? 'pb-[132px]' : 'pb-[80px]'
      )}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-7 pb-6 md:pt-10 md:pb-8 space-y-6">
        {/* Top Row: Brand + Trust Pill + Socials */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-white/10">
          <div className="space-y-2 max-w-md">
            <div className="flex items-center justify-between gap-3">
              <Logo lightMode />
              {/* Social Links (Mobile inline right of logo) */}
              <div className="flex md:hidden items-center gap-2">
                <a
                  href="https://www.instagram.com/fastminute.in?evlk=MThkZnk1a2p6eWNobw=="
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center h-8 w-8 rounded-full bg-white/[0.06] border border-white/10 text-slate-300 hover:text-[#ff4d61] hover:border-white/20 transition-colors"
                  aria-label="Instagram"
                >
                  <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.051.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
                  </svg>
                </a>
                <a
                  href="https://x.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center h-8 w-8 rounded-full bg-white/[0.06] border border-white/10 text-slate-300 hover:text-white hover:border-white/20 transition-colors"
                  aria-label="X"
                >
                  <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                </a>
                <a
                  href="https://facebook.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center h-8 w-8 rounded-full bg-white/[0.06] border border-white/10 text-slate-300 hover:text-blue-400 hover:border-white/20 transition-colors"
                  aria-label="Facebook"
                >
                  <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                    <path d="M9 8h-3v4h3v12h5v-12h3.642l.358-4h-4v-1.667c0-.955.192-1.333 1.115-1.333h2.885v-5h-3.808c-3.596 0-5.192 1.583-5.192 4.615v3.385z" />
                  </svg>
                </a>
              </div>
            </div>
            <p className="text-[12px] text-slate-400 leading-relaxed font-medium">
              Fresh groceries, dairy &amp; restaurant specials delivered in minutes from your local FastMinute hub.
            </p>
          </div>

          {/* App Download Buttons — Compact Side-by-Side Pill Row */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2.5 shrink-0">
            <a
              href="https://play.google.com/store/apps/details?id=com.fastkirana.app"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-2.5 px-3 py-2 rounded-xl bg-black/50 border border-white/15 hover:bg-black/70 hover:border-white/25 transition-all shadow-xs active:scale-[0.98]"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none">
                <path d="M3.609 1.814L13.793 12 3.61 22.186c-.378-.44-.61-1.037-.61-1.706V3.52c0-.669.232-1.266.61-1.706z" fill="#00C1A6"/>
                <path d="M17.18 8.613l-3.387 3.387L3.609 1.814C4.015 1.48 4.549 1.28 5.132 1.28c.556 0 1.07.183 1.486.495l10.562 6.838z" fill="#00D2FF"/>
                <path d="M17.18 15.387l-10.562 6.838c-.416.312-.93.495-1.486.495-.583 0-1.117-.2-1.523-.534L13.793 12l3.387 3.387z" fill="#FF334B"/>
                <path d="M21.22 11.233l-4.04-2.62-3.387 3.387 3.387 3.387 4.04-2.62c.732-.475 1.18-1.304 1.18-2.267 0-.963-.448-1.792-1.18-2.267z" fill="#FFBA00"/>
              </svg>
              <div className="flex flex-col text-left min-w-0">
                <span className="text-[8.5px] uppercase font-bold tracking-wider text-slate-400 leading-none">
                  Get it on
                </span>
                <span className="text-[12px] font-black text-white leading-tight mt-0.5 truncate">
                  Google Play
                </span>
              </div>
            </a>

            <div
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-slate-400 cursor-not-allowed opacity-75"
              title="iOS App Coming Soon"
            >
              <svg className="w-5 h-5 shrink-0 fill-current text-slate-400" viewBox="0 0 24 24">
                <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.42c.62-.75 1.04-1.8 0.92-2.85-.9.04-1.98.6-2.61 1.34-.55.63-.99 1.66-.86 2.69 1 .08 1.95-.49 2.55-1.18z"/>
              </svg>
              <div className="flex flex-col text-left min-w-0">
                <span className="text-[8.5px] uppercase font-bold tracking-wider text-slate-400 leading-none">
                  Coming Soon
                </span>
                <span className="text-[12px] font-black text-slate-300 leading-tight mt-0.5 truncate">
                  App Store
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Middle Row: Compact 3-Column Links + Contact Card */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-5 md:gap-8">
          {/* Shop */}
          <div>
            <h4 className="text-[10.5px] font-black mb-2.5 text-white uppercase tracking-wider">
              Shop
            </h4>
            <ul className="space-y-2 text-[12px] font-semibold text-slate-300">
              <li><Link href="/category/fruits-vegetables" prefetch={false} className="hover:text-white transition-colors">Fruits &amp; Vegetables</Link></li>
              <li><Link href="/category/dairy-breakfast" prefetch={false} className="hover:text-white transition-colors">Dairy &amp; Breakfast</Link></li>
              <li><Link href="/category/snacks-munchies" prefetch={false} className="hover:text-white transition-colors">Snacks &amp; Munchies</Link></li>
              <li><Link href="/category/beverages" prefetch={false} className="hover:text-white transition-colors">Beverages</Link></li>
            </ul>
          </div>

          {/* Account */}
          <div>
            <h4 className="text-[10.5px] font-black mb-2.5 text-white uppercase tracking-wider">
              Account
            </h4>
            <ul className="space-y-2 text-[12px] font-semibold text-slate-300">
              <li><Link href="/account?tab=orders" prefetch={false} className="hover:text-white transition-colors">My Orders</Link></li>
              <li><Link href="/account?tab=addresses" prefetch={false} className="hover:text-white transition-colors">Saved Addresses</Link></li>
              <li><Link href="/account?tab=profile" prefetch={false} className="hover:text-white transition-colors">My Profile</Link></li>
              <li><Link href="/cart" prefetch={false} className="hover:text-white transition-colors">View Cart</Link></li>
            </ul>
          </div>

          {/* Contact & Support (Full-width compact card on mobile, 2 cols on desktop) */}
          <div className="col-span-2 rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[10.5px] font-black text-white uppercase tracking-wider">
                Customer Support
              </h4>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-bold text-emerald-300">
                <Clock className="w-3 h-3" />
                {contactTimings}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px] font-semibold">
              <a
                href={`tel:${cleanTel}`}
                className="flex items-center gap-2 text-slate-200 hover:text-white transition-colors"
              >
                <Phone className="w-3.5 h-3.5 text-[#ff4d61] shrink-0" />
                <span>{formatPhone(contactPhone)}</span>
              </a>
              <a
                href={`mailto:${contactEmail}`}
                className="flex items-center gap-2 text-slate-200 hover:text-white transition-colors truncate"
              >
                <Mail className="w-3.5 h-3.5 text-[#ff4d61] shrink-0" />
                <span className="truncate">{contactEmail}</span>
              </a>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11.5px]">
              <span className="flex items-center gap-1.5 text-slate-400 font-medium min-w-0">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                <span className="truncate">{contactAddress}</span>
              </span>
              <Link
                href="/about"
                className="inline-flex items-center gap-0.5 font-extrabold text-[#ff4d61] hover:underline shrink-0"
              >
                <span>About</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* Bottom Legal & Payment Strip */}
        <div className="pt-4 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-3 text-[11px]">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-3.5 gap-y-1.5 font-semibold text-slate-400">
            <Link href="/privacy-policy" className="hover:text-white transition-colors">Privacy</Link>
            <Link href="/terms" className="hover:text-white transition-colors">Terms</Link>
            <Link href="/refund-policy" className="hover:text-white transition-colors">Refunds</Link>
            <Link href="/shipping-policy" className="hover:text-white transition-colors">Shipping</Link>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('open-cookie-settings'))
                }
              }}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Cookies
            </button>
            <Link href="/contact" className="hover:text-white transition-colors">Contact</Link>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 text-[10.5px] font-bold text-slate-400">
            <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-slate-300">UPI</span>
            <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-slate-300">Cards</span>
            <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-slate-300">COD</span>
            <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-slate-300">Wallets</span>
            <span className="hidden sm:inline">•</span>
            <span>© {new Date().getFullYear()} FastMinute • {trustedText}</span>
          </div>
        </div>
      </div>
    </footer>
  )
}
