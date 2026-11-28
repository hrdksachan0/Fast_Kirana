import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ['10.60.50.111', 'localhost:3000'],
  poweredByHeader: false,
  compress: true,
  reactStrictMode: true,
  output: 'standalone',
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production' ? { exclude: ['error', 'warn'] } : false,
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns', 'framer-motion', '@base-ui/react', 'sonner', 'clsx', 'tailwind-merge'],
    staleTimes: {
      dynamic: 30,
      static: 300,
    },
  },
  images: {
    unoptimized: true,
    minimumCacheTTL: 2592000,
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
      {
        protocol: 'https',
        hostname: 'bberzasmxwioxjynbuaf.supabase.co',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'www.fastkirana.in',
      },
      {
        protocol: 'https',
        hostname: 'www.fastminute.in',
      },
      {
        protocol: 'https',
        hostname: 'fastminute.in',
      },
    ],
  },
  async redirects() {
    return [
      {
        source: '/((?!api/|\\.well-known/).*)',
        has: [
          {
            type: 'host',
            value: 'fast-kirana-gtm.vercel.app',
          },
        ],
        destination: 'https://www.fastkirana.in/:path*',
        permanent: true,
      },
      {
        source: '/((?!api/|\\.well-known/).*)',
        has: [
          {
            type: 'host',
            value: 'fastkirana.in',
          },
        ],
        destination: 'https://www.fastkirana.in/:path*',
        permanent: true,
      },
      // Policy Aliases & Typo Redirections
      {
        source: '/orders',
        destination: '/account',
        permanent: false,
      },
      {
        source: '/shipping_policy',
        destination: '/shipping-policy',
        permanent: true,
      },
      {
        source: '/privacy_policy',
        destination: '/privacy-policy',
        permanent: true,
      },
      {
        source: '/refund_policy',
        destination: '/refund-policy',
        permanent: true,
      },
      {
        source: '/terms-of-service',
        destination: '/terms',
        permanent: true,
      },
      {
        source: '/terms_of_service',
        destination: '/terms',
        permanent: true,
      },
      {
        source: '/terms-and-conditions',
        destination: '/terms',
        permanent: true,
      },
      {
        source: '/terms_and_conditions',
        destination: '/terms',
        permanent: true,
      },
      {
        source: '/bio',
        destination: '/app',
        permanent: false,
      },
      {
        source: '/install',
        destination: '/app',
        permanent: false,
      },
    ];
  },
  async rewrites() {
    const apiDest = process.env.NEXT_PUBLIC_FASTAPI_URL || process.env.NEXT_PUBLIC_API_URL || 'https://api.fastminute.in';
    const useFastApiProxy = process.env.USE_FASTAPI_PROXY !== 'false';

    const fastApiRewrites = [
      // Auth Refresh -> Railway FastAPI
      {
        source: '/api/auth/refresh',
        destination: `${apiDest}/api/auth/refresh`,
      },
      // Health Check -> Railway FastAPI
      {
        source: '/api/health',
        destination: `${apiDest}/health`,
      },
      // Core High-Traffic Customer & Store APIs -> Railway FastAPI
      {
        source: '/api/campaign-bento',
        destination: `${apiDest}/api/campaign-bento`,
      },
      {
        source: '/api/products/:path*',
        destination: `${apiDest}/api/products/:path*`,
      },
      {
        source: '/api/products',
        destination: `${apiDest}/api/products`,
      },
      {
        source: '/api/categories/:path*',
        destination: `${apiDest}/api/categories/:path*`,
      },
      {
        source: '/api/categories',
        destination: `${apiDest}/api/categories`,
      },
      {
        source: '/api/restaurants/:path*',
        destination: `${apiDest}/api/restaurants/:path*`,
      },
      {
        source: '/api/restaurants',
        destination: `${apiDest}/api/restaurants`,
      },
      {
        source: '/api/cafe/:path*',
        destination: `${apiDest}/api/cafe/:path*`,
      },
      {
        source: '/api/coupons/:path*',
        destination: `${apiDest}/api/coupons/:path*`,
      },
      {
        source: '/api/coupons',
        destination: `${apiDest}/api/coupons`,
      },
      // Store Hubs, Store Status & Location Geofencing -> FastAPI
      {
        source: '/api/stores/:path*',
        destination: `${apiDest}/api/stores/:path*`,
      },
      {
        source: '/api/stores',
        destination: `${apiDest}/api/stores`,
      },
      {
        source: '/api/store-status',
        destination: `${apiDest}/api/store-status`,
      },
      {
        source: '/api/delivery-check',
        destination: `${apiDest}/api/delivery-check`,
      },
      {
        source: '/api/location/:path*',
        destination: `${apiDest}/api/location/:path*`,
      },
      // Core Customer Orders, Status, Tracking & COD -> FastAPI
      {
        source: '/api/orders/:path*',
        destination: `${apiDest}/api/orders/:path*`,
      },
      {
        source: '/api/orders',
        destination: `${apiDest}/api/orders`,
      },
      // Customer Cart, Addresses, Wishlist, Wallet, Referral & Uploads -> FastAPI
      {
        source: '/api/addresses/:path*',
        destination: `${apiDest}/api/addresses/:path*`,
      },
      {
        source: '/api/addresses',
        destination: `${apiDest}/api/addresses`,
      },
      {
        source: '/api/cart/:path*',
        destination: `${apiDest}/api/cart/:path*`,
      },
      {
        source: '/api/cart',
        destination: `${apiDest}/api/cart`,
      },
      {
        source: '/api/wallet/:path*',
        destination: `${apiDest}/api/wallet/:path*`,
      },
      {
        source: '/api/wallet',
        destination: `${apiDest}/api/wallet`,
      },
      {
        source: '/api/referral/:path*',
        destination: `${apiDest}/api/referral/:path*`,
      },
      {
        source: '/api/referral',
        destination: `${apiDest}/api/referral`,
      },
      {
        source: '/api/upload/:path*',
        destination: `${apiDest}/api/upload/:path*`,
      },
      {
        source: '/api/upload',
        destination: `${apiDest}/api/upload`,
      },
      {
        source: '/api/homepage-campaign',
        destination: `${apiDest}/api/homepage-campaign`,
      },
      {
        source: '/api/home-layout',
        destination: `${apiDest}/api/home-layout`,
      },
      {
        source: '/api/gifting-store',
        destination: `${apiDest}/api/gifting-store`,
      },
      {
        source: '/api/store-settings/:path*',
        destination: `${apiDest}/api/store-settings/:path*`,
      },
      {
        source: '/api/banners/:path*',
        destination: `${apiDest}/api/banners/:path*`,
      },
      {
        source: '/api/banners',
        destination: `${apiDest}/api/banners`,
      },
      {
        source: '/api/vendors/:path*',
        destination: `${apiDest}/api/vendors/:path*`,
      },
      {
        source: '/api/picker/:path*',
        destination: `${apiDest}/api/picker/:path*`,
      },
      {
        source: '/api/delivery/:path*',
        destination: `${apiDest}/api/delivery/:path*`,
      },
      {
        source: '/api/profile/:path*',
        destination: `${apiDest}/api/profile/:path*`,
      },
      {
        source: '/api/profile',
        destination: `${apiDest}/api/profile`,
      },
      {
        source: '/api/fcm/:path*',
        destination: `${apiDest}/api/fcm/:path*`,
      },
      {
        source: '/api/admin/rider-cash/:path*',
        destination: `${apiDest}/api/admin/rider-cash/:path*`,
      },
      {
        source: '/api/admin/rider-cash',
        destination: `${apiDest}/api/admin/rider-cash`,
      },
      // Admin Analytics & Reports -> 100% FastAPI Backend Cutover
      {
        source: '/api/admin/reports/:path*',
        destination: `${apiDest}/api/admin/reports/:path*`,
      },
      {
        source: '/api/admin/reports',
        destination: `${apiDest}/api/admin/reports`,
      },
      {
        source: '/api/admin/restaurant-sales/:path*',
        destination: `${apiDest}/api/admin/restaurant-sales/:path*`,
      },
      {
        source: '/api/admin/restaurant-sales',
        destination: `${apiDest}/api/admin/restaurant-sales`,
      },
      {
        source: '/api/admin/payouts/:path*',
        destination: `${apiDest}/api/admin/payouts/:path*`,
      },
      {
        source: '/api/admin/payouts',
        destination: `${apiDest}/api/admin/payouts`,
      },
      {
        source: '/api/admin/forecast/:path*',
        destination: `${apiDest}/api/admin/forecast/:path*`,
      },
      {
        source: '/api/admin/forecast',
        destination: `${apiDest}/api/admin/forecast`,
      },
      {
        source: '/api/admin/inward/:path*',
        destination: `${apiDest}/api/admin/inward/:path*`,
      },
      {
        source: '/api/admin/inward',
        destination: `${apiDest}/api/admin/inward`,
      },
      {
        source: '/api/admin/live-carts/:path*',
        destination: `${apiDest}/api/admin/live-carts/:path*`,
      },
      {
        source: '/api/admin/live-carts',
        destination: `${apiDest}/api/admin/live-carts`,
      },
      {
        source: '/api/admin/alerts/:path*',
        destination: `${apiDest}/api/admin/alerts/:path*`,
      },
      {
        source: '/api/admin/alerts',
        destination: `${apiDest}/api/admin/alerts`,
      },
      {
        source: '/api/admin/reviews/:path*',
        destination: `${apiDest}/api/admin/reviews/:path*`,
      },
      {
        source: '/api/admin/reviews',
        destination: `${apiDest}/api/admin/reviews`,
      },
      // Campaign, push notifications, and home-layout editing use local verified NextAuth routes. Other admin APIs use FastAPI.
      {
        source: '/api/admin/:path((?!(?:campaign|push-notifications|home-layout)(?:/|$)).*)',
        destination: `${apiDest}/api/admin/:path`,
      },
      {
        source: '/api/admin',
        destination: `${apiDest}/api/admin`,
      },
      // Online Payment Gateways -> FastAPI
      {
        source: '/api/payment/initiate',
        destination: `${apiDest}/api/payment/initiate`,
      },
      {
        source: '/api/payment/active-gateway',
        destination: `${apiDest}/api/payment/active-gateway`,
      },
      {
        source: '/api/payment/cashfree/:path*',
        destination: `${apiDest}/api/payment/cashfree/:path*`,
      },
      {
        source: '/api/payments/cashfree/:path*',
        destination: `${apiDest}/api/payments/cashfree/:path*`,
      },
      {
        source: '/api/payment/razorpay/:path*',
        destination: `${apiDest}/api/payment/razorpay/:path*`,
      },
      {
        source: '/api/payments/razorpay/:path*',
        destination: `${apiDest}/api/payments/razorpay/:path*`,
      },
      {
        source: '/api/payment/paytm/:path*',
        destination: `${apiDest}/api/payment/paytm/:path*`,
      },
      {
        source: '/api/payments/paytm/:path*',
        destination: `${apiDest}/api/payments/paytm/:path*`,
      },
      // Restaurant Dashboard, Reports & KOT Kitchen -> FastAPI
      {
        source: '/api/restaurant-dashboard/:path*',
        destination: `${apiDest}/api/restaurant-dashboard/:path*`,
      },
      {
        source: '/api/restaurant-dashboard',
        destination: `${apiDest}/api/restaurant-dashboard`,
      },
      {
        source: '/api/restaurant-report/:path*',
        destination: `${apiDest}/api/restaurant-report/:path*`,
      },
      {
        source: '/api/restaurant-report',
        destination: `${apiDest}/api/restaurant-report`,
      },
      {
        source: '/api/restaurant/:path*',
        destination: `${apiDest}/api/restaurant/:path*`,
      },
      {
        source: '/api/restaurant',
        destination: `${apiDest}/api/restaurant`,
      },
      {
        source: '/api/kot-broadcast/:path*',
        destination: `${apiDest}/api/kot-broadcast/:path*`,
      },
      {
        source: '/api/kot-broadcast',
        destination: `${apiDest}/api/kot-broadcast`,
      },
      // Settings, Search, Upload, Push, SuperAdmin & Cron -> FastAPI
      {
        source: '/api/public/settings/:path*',
        destination: `${apiDest}/api/settings/:path*`,
      },
      {
        source: '/api/public/settings',
        destination: `${apiDest}/api/settings`,
      },
      {
        source: '/api/settings/:path*',
        destination: `${apiDest}/api/settings/:path*`,
      },
      {
        source: '/api/settings',
        destination: `${apiDest}/api/settings`,
      },
      {
        source: '/api/search/:path*',
        destination: `${apiDest}/api/search/:path*`,
      },
      {
        source: '/api/search',
        destination: `${apiDest}/api/search`,
      },
      {
        source: '/api/push/:path*',
        destination: `${apiDest}/api/push/:path*`,
      },
      {
        source: '/api/push',
        destination: `${apiDest}/api/push`,
      },
      {
        source: '/api/superadmin/:path*',
        destination: `${apiDest}/api/superadmin/:path*`,
      },
      {
        source: '/api/superadmin',
        destination: `${apiDest}/api/superadmin`,
      },
      // SSE Realtime Updates -> FastAPI
      {
        source: '/api/sse/:path*',
        destination: `${apiDest}/api/sse/:path*`,
      },
      {
        source: '/api/sse',
        destination: `${apiDest}/api/sse`,
      },
      // Geocoding & Diagnostics -> FastAPI (telemetry stays on Next.js so vercel logs captures full stack traces)
      {
        source: '/api/geocode/:path*',
        destination: `${apiDest}/api/geocode/:path*`,
      },
      {
        source: '/api/geocode',
        destination: `${apiDest}/api/geocode`,
      },
      {
        source: '/api/diagnostics',
        destination: `${apiDest}/api/diagnostics`,
      },
      {
        source: '/api/cron/:path*',
        destination: `${apiDest}/api/cron/:path*`,
      },
      {
        source: '/api/cron',
        destination: `${apiDest}/api/cron`,
      },
    ];

    return {
      beforeFiles: [
        // Python AI microservices & WebSockets
        {
          source: '/api/python/:path*',
          destination: `${apiDest}/:path*`,
        },
        // Legacy Category Image Aliases -> High-Performance WebP
        { source: '/fruits-vegetables.png', destination: '/fruits_vegetables_category.webp' },
        { source: '/dairy-bread-eggs.png', destination: '/dairy_breakfast_category.webp' },
        { source: '/snacks-munchies.png', destination: '/snacks_munchies_category.webp' },
        { source: '/beverages.png', destination: '/beverages_category.webp' },
        { source: '/ice-cream.png', destination: '/ice_cream_category.webp' },
        { source: '/kitchen-needs.png', destination: '/atta_rice_dal_category.webp' },
        { source: '/packaged-foods.png', destination: '/snacks_munchies_category.webp' },
        { source: '/personal-care.png', destination: '/personal_care_category.webp' },
        { source: '/home-cleaning.png', destination: '/household_category.webp' },
        { source: '/bakery.png', destination: '/bakery_biscuits_category.webp' },
        { source: '/restaurant-food.png', destination: '/cafe_category.webp' },
        { source: '/healthy-foods.png', destination: '/fruits_vegetables_category.webp' },
        { source: '/chocolates.png', destination: '/bakery_biscuits_category.webp' },
        ...(useFastApiProxy ? fastApiRewrites : []),
      ],
      afterFiles: [],
      fallback: useFastApiProxy ? [] : fastApiRewrites,
    };
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https: wss:; frame-src 'self' https:;" },
        ]
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Credentials", value: "true" },
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET,DELETE,PATCH,POST,PUT,OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization" },
        ]
      },
      // Vercel Edge CDN Caching for Public Catalog APIs (Eliminates Fast Origin Transfer)
      {
        source: "/api/products",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=15, stale-while-revalidate=60" },
          { key: "CDN-Cache-Control", value: "public, s-maxage=15, stale-while-revalidate=60" },
          { key: "Vercel-CDN-Cache-Control", value: "public, s-maxage=15, stale-while-revalidate=60" },
        ]
      },
      {
        source: "/api/products/:path*",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=15, stale-while-revalidate=60" },
          { key: "CDN-Cache-Control", value: "public, s-maxage=15, stale-while-revalidate=60" },
          { key: "Vercel-CDN-Cache-Control", value: "public, s-maxage=15, stale-while-revalidate=60" },
        ]
      },
      {
        source: "/api/categories",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
          { key: "CDN-Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
          { key: "Vercel-CDN-Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
        ]
      },
      {
        source: "/api/categories/:path*",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=300, stale-while-revalidate=86400" },
          { key: "CDN-Cache-Control", value: "public, s-maxage=300, stale-while-revalidate=86400" },
          { key: "Vercel-CDN-Cache-Control", value: "public, s-maxage=300, stale-while-revalidate=86400" },
        ]
      },
      {
        source: "/api/banners",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
          { key: "CDN-Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
          { key: "Vercel-CDN-Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
        ]
      },
      {
        source: "/api/restaurants",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
          { key: "CDN-Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
          { key: "Vercel-CDN-Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
        ]
      },
      {
        source: "/api/restaurants/:path*",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
          { key: "CDN-Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
          { key: "Vercel-CDN-Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
        ]
      },
      {
        source: "/api/stores/:path*",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
          { key: "CDN-Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
          { key: "Vercel-CDN-Cache-Control", value: "public, s-maxage=600, stale-while-revalidate=86400" },
        ]
      },
      {
        source: "/api/settings",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=5, stale-while-revalidate=15" },
        ]
      },
      {
        source: "/(images|icons|fonts)/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ]
      },
      {
        source: "/:file((?!api/).*\\.(?:png|jpg|jpeg|webp|svg|gif|ico|avif|woff2|woff|ttf|mp3))",
        headers: [
          { key: "Cache-Control", value: "public, max-age=2592000, immutable" },
          { key: "CDN-Cache-Control", value: "public, max-age=2592000, immutable" },
          { key: "Cloudflare-CDN-Cache-Control", value: "public, max-age=2592000, immutable" },
        ]
      },
      {
        source: "/favicon.ico",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ]
      }
    ];
  }
};

export default nextConfig;
