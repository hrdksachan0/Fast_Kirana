'use client'

import { useRef, useState, useCallback, ReactNode } from 'react'
import { triggerHaptic } from '@/lib/haptic'

interface UseSwipeBackOptions {
  enabled?: boolean
  onBack: () => void
  threshold?: number
}

export function useSwipeBack({ enabled = true, onBack, threshold = 85 }: UseSwipeBackOptions) {
  const startRef = useRef<{ x: number; y: number; time: number; eligible: boolean } | null>(null)
  const [offsetX, setOffsetX] = useState(0)
  const [isSwiping, setIsSwiping] = useState(false)

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (!enabled || e.touches.length !== 1) return
      if (typeof window !== 'undefined' && window.innerWidth >= 768) return

      const touch = e.touches[0]
      const target = e.target as HTMLElement | null
      // Ignore swipes starting inside horizontal carousels or inputs
      if (
        target &&
        (target.closest('.overflow-x-auto') ||
          target.closest('.overflow-x-scroll') ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        startRef.current = null
        return
      }

      startRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        time: Date.now(),
        eligible: touch.clientX <= 56,
      }
      setIsSwiping(false)
    },
    [enabled]
  )

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!enabled || !startRef.current || e.touches.length !== 1) return
      const touch = e.touches[0]
      const dx = touch.clientX - startRef.current.x
      const dy = touch.clientY - startRef.current.y

      // Cancel if vertical scroll dominates before horizontal lock
      if (!isSwiping) {
        if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
          startRef.current = null
          setOffsetX(0)
          return
        }
        // Lock horizontal swipe right if started near left edge or clear right swipe
        if (dx > 16 && Math.abs(dx) > Math.abs(dy) * 1.4 && (startRef.current.eligible || dx > 28)) {
          setIsSwiping(true)
        }
      }

      if (isSwiping || (dx > 16 && Math.abs(dx) > Math.abs(dy) * 1.4 && startRef.current.eligible)) {
        setOffsetX(Math.max(0, Math.min(dx, 260)))
      }
    },
    [enabled, isSwiping]
  )

  const onTouchEnd = useCallback(() => {
    if (!startRef.current) return
    const elapsed = Math.max(1, Date.now() - startRef.current.time)
    const velocity = offsetX / elapsed

    if (offsetX >= threshold || (offsetX >= 45 && velocity > 0.45)) {
      triggerHaptic('light')
      setOffsetX(0)
      setIsSwiping(false)
      startRef.current = null
      onBack()
      return
    }

    startRef.current = null
    setIsSwiping(false)
    setOffsetX(0)
  }, [offsetX, threshold, onBack])

  return {
    offsetX,
    isSwiping,
    swipeHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel: onTouchEnd,
    },
    swipeStyle:
      offsetX > 0
        ? ({
            transform: `translate3d(${offsetX}px, 0, 0)`,
            transition: isSwiping ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          } as React.CSSProperties)
        : ({
            transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          } as React.CSSProperties),
  }
}

export function SwipeBackWrapper({
  children,
  onBack,
  className,
}: {
  children: ReactNode
  onBack: () => void
  className?: string
}) {
  const { swipeHandlers, swipeStyle } = useSwipeBack({ onBack })

  return (
    <div {...swipeHandlers} style={swipeStyle} className={className}>
      {children}
    </div>
  )
}
