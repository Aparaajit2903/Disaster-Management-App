"use client"

import { Navigation, Clock, Gauge, MapPin, Building2, Truck } from "lucide-react"
import type { LatLng } from "@/lib/simulation-data"

export type TrackingPhase = "idle" | "dispatching" | "en-route" | "pickup" | "transporting" | "complete"

export interface TrackingData {
  phase: TrackingPhase
  ambulanceLabel: string | null
  ambulancePosition: LatLng | null
  destinationName: string | null
  distanceRemaining: number // km
  etaSeconds: number
  progress: number // 0–100
  speed: number // km/h
}

export function LiveTracker({ data }: { data: TrackingData }) {
  if (data.phase === "idle") return null

  const phaseConfig: Record<
    Exclude<TrackingPhase, "idle">,
    { label: string; sublabel: string; color: string; icon: React.ReactNode }
  > = {
    dispatching: {
      label: "Finding your ambulance",
      sublabel: "Scanning nearby units...",
      color: "hsl(38 92% 50%)",
      icon: <Truck className="h-5 w-5" />,
    },
    "en-route": {
      label: `${data.ambulanceLabel ?? "Ambulance"} is on the way`,
      sublabel: "Heading to your location",
      color: "hsl(38 92% 50%)",
      icon: <Navigation className="h-5 w-5" />,
    },
    pickup: {
      label: "Ambulance has arrived",
      sublabel: "Boarding patient...",
      color: "hsl(199 89% 48%)",
      icon: <MapPin className="h-5 w-5" />,
    },
    transporting: {
      label: `Heading to ${data.destinationName ?? "hospital"}`,
      sublabel: "Transporting to emergency care",
      color: "hsl(142 71% 45%)",
      icon: <Building2 className="h-5 w-5" />,
    },
    complete: {
      label: "Patient delivered safely",
      sublabel: "Bed allocated successfully",
      color: "hsl(142 71% 45%)",
      icon: <Building2 className="h-5 w-5" />,
    },
  }

  const config = phaseConfig[data.phase]

  const formatETA = (seconds: number) => {
    if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`
    const mins = Math.floor(seconds / 60)
    const secs = Math.round(seconds % 60)
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
  }

  const formatDistance = (km: number) => {
    if (km < 1) return `${Math.round(km * 1000)}m`
    return `${km.toFixed(1)}km`
  }

  const isMoving = data.phase === "en-route" || data.phase === "transporting"

  return (
    <div className="absolute bottom-6 left-4 right-4 z-[1000] mx-auto max-w-md tracker-slide-up">
      <div className="glass-panel overflow-hidden rounded-2xl shadow-2xl">
        {/* Progress bar at the very top */}
        <div className="h-1 w-full bg-secondary">
          <div
            className="h-full transition-all duration-300 ease-out"
            style={{
              width: `${data.progress}%`,
              backgroundColor: config.color,
            }}
          />
        </div>

        {/* Header row */}
        <div className="flex items-center gap-3 px-4 pt-4 pb-2">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: `${config.color}20`, color: config.color }}
          >
            {config.icon}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">
              {config.label}
            </p>
            <p className="text-xs text-muted-foreground">{config.sublabel}</p>
          </div>
          {isMoving && (
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-2.5 w-2.5">
                <span
                  className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
                  style={{ backgroundColor: config.color }}
                />
                <span
                  className="relative inline-flex h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: config.color }}
                />
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Live
              </span>
            </div>
          )}
        </div>

        {/* Stats row - only show when moving */}
        {isMoving && (
          <div className="grid grid-cols-3 gap-2 px-4 pb-4 pt-2">
            <div className="flex flex-col items-center rounded-xl bg-secondary/50 px-2 py-2.5">
              <div className="flex items-center gap-1 text-muted-foreground">
                <Clock className="h-3 w-3" />
                <span className="text-[10px] uppercase tracking-wider">ETA</span>
              </div>
              <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                {formatETA(data.etaSeconds)}
              </p>
            </div>
            <div className="flex flex-col items-center rounded-xl bg-secondary/50 px-2 py-2.5">
              <div className="flex items-center gap-1 text-muted-foreground">
                <MapPin className="h-3 w-3" />
                <span className="text-[10px] uppercase tracking-wider">Dist</span>
              </div>
              <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                {formatDistance(data.distanceRemaining)}
              </p>
            </div>
            <div className="flex flex-col items-center rounded-xl bg-secondary/50 px-2 py-2.5">
              <div className="flex items-center gap-1 text-muted-foreground">
                <Gauge className="h-3 w-3" />
                <span className="text-[10px] uppercase tracking-wider">Speed</span>
              </div>
              <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                {Math.round(data.speed)}
                <span className="text-[10px] font-normal text-muted-foreground"> km/h</span>
              </p>
            </div>
          </div>
        )}

        {/* Pickup / Complete phase compact view */}
        {(data.phase === "pickup" || data.phase === "complete" || data.phase === "dispatching") && (
          <div className="px-4 pb-4 pt-1">
            <div className="flex items-center gap-2 rounded-xl bg-secondary/50 px-3 py-2">
              <div
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: config.color }}
              />
              <p className="text-xs text-muted-foreground">
                {data.phase === "dispatching" && "Calculating optimal route..."}
                {data.phase === "pickup" && "Patient boarding in progress"}
                {data.phase === "complete" && "Rescue mission complete"}
              </p>
            </div>
          </div>
        )}

        {/* Journey timeline dots */}
        {isMoving && (
          <div className="flex items-center justify-center gap-1 pb-3">
            {Array.from({ length: 5 }).map((_, i) => {
              const dotProgress = (i + 1) * 20
              const filled = data.progress >= dotProgress
              return (
                <div
                  key={i}
                  className="h-1.5 rounded-full transition-all duration-300"
                  style={{
                    width: filled ? "16px" : "6px",
                    backgroundColor: filled ? config.color : "hsl(220 14% 18%)",
                  }}
                />
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
