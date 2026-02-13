"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"
import {
  type Ambulance,
  type Hospital,
  type LatLng,
  DEFAULT_CENTER,
  fetchNearbyHospitals,
  generateAmbulancesAtHospitals,
  generateFloodZones,
  findNearestHospital,
  haversineDistance,
  interpolatePositions,
} from "@/lib/simulation-data"
import { StatsPanel } from "@/components/stats-panel"
import { SaveMeButton } from "@/components/save-me-button"
import { NotificationToast } from "@/components/notification-toast"
import { LiveTracker, type TrackingData } from "@/components/live-tracker"
import { MapPin, Navigation, Loader2 } from "lucide-react"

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

// ---- Realistic timing ----
// Animation step interval in ms
const STEP_MS = 50
// Ambulance emergency speed in km/h
const AMBULANCE_SPEED_KMH = 55
// Time scale: 1 = actual real time. 10 = 10x faster.
// We use 10x so a 5 min real ride takes 30s in the app -- feels real but not tedious
const TIME_SCALE = 10

export function DispatchController() {
  const [userPosition, setUserPosition] = useState<LatLng | null>(null)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [hospitals, setHospitals] = useState<Hospital[]>([])
  const [ambulances, setAmbulances] = useState<Ambulance[]>([])
  const [floodZones, setFloodZones] = useState<LatLng[][]>([])
  const [loadingHospitals, setLoadingHospitals] = useState(true)
  const [patientsSaved, setPatientsSaved] = useState(0)
  const [showNotification, setShowNotification] = useState(false)

  // Dispatch state
  const [activeAmbulanceId, setActiveAmbulanceId] = useState<string | null>(null)
  const [activeAmbulancePos, setActiveAmbulancePos] = useState<LatLng | null>(null)
  const [routeToUser, setRouteToUser] = useState<LatLng[] | null>(null)
  const [routeToHospital, setRouteToHospital] = useState<LatLng[] | null>(null)
  const [traveledTrail, setTraveledTrail] = useState<LatLng[]>([])
  const [followPosition, setFollowPosition] = useState<LatLng | null>(null)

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

  // --- Step 1: Get user's real location ---
  useEffect(() => {
    if (!navigator.geolocation) {
      setLocationError("Geolocation not supported")
      setUserPosition(DEFAULT_CENTER)
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude })
      },
      () => {
        setUserPosition(DEFAULT_CENTER)
        setLocationError("Location unavailable -- using default")
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }, [])

  // --- Step 2: Once we have user position, fetch real hospitals nearby ---
  useEffect(() => {
    if (!userPosition) return

    let cancelled = false
    setLoadingHospitals(true)

    fetchNearbyHospitals(userPosition, 10000).then((fetchedHospitals) => {
      if (cancelled) return

      setHospitals(fetchedHospitals)
      setAmbulances(generateAmbulancesAtHospitals(fetchedHospitals))
      setFloodZones(generateFloodZones(userPosition))
      setLoadingHospitals(false)
    })

    return () => {
      cancelled = true
    }
  }, [userPosition])

  // --- Calculate steps from real distance & speed ---
  // realTimeSecs = (distKm / speedKmH) * 3600
  // simulatedTimeSecs = realTimeSecs / TIME_SCALE
  // totalSteps = simulatedTimeSecs / (STEP_MS / 1000)
  function computeSteps(distKm: number) {
    const realTimeSecs = (distKm / AMBULANCE_SPEED_KMH) * 3600
    const simTimeSecs = realTimeSecs / TIME_SCALE
    const steps = Math.max(Math.round(simTimeSecs / (STEP_MS / 1000)), 60) // at least 60 steps
    return { steps, realTimeSecs, simTimeSecs }
  }

  // Animate along positions with per-step callback
  const animateMovement = useCallback(
    (
      positions: LatLng[],
      onStep: (pos: LatLng, index: number, totalSteps: number) => void,
      onComplete: () => void
    ) => {
      let currentStep = 0
      const totalSteps = positions.length

      const step = () => {
        if (currentStep < totalSteps) {
          onStep(positions[currentStep], currentStep, totalSteps)
          currentStep++
          animationRef.current = setTimeout(step, STEP_MS)
        } else {
          onComplete()
        }
      }
      step()
    },
    []
  )

  const resetDispatch = useCallback(() => {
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
  }, [])

  // --- Main dispatch handler ---
  const handleSaveMe = useCallback(() => {
    if (!userPosition || trackingData.phase !== "idle") return
    if (hospitals.length === 0) return

    // Find the nearest hospital (ambulance is parked there)
    const nearestHospital = findNearestHospital(userPosition, hospitals)
    if (!nearestHospital) return

    // Find the ambulance at that hospital
    const ambulance = ambulances.find(
      (a) => a.hospitalId === nearestHospital.id && a.available
    )
    if (!ambulance) return

    const hospitalPos: LatLng = { lat: nearestHospital.lat, lng: nearestHospital.lng }
    const distToUser = haversineDistance(hospitalPos, userPosition)
    const { steps: stepsToUser, realTimeSecs: realEtaToUser } = computeSteps(distToUser)

    // Mark ambulance as busy
    setActiveAmbulanceId(ambulance.id)
    setAmbulances((prev) =>
      prev.map((a) => (a.id === ambulance.id ? { ...a, available: false } : a))
    )
    setTraveledTrail([hospitalPos])

    // Dispatching phase
    setTrackingData({
      phase: "dispatching",
      ambulanceLabel: ambulance.label,
      ambulancePosition: hospitalPos,
      destinationName: "Your Location",
      distanceRemaining: distToUser,
      etaSeconds: realEtaToUser,
      progress: 0,
      speed: 0,
    })
    setActiveAmbulancePos(hospitalPos)
    setFollowPosition(hospitalPos)

    const toUserPositions = interpolatePositions(hospitalPos, userPosition, stepsToUser)
    setRouteToUser(toUserPositions)

    // After 2s "finding route" delay, start moving
    setTimeout(() => {
      setTrackingData((prev) => ({ ...prev, phase: "en-route" }))

      animateMovement(
        toUserPositions,
        (pos, idx, total) => {
          setActiveAmbulancePos(pos)
          setFollowPosition(pos)
          setTraveledTrail((prev) => [...prev, pos])

          const progress = ((idx + 1) / total) * 100
          const remaining = distToUser * (1 - (idx + 1) / total)
          const remainingSteps = total - (idx + 1)
          // Real ETA = remaining real seconds (scaled)
          const etaSecs = (remainingSteps * STEP_MS * TIME_SCALE) / 1000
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
          // Arrived at user
          setTrackingData((prev) => ({
            ...prev,
            phase: "pickup",
            distanceRemaining: 0,
            etaSeconds: 0,
            progress: 100,
            speed: 0,
          }))

          // 4s pickup
          setTimeout(() => {
            // Now find the nearest hospital to transport to
            // (could be the same or a different one with more beds)
            const transportHospital = findNearestHospital(userPosition, hospitals)
            if (!transportHospital) return

            const transportPos: LatLng = {
              lat: transportHospital.lat,
              lng: transportHospital.lng,
            }
            const distToHosp = haversineDistance(userPosition, transportPos)
            const { steps: stepsToHosp, realTimeSecs: realEtaToHosp } =
              computeSteps(distToHosp)
            const toHospPositions = interpolatePositions(
              userPosition,
              transportPos,
              stepsToHosp
            )

            setRouteToHospital(toHospPositions)
            setTraveledTrail([userPosition])

            setTrackingData((prev) => ({
              ...prev,
              phase: "transporting",
              destinationName: transportHospital.name,
              distanceRemaining: distToHosp,
              etaSeconds: realEtaToHosp,
              progress: 0,
              speed: AMBULANCE_SPEED_KMH,
            }))

            animateMovement(
              toHospPositions,
              (pos, idx, total) => {
                setActiveAmbulancePos(pos)
                setFollowPosition(pos)
                setTraveledTrail((prev) => [...prev, pos])

                const progress = ((idx + 1) / total) * 100
                const remaining = distToHosp * (1 - (idx + 1) / total)
                const remainingSteps = total - (idx + 1)
                const etaSecs = (remainingSteps * STEP_MS * TIME_SCALE) / 1000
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
                    if (h.id === transportHospital.id) {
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

                // Park ambulance back at hospital, reset after 10s
                setTimeout(() => {
                  setAmbulances((prev) =>
                    prev.map((a) =>
                      a.id === ambulance.id
                        ? {
                            ...a,
                            available: true,
                            lat: transportHospital.lat,
                            lng: transportHospital.lng,
                          }
                        : a
                    )
                  )
                  resetDispatch()
                }, 10000)
              }
            )
          }, 4000) // 4s pickup
        }
      )
    }, 2000) // 2s dispatching
  }, [userPosition, trackingData.phase, hospitals, ambulances, animateMovement, resetDispatch])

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
        floodZones={floodZones}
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

      {/* Location / loading status */}
      {(locationError || loadingHospitals) && (
        <div className="glass-panel absolute left-4 top-20 z-[1000] flex items-center gap-2 rounded-xl px-3 py-2 shadow-lg">
          {loadingHospitals ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin text-primary" />
              <p className="text-[10px] text-muted-foreground">
                Finding hospitals near you...
              </p>
            </>
          ) : (
            <>
              <MapPin className="h-3 w-3 text-chart-4" />
              <p className="text-[10px] text-muted-foreground">{locationError}</p>
            </>
          )}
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

      {/* Save Me button -- only visible when idle and hospitals loaded */}
      {trackingData.phase === "idle" && !loadingHospitals && hospitals.length > 0 && (
        <SaveMeButton
          onClick={handleSaveMe}
          disabled={!userPosition || trackingData.phase !== "idle"}
          status={buttonStatus}
        />
      )}

      {/* Live Tracker panel */}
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
