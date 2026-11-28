'use client'

import { cn } from '@/lib/utils'

interface BlinkitBatteryMeterProps {
  stock: number
  className?: string
}

/**
 * Compact icon-only Blinkit-style stock battery meter (Matches Flutter BlinkitBatteryMeter).
 * - stock === 1 -> Red (1 bar)
 * - stock === 2 -> Amber (2 bars)
 * - stock === 3 -> Blinkit Green (3 bars)
 * Returns null when stock <= 0 or stock > 3.
 */
export function BlinkitBatteryMeter({ stock, className }: BlinkitBatteryMeterProps) {
  if (stock <= 0 || stock > 3) return null

  const config =
    stock === 1
      ? {
          filledBars: 1,
          color: '#EF4444',
          bg: 'bg-[#FEF2F2]/95 dark:bg-red-950/90',
          border: 'border-[#FECACA] dark:border-red-800/80',
          shadow: 'shadow-[0_1.5px_4px_rgba(239,68,68,0.18)]',
          label: 'Only 1 left',
        }
      : stock === 2
      ? {
          filledBars: 2,
          color: '#F59E0B',
          bg: 'bg-[#FFFBEB]/95 dark:bg-amber-950/90',
          border: 'border-[#FDE68A] dark:border-amber-800/80',
          shadow: 'shadow-[0_1.5px_4px_rgba(245,158,11,0.18)]',
          label: 'Only 2 left',
        }
      : {
          filledBars: 3,
          color: '#318616',
          bg: 'bg-[#F0FDF4]/95 dark:bg-emerald-950/90',
          border: 'border-[#BBF7D0] dark:border-emerald-800/80',
          shadow: 'shadow-[0_1.5px_4px_rgba(49,134,22,0.18)]',
          label: 'Only 3 left',
        }

  return (
    <div
      title={config.label}
      aria-label={config.label}
      className={cn(
        "inline-flex items-center px-1.5 py-[3px] rounded-[5.5px] border pointer-events-none select-none",
        config.bg,
        config.border,
        config.shadow,
        className
      )}
    >
      {/* Battery shell with 3 discrete bars */}
      <div
        className="w-[16px] h-[9px] rounded-[2.2px] p-[1.1px] flex items-stretch gap-[0.9px]"
        style={{ border: `1px solid ${config.color}` }}
      >
        {[0, 1, 2].map((idx) => {
          const isLit = idx < config.filledBars
          return (
            <span
              key={idx}
              className="flex-1 rounded-[0.8px]"
              style={{
                backgroundColor: isLit ? config.color : `${config.color}24`,
              }}
            />
          )
        })}
      </div>
      {/* Positive tip */}
      <span
        className="w-[1.5px] h-[4px] ml-[0.6px] rounded-r-[1px]"
        style={{ backgroundColor: config.color }}
      />
    </div>
  )
}
