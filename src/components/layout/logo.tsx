import React from 'react'
import { cn } from '@/lib/utils'

interface LogoProps {
  className?: string
  showText?: boolean
  lightMode?: boolean
  simple?: boolean
}

function BrandAppIcon({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative h-9 w-9 shrink-0 overflow-hidden rounded-[10px] bg-[#E20A22] shadow-[0_2px_8px_rgba(226,10,34,0.28)] ring-1 ring-black/5 dark:ring-white/10',
        className
      )}
    >
      <img
        src="/brand/fastminute_app_logo.jpg"
        alt="FastMinute"
        className="h-full w-full object-cover scale-[1.08]"
        draggable={false}
      />
    </div>
  )
}

export function Logo({ className = '', showText = true, lightMode = false, simple = false }: LogoProps) {
  if (simple) {
    return <BrandAppIcon className={className} />
  }

  return (
    <div className={cn('flex items-center gap-2.5 select-none', className)}>
      <BrandAppIcon className="h-9 w-9" />

      {/* Text Branding */}
      {showText && (
        <div className="flex flex-col text-left leading-none">
          <span className="text-xl font-black tracking-tight select-none">
            <span className="text-[#e20a22]">Fast</span>
            <span className={cn('dark:text-zinc-200', lightMode ? 'text-white/95' : 'text-[#7c0617]')}>
              Minute
            </span>
          </span>
          <div className="flex items-center mt-0.5">
            {/* Clean green delivery bag with speed lines */}
            <svg
              viewBox="0 0 60 50"
              className="h-3 w-auto shrink-0 mr-1"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <line x1="4" y1="23" x2="22" y2="23" stroke="#00b140" strokeWidth="3.2" strokeLinecap="round" />
              <line x1="1" y1="29" x2="19" y2="29" stroke="#00b140" strokeWidth="3.2" strokeLinecap="round" />
              <line x1="6" y1="35" x2="21" y2="35" stroke="#00b140" strokeWidth="3.2" strokeLinecap="round" />
              <path
                d="M36 18 C36 13.5 38.5 11 42 11 C45.5 11 48 13.5 48 18"
                stroke="#00b140"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                d="M31 18 H53 L54.5 41 C54.5 42.5 53 44 51.5 44 H32.5 C31 44 29.5 42.5 29.5 41 L31 18 Z"
                fill="#00b140"
              />
            </svg>
            <span
              className={cn(
                'text-[9px] font-black tracking-widest uppercase',
                lightMode ? 'text-gray-300' : 'text-[#00b140] dark:text-emerald-400'
              )}
            >
              Delivery App
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
