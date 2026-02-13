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
  haversineDistance,
  interpolatePositions,
} from "@/lib/simulation-data"
import { StatsPanel } from "@/components/stats-panel"
import { SaveMeButton } from "@/components/save-me-button"
import { NotificationToast } from "@/components/notification-toast"
import { LiveTracker, type TrackingData } from "@/components/live-tracker"
import { MapPin, Navigation } from "lucide-react"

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

// ---- Timing config ----
// Each step = 60ms. To-user = 500 steps => ~30s. To-hospital = 600 steps => ~36s.
// This gives the user a real-time Uber/Ola-like tracking feel.
const ANIMATION_STEP_MS = 60
const STEPS_TO_USER = 500
const STEPS_TO_HOSPITAL = 600
const AMBULANCE_SPEED_KMH = 45

export function DispatchController() {
  const [userPosition, setUserPosition] = useState<LatLng | null>(null)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [hospitals, setHospitals] = useState<Hospital[]>(INITIAL_HOSPITALS)
  const [ambulances, setAmbulances] = useState<Ambulance[]>(INITIAL_AMBULANCES)
  const [patientsSaved, setPatientsSaved] = useState(0)
  const [showNotification, setShowNotification] = useState(false)

  // Dispatch state
  const [activeAmbulanceId, setActiveAmbulanceId] = useState<string | null>(null)
  const [activeAmbulancePos, setActiveAmbulancePos] = useState<LatLng | null>(null)
  const [routeToUser, setRouteToUser] = useState<LatLng[] | null>(null)
  const [routeToHospital, setRouteToHospital] = useState<LatLng[] | null>(null)

  // Traveled trail (positions the ambulance has already passed through)
  const [traveledTrail, setTraveledTrail] = useState<LatLng[]>([])

  // Follow-cam
  const [followPosition, setFollowPosition] = useState<LatLng | null>(null)

  // Live tracking data
  const [trackingData, setTrackingData] = useState<TrackingData>({
    phase: "idle",
    ambulanceLabel: null,
    ambulancePosition: null,
    destinationName: null,
    distanceRemaining: 0,
    etaSeconds: 0,
    progress: 0,
    speed: 0,
  })

  const animationRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Geolocation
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

  // Animate along positions with per-step callback
  const animateMovement = useCallback(
    (
      positions: LatLng[],
      totalDistKm: number,
      onStep: (pos: LatLng, index: number, totalSteps: number) => void,
      onComplete: () => void
    ) => {
      let currentStep = 0
      const totalSteps = positions.length

      const step = () => {
        if (currentStep < totalSteps) {
          onStep(positions[currentStep], currentStep, totalSteps)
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

  const resetDispatch = useCallback(
    (ambulance: Ambulance, hospital: Hospital) => {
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
      setTraveledTrail([])
      setFollowPosition(null)
      setTrackingData({
        phase: "idle",
        ambulanceLabel: null,
        ambulancePosition: null,
        destinationName: null,
        distanceRemaining: 0,
        etaSeconds: 0,
        progress: 0,
        speed: 0,
      })
    },
    []
  )

  // Main dispatch handler
  const handleSaveMe = useCallback(() => {
    if (!userPosition || trackingData.phase !== "idle") return

    const ambulance = findNearestAmbulance(userPosition, ambulances)
    if (!ambulance) return

    const ambulanceStart: LatLng = { lat: ambulance.lat, lng: ambulance.lng }
    const distToUser = haversineDistance(ambulanceStart, userPosition)

    // Calculate realistic ETA in seconds: distance / speed * 3600
    const etaToUserSecs = (distToUser / AMBULANCE_SPEED_KMH) * 3600

    setActiveAmbulanceId(ambulance.id)
    setAmbulances((prev) =>
      prev.map((a) => (a.id === ambulance.id ? { ...a, available: false } : a))
    )
    setTraveledTrail([ambulanceStart])

    // Phase: dispatching
    setTrackingData({
      phase: "dispatching",
      ambulanceLabel: ambulance.label,
      ambulancePosition: ambulanceStart,
      destinationName: "Your Location",
      distanceRemaining: distToUser,
      etaSeconds: etaToUserSecs,
      progress: 0,
      speed: 0,
    })
    setActiveAmbulancePos(ambulanceStart)
    setFollowPosition(ambulanceStart)

    const toUserPositions = interpolatePositions(ambulanceStart, userPosition, STEPS_TO_USER)
    setRouteToUser(toUserPositions)

    // Hold hospital ref for reset
    let targetHospital: Hospital | null = null

    // Start moving after a brief "finding route" delay
    setTimeout(() => {
      // Phase: en-route to user
      setTrackingData((prev) => ({ ...prev, phase: "en-route" }))

      animateMovement(
        toUserPositions,
        distToUser,
        (pos, idx, total) => {
          setActiveAmbulancePos(pos)
          setFollowPosition(pos)

          // Build up the traveled trail
          setTraveledTrail((prev) => [...prev, pos])

          const progress = ((idx + 1) / total) * 100
          const remaining = distToUser * (1 - (idx + 1) / total)
          // Calculate ETA based on remaining steps and step interval for a smooth countdown
          const remainingSteps = total - (idx + 1)
          const etaSecs = (remainingSteps * ANIMATION_STEP_MS) / 1000
          const speedVariation = 0.85 + Math.random() * 0.3
          const speed = AMBULANCE_SPEED_KMH * speedVariation

          setTrackingData((prev) => ({
            ...prev,
            ambulancePosition: pos,
            distanceRemaining: remaining,
            etaSeconds: etaSecs,
            progress,
            speed,
          }))
        },
        () => {
          // Ambulance reached user
          setTrackingData((prev) => ({
            ...prev,
            phase: "pickup",
            distanceRemaining: 0,
            etaSeconds: 0,
            progress: 100,
            speed: 0,
          }))

          // Pickup pause (3 seconds)
          setTimeout(() => {
            const hospital = findNearestHospital(userPosition, hospitals)
            if (!hospital) return
            targetHospital = hospital

            const hospitalPos: LatLng = { lat: hospital.lat, lng: hospital.lng }
            const distToHospital = haversineDistance(userPosition, hospitalPos)
            const toHospitalPositions = interpolatePositions(
              userPosition,
              hospitalPos,
              STEPS_TO_HOSPITAL
            )
            setRouteToHospital(toHospitalPositions)
            // Reset trail for the new leg
            setTraveledTrail([userPosition])

            // Phase: transporting
            setTrackingData((prev) => ({
              ...prev,
              phase: "transporting",
              destinationName: hospital.name,
              distanceRemaining: distToHospital,
              etaSeconds: (STEPS_TO_HOSPITAL * ANIMATION_STEP_MS) / 1000,
              progress: 0,
              speed: AMBULANCE_SPEED_KMH,
            }))

            animateMovement(
              toHospitalPositions,
              distToHospital,
              (pos, idx, total) => {
                setActiveAmbulancePos(pos)
                setFollowPosition(pos)
                setTraveledTrail((prev) => [...prev, pos])

                const progress = ((idx + 1) / total) * 100
                const remaining = distToHospital * (1 - (idx + 1) / total)
                const remainingSteps = total - (idx + 1)
                const etaSecs = (remainingSteps * ANIMATION_STEP_MS) / 1000
                const speedVariation = 0.85 + Math.random() * 0.3
                const speed = AMBULANCE_SPEED_KMH * speedVariation

                setTrackingData((prev) => ({
                  ...prev,
                  ambulancePosition: pos,
                  distanceRemaining: remaining,
                  etaSeconds: etaSecs,
                  progress,
                  speed,
                }))
              },
              () => {
                // Reached hospital
                setHospitals((prev) =>
                  prev.map((h) => {
                    if (h.id === hospital.id) {
                      if (h.traumaBeds > 0) return { ...h, traumaBeds: h.traumaBeds - 1 }
                      return { ...h, erBeds: Math.max(0, h.erBeds - 1) }
                    }
                    return h
                  })
                )

                setPatientsSaved((prev) => prev + 1)
                setTrackingData((prev) => ({
                  ...prev,
                  phase: "complete",
                  distanceRemaining: 0,
                  etaSeconds: 0,
                  progress: 100,
                  speed: 0,
                }))
                setShowNotification(true)
                setFollowPosition(null)

                // Keep complete state visible for 8 seconds before resetting
                setTimeout(() => {
                  if (targetHospital) {
                    resetDispatch(ambulance, targetHospital)
                  }
                }, 8000)
              }
            )
          }, 3000) // 3s pickup hold
        }
      )
    }, 1500) // 1.5s dispatch delay
  }, [userPosition, trackingData.phase, ambulances, hospitals, animateMovement, resetDispatch])

  useEffect(() => {
    return () => {
      if (animationRef.current) clearTimeout(animationRef.current)
    }
  }, [])

  const activeAmbulanceCount = ambulances.filter((a) => !a.available).length
  const totalTraumaBeds = hospitals.reduce((sum, h) => sum + h.traumaBeds, 0)
  const totalErBeds = hospitals.reduce((sum, h) => sum + h.erBeds, 0)

  const buttonStatus =
    trackingData.phase === "idle"
      ? "idle"
      : trackingData.phase === "complete"
        ? "complete"
        : trackingData.phase === "en-route" || trackingData.phase === "dispatching"
          ? "en-route"
          : "transporting"

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <DispatchMap
        userPosition={userPosition}
        hospitals={hospitals}
        ambulances={ambulances}
        activeAmbulanceId={activeAmbulanceId}
        activeAmbulancePosition={activeAmbulancePos}
        routeToUser={routeToUser}
        routeToHospital={routeToHospital}
        traveledTrail={traveledTrail}
        center={userPosition || DEFAULT_CENTER}
        followPosition={followPosition}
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

      {/* Save Me button -- only visible when idle */}
      {trackingData.phase === "idle" && (
        <SaveMeButton
          onClick={handleSaveMe}
          disabled={!userPosition || trackingData.phase !== "idle"}
          status={buttonStatus}
        />
      )}

      {/* Live Tracker panel (Ola/Uber style) */}
      <LiveTracker data={trackingData} />

      {/* Success notification */}
      <NotificationToast
        message="Patient Successfully Rescued"
        visible={showNotification}
        onClose={() => setShowNotification(false)}
      />
    </div>
  )
}
