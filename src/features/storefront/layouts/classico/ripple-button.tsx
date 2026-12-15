// Adapted from Magic UI ripple-button.tsx, MIT. See docs/third-party/magic-ui-LICENSE.md.
"use client"

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react"

import "./controls.css"
const cn = (...values: (string | undefined)[]) => values.filter(Boolean).join(" ")

interface RippleButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  rippleColor?: string
  duration?: string
}

type RippleItem = {
  x: number
  y: number
  size: number
  key: number
}

function ButtonRipple({
  ripple,
  duration,
  rippleColor,
  onDone,
}: {
  ripple: RippleItem
  duration: string
  rippleColor: string
  onDone: (key: number) => void
}) {
  useEffect(() => {
    const timeout = setTimeout(
      () => {
        onDone(ripple.key)
      },
      parseInt(duration, 10)
    )

    return () => {
      clearTimeout(timeout)
    }
  }, [duration, onDone, ripple.key])

  return (
    <span
      aria-hidden="true"
      className="km-ripple" data-ripple-owner="classico" data-ripple-part="wave"
      style={
        {
          width: `${ripple.size}px`,
          height: `${ripple.size}px`,
          top: `${ripple.y}px`,
          left: `${ripple.x}px`,
          backgroundColor: rippleColor,
          transform: `scale(0)`,
          "--duration": duration,
        } as React.CSSProperties
      }
    />
  )
}

export const RippleButton = React.forwardRef<
  HTMLButtonElement,
  RippleButtonProps
>(
  (
    {
      className,
      children,
      rippleColor = "#ffffff",
      duration = "280ms",
      onClick,
      ...props
    },
    ref
  ) => {
    const durationMs = Math.min(400, Math.max(80, /^\d+(?:\.\d+)?ms$/.test(duration) ? Number.parseFloat(duration) : 280))
    const boundedDuration = durationMs + "ms"
    const [buttonRipples, setButtonRipples] = useState<Array<RippleItem>>([])
    const nextKeyRef = useRef(0)

    const removeRipple = useCallback((key: number) => {
      setButtonRipples((prevRipples) =>
        prevRipples.filter((ripple) => ripple.key !== key)
      )
    }, [])

    const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
      createRipple(event)
      onClick?.(event)
    }

    const createRipple = (event: MouseEvent<HTMLButtonElement>) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
      const button = event.currentTarget
      const rect = button.getBoundingClientRect()
      const size = Math.hypot(rect.width, rect.height)*2
      const x = (event.detail ? event.clientX - rect.left : rect.width / 2) - size / 2
      const y = (event.detail ? event.clientY - rect.top : rect.height / 2) - size / 2

      nextKeyRef.current += 1
      const newRipple = { x, y, size, key: nextKeyRef.current }
      setButtonRipples((prevRipples) => [...prevRipples.slice(-2), newRipple])
    }

    return (
      <button
        data-ripple-owner="classico" data-ripple-part="button" className={cn(
          "km-ripple-button",
          className
        )}
        onClick={handleClick}
        ref={ref}
        {...props}
      >
        <span className="km-button-content" data-ripple-owner="classico" data-ripple-part="content">{children}</span>
        <span aria-hidden="true" className="km-ripple-layer" data-ripple-owner="classico" data-ripple-part="layer">
          {buttonRipples.map((ripple) => (
            <ButtonRipple
              key={ripple.key}
              duration={boundedDuration}
              onDone={removeRipple}
              ripple={ripple}
              rippleColor={rippleColor}
            />
          ))}
        </span>
      </button>
    )
  }
)

RippleButton.displayName = "RippleButton"
