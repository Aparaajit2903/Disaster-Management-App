"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"
import {
  type Ambulance,
  type Hospital,
  type LatLng,
  DEFAULT_CENTER,
  INITIAL_AMBULANCES,
  INITIAL_HOSPITALS,
  findNearestAmbulance,
  findNearestHospital,
  interpolatePositions,
} from "@/lib/simulation-data"
import { StatsPanel } from "@/components/stats-panel"
import { SaveMeButton } from "@/components/save-me-button"
import { NotificationToast } from "@/components/notification-toast"
import { MapPin, Navigation } from "lucide-react"

// Dynamically import the map to avoid SSR issues with Leaflet
const DispatchMap = dynamic(
  () => import("@/components/dispatch-map").then((m) => m.DispatchMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Loading map...</p>
        </div>
      </div>
    ),
  }
)

type DispatchStatus = "idle" | "dispatching" | "en-route" | "transporting" | "complete"

const ANIMATION_STEP_MS = 40
const STEPS_TO_USER = 80
const STEPS_TO_HOSPITAL = 100

export function DispatchController() {
  const [userPosition, setUserPosition] = useState<LatLng | null>(null)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [hospitals, setHospitals] = useState<Hospital[]>(INITIAL_HOSPITALS)
  const [ambulances, setAmbulances] = useState<Ambulance[]>(INITIAL_AMBULANCES)
  const [status, setStatus] = useState<DispatchStatus>("idle")
  const [patientsSaved, setPatientsSaved] = useState(0)
  const [showNotification, setShowNotification] = useState(false)

  // Active dispatch state
  const [activeAmbulanceId, setActiveAmbulanceId] = useState<string | null>(null)
  const [activeAmbulancePos, setActiveAmbulancePos] = useState<LatLng | null>(null)
  const [routeToUser, setRouteToUser] = useState<LatLng[] | null>(null)
  const [routeToHospital, setRouteToHospital] = useState<LatLng[] | null>(null)

  const animationRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Request geolocation on mount
  useEffect(() => {
    if (!navigator.geolocation) {
      setLocationError("Geolocation is not supported by your browser")
      return
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude })
      },
      () => {
        // Fall back to default position (Mumbai area) with slight offset
        const fallback = {
          lat: DEFAULT_CENTER.lat + (Math.random() - 0.5) * 0.01,
          lng: DEFAULT_CENTER.lng + (Math.random() - 0.5) * 0.01,
        }
        setUserPosition(fallback)
        setLocationError("Using simulated location")
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }, [])

  // Animate movement along positions array
  const animateMovement = useCallback(
    (
      positions: LatLng[],
      onStep: (pos: LatLng, index: number) => void,
      onComplete: () => void
    ) => {
      let currentStep = 0

      const step = () => {
        if (currentStep < positions.length) {
          onStep(positions[currentStep], currentStep)
          currentStep++
          animationRef.current = setTimeout(step, ANIMATION_STEP_MS)
        } else {
          onComplete()
        }
      }
      step()
    },
    []
  )

  // Main dispatch handler
  const handleSaveMe = useCallback(() => {
    if (!userPosition || status !== "idle") return

    // Step 1: Find nearest ambulance
    const ambulance = findNearestAmbulance(userPosition, ambulances)
    if (!ambulance) return

    setStatus("dispatching")
    setActiveAmbulanceId(ambulance.id)

    // Mark ambulance as unavailable
    setAmbulances((prev) =>
      prev.map((a) => (a.id === ambulance.id ? { ...a, available: false } : a))
    )

    // Generate route from ambulance to user
    const ambulanceStart: LatLng = { lat: ambulance.lat, lng: ambulance.lng }
    const toUserPositions = interpolatePositions(ambulanceStart, userPosition, STEPS_TO_USER)
    setRouteToUser(toUserPositions)
    setActiveAmbulancePos(ambulanceStart)

    // Short delay then begin movement
    setTimeout(() => {
      setStatus("en-route")

      animateMovement(
        toUserPositions,
        (pos) => setActiveAmbulancePos(pos),
        () => {
          // Ambulance reached user — now transport to hospital
          setStatus("transporting")

          const hospital = findNearestHospital(userPosition, hospitals)
          if (!hospital) return

          const toHospitalPositions = interpolatePositions(
            userPosition,
            { lat: hospital.lat, lng: hospital.lng },
            STEPS_TO_HOSPITAL
          )
          setRouteToHospital(toHospitalPositions)

          animateMovement(
            toHospitalPositions,
            (pos) => setActiveAmbulancePos(pos),
            () => {
              // Reached hospital — allocate bed
              setHospitals((prev) =>
                prev.map((h) => {
                  if (h.id === hospital.id) {
                    if (h.traumaBeds > 0) {
                      return { ...h, traumaBeds: h.traumaBeds - 1 }
                    }
                    return { ...h, erBeds: Math.max(0, h.erBeds - 1) }
                  }
                  return h
                })
              )

              setPatientsSaved((prev) => prev + 1)
              setStatus("complete")
              setShowNotification(true)

              // Reset after delay
              setTimeout(() => {
                setAmbulances((prev) =>
                  prev.map((a) =>
                    a.id === ambulance.id
                      ? { ...a, available: true, lat: hospital.lat, lng: hospital.lng }
                      : a
                  )
                )
                setActiveAmbulanceId(null)
                setActiveAmbulancePos(null)
                setRouteToUser(null)
                setRouteToHospital(null)
                setStatus("idle")
              }, 3000)
            }
          )
        }
      )
    }, 600)
  }, [userPosition, status, ambulances, hospitals, animateMovement])

  // Cleanup animation on unmount
  useEffect(() => {
    return () => {
      if (animationRef.current) clearTimeout(animationRef.current)
    }
  }, [])

  // Compute stats
  const activeAmbulanceCount = ambulances.filter((a) => !a.available).length
  const totalTraumaBeds = hospitals.reduce((sum, h) => sum + h.traumaBeds, 0)
  const totalErBeds = hospitals.reduce((sum, h) => sum + h.erBeds, 0)

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      {/* Map */}
      <DispatchMap
        userPosition={userPosition}
        hospitals={hospitals}
        ambulances={ambulances}
        activeAmbulanceId={activeAmbulanceId}
        activeAmbulancePosition={activeAmbulancePos}
        routeToUser={routeToUser}
        routeToHospital={routeToHospital}
        center={userPosition || DEFAULT_CENTER}
      />

      {/* Top-left branding */}
      <div className="glass-panel absolute left-4 top-4 z-[1000] flex items-center gap-3 rounded-2xl px-4 py-3 shadow-2xl">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/20">
          <Navigation className="h-4 w-4 text-primary" />
        </div>
        <div>
          <h1 className="text-sm font-bold leading-tight text-foreground">
            FloodGuard AI
          </h1>
          <p className="text-[10px] text-muted-foreground">
            Disaster Response System
          </p>
        </div>
      </div>

      {/* Location status */}
      {locationError && (
        <div className="glass-panel absolute left-4 top-20 z-[1000] flex items-center gap-2 rounded-xl px-3 py-2 shadow-lg">
          <MapPin className="h-3 w-3 text-chart-4" />
          <p className="text-[10px] text-muted-foreground">{locationError}</p>
        </div>
      )}

      {/* Stats panel */}
      <StatsPanel
        activeAmbulances={activeAmbulanceCount}
        totalAmbulances={ambulances.length}
        traumaBeds={totalTraumaBeds}
        erBeds={totalErBeds}
        patientsSaved={patientsSaved}
      />

      {/* Save Me button */}
      <SaveMeButton
        onClick={handleSaveMe}
        disabled={!userPosition || status !== "idle"}
        status={status}
      />

      {/* Success notification */}
      <NotificationToast
        message="Patient Successfully Rescued"
        visible={showNotification}
        onClose={() => setShowNotification(false)}
      />

      {/* Status bar */}
      {status !== "idle" && status !== "complete" && (
        <div className="glass-panel absolute bottom-24 left-1/2 z-[1000] -translate-x-1/2 rounded-xl px-4 py-2 shadow-lg">
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 animate-pulse rounded-full bg-chart-4" />
            <p className="text-xs text-muted-foreground">
              {status === "dispatching" && "Locating nearest ambulance..."}
              {status === "en-route" && "Ambulance en route to your location"}
              {status === "transporting" && "Transporting patient to hospital"}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
