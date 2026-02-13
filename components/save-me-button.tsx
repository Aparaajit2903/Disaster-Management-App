"use client"

import { Siren } from "lucide-react"

interface SaveMeButtonProps {
  onClick: () => void
  disabled: boolean
  status: "idle" | "dispatching" | "en-route" | "transporting" | "complete"
}

const STATUS_TEXT: Record<SaveMeButtonProps["status"], string> = {
  idle: "SAVE ME",
  dispatching: "DISPATCHING...",
  "en-route": "AMBULANCE EN ROUTE",
  transporting: "TRANSPORTING...",
  complete: "RESCUED!",
}

export function SaveMeButton({ onClick, disabled, status }: SaveMeButtonProps) {
  const isActive = status !== "idle" && status !== "complete"

  return (
    <div className="absolute bottom-8 left-1/2 z-[1000] -translate-x-1/2">
      <button
        onClick={onClick}
        disabled={disabled}
        className={`
          save-me-pulse group relative flex items-center gap-3 rounded-full px-8 py-4 
          text-lg font-bold tracking-wide shadow-2xl transition-all duration-300
          ${
            status === "complete"
              ? "bg-chart-2 text-background"
              : isActive
                ? "cursor-wait bg-chart-4 text-background"
                : "bg-accent text-accent-foreground hover:scale-105 active:scale-95"
          }
          ${disabled && status === "idle" ? "cursor-not-allowed opacity-50" : ""}
        `}
        style={
          status === "complete" || isActive
            ? { animation: "none" }
            : undefined
        }
        aria-label={STATUS_TEXT[status]}
      >
        <Siren
          className={`h-6 w-6 ${isActive ? "animate-pulse" : ""}`}
        />
        <span>{STATUS_TEXT[status]}</span>

        {isActive && (
          <span className="absolute -right-1 -top-1 flex h-4 w-4">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-chart-4 opacity-75" />
            <span className="relative inline-flex h-4 w-4 rounded-full bg-chart-4" />
          </span>
        )}
      </button>
    </div>
  )
}
