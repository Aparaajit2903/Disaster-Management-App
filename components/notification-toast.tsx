"use client"

import { useEffect, useState } from "react"
import { CheckCircle, X } from "lucide-react"

interface NotificationToastProps {
  message: string
  visible: boolean
  onClose: () => void
}

export function NotificationToast({
  message,
  visible,
  onClose,
}: NotificationToastProps) {
  const [show, setShow] = useState(false)

  useEffect(() => {
    if (visible) {
      setShow(true)
      const timer = setTimeout(() => {
        setShow(false)
        setTimeout(onClose, 400)
      }, 4000)
      return () => clearTimeout(timer)
    }
  }, [visible, onClose])

  if (!visible && !show) return null

  return (
    <div
      className={`
        absolute left-1/2 top-4 z-[1100] -translate-x-1/2
        transition-all duration-400
        ${show ? "slide-in-top opacity-100" : "opacity-0 -translate-y-4"}
      `}
    >
      <div className="glass-panel flex items-center gap-3 rounded-2xl px-6 py-4 shadow-2xl">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-chart-2/20">
          <CheckCircle className="h-5 w-5 text-chart-2" />
        </div>
        <div>
          <p className="text-sm font-semibold text-foreground">{message}</p>
          <p className="text-xs text-muted-foreground">
            Bed allocated successfully
          </p>
        </div>
        <button
          onClick={() => {
            setShow(false)
            setTimeout(onClose, 400)
          }}
          className="ml-2 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          aria-label="Dismiss notification"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
