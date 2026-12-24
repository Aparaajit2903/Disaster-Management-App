"use client"

import { useEffect, useMemo } from "react"
import {
  MapContainer,
  TileLayer,
  Marker,
  Polygon,
  Polyline,
  Tooltip,
  useMap,
} from "react-leaflet"
import L from "leaflet"
import type { Ambulance, Hospital, LatLng } from "@/lib/simulation-data"

function createIcon(html: string, size: [number, number] = [32, 32]) {
  return L.divIcon({
    html,
    className: "custom-marker",
    iconSize: size,
    iconAnchor: [size[0] / 2, size[1] / 2],
  })
}

const userIcon = createIcon(
  `<div style="
    width: 20px; height: 20px;
    background: hsl(0, 72%, 51%);
    border: 3px solid hsl(0, 72%, 70%);
    border-radius: 50%;
    box-shadow: 0 0 12px hsl(0 72% 51% / 0.6), 0 0 24px hsl(0 72% 51% / 0.3);
  "></div>`,
  [20, 20]
)

const hospitalIcon = createIcon(
  `<div style="
    width: 28px; height: 28px;
    background: hsl(142, 71%, 45%);
    border: 2px solid hsl(142, 71%, 65%);
    border-radius: 6px;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 0 10px hsl(142 71% 45% / 0.4);
    font-size: 14px; line-height: 1;
    color: white; font-weight: bold;
  ">+</div>`,
  [28, 28]
)

const ambulanceIcon = createIcon(
  `<div style="
    width: 32px; height: 32px;
    background: hsl(199, 89%, 48%);
    border: 2px solid hsl(199, 89%, 65%);
    border-radius: 8px;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 0 14px hsl(199 89% 48% / 0.5);
    font-size: 16px; line-height: 1;
  ">🚑</div>`,
  [32, 32]
)

const activeAmbulanceIcon = createIcon(
  `<div class="ambulance-flash" style="
    width: 40px; height: 40px;
    background: hsl(38, 92%, 50%);
    border: 3px solid hsl(38, 92%, 70%);
    border-radius: 10px;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 0 24px hsl(38 92% 50% / 0.7), 0 0 48px hsl(38 92% 50% / 0.3);
    font-size: 20px; line-height: 1;
  ">🚑</div>`,
  [40, 40]
)

function InitialCenter({ position }: { position: LatLng | null }) {
  const map = useMap()
  useEffect(() => {
    if (position) {
      map.setView([position.lat, position.lng], 15, { animate: true })
    }
  }, [map, position])
  return null
}

function FollowAmbulance({ position }: { position: LatLng | null }) {
  const map = useMap()
  const hasZoomedIn = useMemo(() => ({ current: false }), [])

  useEffect(() => {
    if (position) {
      if (!hasZoomedIn.current) {
        map.setView([position.lat, position.lng], 16, {
          animate: true,
          duration: 0.8,
        })
        hasZoomedIn.current = true
      } else {
        map.panTo([position.lat, position.lng], {
          animate: true,
          duration: 0.15,
          easeLinearity: 0.5,
        })
      }
    }
    if (!position) {
      hasZoomedIn.current = false
    }
  }, [map, position, hasZoomedIn])

  return null
}

interface DispatchMapProps {
  userPosition: LatLng | null
  hospitals: Hospital[]
  ambulances: Ambulance[]
  activeAmbulanceId: string | null
  activeAmbulancePosition: LatLng | null
  routeToUser: LatLng[] | null
  routeToHospital: LatLng[] | null
  traveledTrail: LatLng[]
  center: LatLng
  followPosition: LatLng | null
  floodZones: LatLng[][]
}

export function DispatchMap({
  userPosition,
  hospitals,
  ambulances,
  activeAmbulanceId,
  activeAmbulancePosition,
  routeToUser,
  routeToHospital,
  traveledTrail,
  center,
  followPosition,
  floodZones,
}: DispatchMapProps) {
  const floodZoneLatLngs = useMemo(
    () => floodZones.map((zone) => zone.map((p) => [p.lat, p.lng] as [number, number])),
    [floodZones]
  )

  const trailPositions = useMemo(() => {
    if (traveledTrail.length < 2) return null
    const sampled: [number, number][] = []
    for (let i = 0; i < traveledTrail.length; i += 3) {
      sampled.push([traveledTrail[i].lat, traveledTrail[i].lng])
    }
    const last = traveledTrail[traveledTrail.length - 1]
    sampled.push([last.lat, last.lng])
    return sampled
  }, [traveledTrail])

  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={14}
      className="h-full w-full"
      zoomControl={true}
      attributionControl={true}
    >
      <TileLayer
        url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb1_5us2_1_432996d39cf0bf0361bfb2b1"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>'
      />

      {!followPosition && userPosition && <InitialCenter position={userPosition} />}
      {followPosition && <FollowAmbulance position={followPosition} />}

      {/* Flood zones */}
      {floodZoneLatLngs.map((zone, i) => (
        <Polygon
          key={`flood-${i}`}
          positions={zone}
          pathOptions={{
            color: "hsl(199, 89%, 48%)",
            fillColor: "hsl(199, 89%, 48%)",
            fillOpacity: 0.2,
            weight: 1,
            opacity: 0.5,
            dashArray: "5, 10",
          }}
        />
      ))}

      {/* Hospitals with name tooltips */}
      {hospitals.map((h) => (
        <Marker key={h.id} position={[h.lat, h.lng]} icon={hospitalIcon}>
          <Tooltip
            direction="top"
            offset={[0, -16]}
            permanent={false}
            className="hospital-tooltip"
          >
            <span className="text-xs font-semibold">{h.name}</span>
            <br />
            <span className="text-[10px] text-gray-400">
              Trauma: {h.traumaBeds} | ER: {h.erBeds}
            </span>
          </Tooltip>
        </Marker>
      ))}

      {/* Idle ambulances (parked at hospitals) */}
      {ambulances
        .filter((a) => a.id !== activeAmbulanceId && a.available)
        .map((a) => (
          <Marker key={a.id} position={[a.lat, a.lng]} icon={ambulanceIcon}>
            <Tooltip direction="top" offset={[0, -18]}>
              <span className="text-xs font-semibold">{a.label}</span>
            </Tooltip>
          </Marker>
        ))}

      {/* Route: hospital to user (dashed) */}
      {routeToUser && routeToUser.length > 1 && (
        <Polyline
          positions={routeToUser.map((p) => [p.lat, p.lng] as [number, number])}
          pathOptions={{
            color: "hsl(38, 92%, 50%)",
            weight: 3,
            opacity: 0.4,
            dashArray: "8, 12",
          }}
        />
      )}

      {/* Route: user to hospital (dashed) */}
      {routeToHospital && routeToHospital.length > 1 && (
        <Polyline
          positions={routeToHospital.map((p) => [p.lat, p.lng] as [number, number])}
          pathOptions={{
            color: "hsl(142, 71%, 45%)",
            weight: 3,
            opacity: 0.4,
            dashArray: "8, 12",
          }}
        />
      )}

      {/* Traveled trail */}
      {trailPositions && trailPositions.length > 1 && (
        <Polyline
          positions={trailPositions}
          pathOptions={{
            color: "hsl(199, 89%, 58%)",
            weight: 5,
            opacity: 0.9,
            lineCap: "round",
            lineJoin: "round",
          }}
        />
      )}

      {/* Active ambulance */}
      {activeAmbulancePosition && (
        <Marker
          position={[activeAmbulancePosition.lat, activeAmbulancePosition.lng]}
          icon={activeAmbulanceIcon}
          zIndexOffset={1000}
        />
      )}

      {/* User position */}
      {userPosition && (
        <Marker position={[userPosition.lat, userPosition.lng]} icon={userIcon}>
          <Tooltip direction="top" offset={[0, -12]} permanent>
            <span className="text-xs font-bold text-red-500">You are here</span>
          </Tooltip>
        </Marker>
      )}
    </MapContainer>
  )
}
