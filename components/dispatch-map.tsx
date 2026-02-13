"use client"

import { useEffect, useMemo } from "react"
import {
  MapContainer,
  TileLayer,
  Marker,
  Polygon,
  Polyline,
  useMap,
} from "react-leaflet"
import L from "leaflet"
import type { Ambulance, Hospital, LatLng } from "@/lib/simulation-data"
import { FLOOD_ZONES } from "@/lib/simulation-data"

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
    width: 36px; height: 36px;
    background: hsl(38, 92%, 50%);
    border: 2px solid hsl(38, 92%, 70%);
    border-radius: 8px;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 0 20px hsl(38 92% 50% / 0.6);
    font-size: 18px; line-height: 1;
  ">🚑</div>`,
  [36, 36]
)

// Center map on initial user position
function InitialCenter({ position }: { position: LatLng | null }) {
  const map = useMap()
  useEffect(() => {
    if (position) {
      map.setView([position.lat, position.lng], 15, { animate: true })
    }
  }, [map, position])
  return null
}

// Smoothly follow ambulance during dispatch (like Uber follow-cam)
function FollowAmbulance({ position }: { position: LatLng | null }) {
  const map = useMap()
  useEffect(() => {
    if (position) {
      map.panTo([position.lat, position.lng], {
        animate: true,
        duration: 0.3,
        easeLinearity: 0.5,
      })
    }
  }, [map, position])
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
  center: LatLng
  followPosition: LatLng | null
}

export function DispatchMap({
  userPosition,
  hospitals,
  ambulances,
  activeAmbulanceId,
  activeAmbulancePosition,
  routeToUser,
  routeToHospital,
  center,
  followPosition,
}: DispatchMapProps) {
  const floodZoneLatLngs = useMemo(
    () => FLOOD_ZONES.map((zone) => zone.map((p) => [p.lat, p.lng] as [number, number])),
    []
  )

  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={14}
      className="h-full w-full"
      zoomControl={true}
      attributionControl={true}
    >
      <TileLayer
        url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>'
      />

      {/* Center on user position initially */}
      {!followPosition && userPosition && <InitialCenter position={userPosition} />}

      {/* Follow ambulance during active dispatch */}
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

      {/* Hospitals */}
      {hospitals.map((h) => (
        <Marker key={h.id} position={[h.lat, h.lng]} icon={hospitalIcon} />
      ))}

      {/* Idle ambulances */}
      {ambulances
        .filter((a) => a.id !== activeAmbulanceId && a.available)
        .map((a) => (
          <Marker key={a.id} position={[a.lat, a.lng]} icon={ambulanceIcon} />
        ))}

      {/* Active ambulance */}
      {activeAmbulancePosition && (
        <Marker
          position={[activeAmbulancePosition.lat, activeAmbulancePosition.lng]}
          icon={activeAmbulanceIcon}
        />
      )}

      {/* User position */}
      {userPosition && (
        <Marker position={[userPosition.lat, userPosition.lng]} icon={userIcon} />
      )}

      {/* Route: ambulance to user */}
      {routeToUser && routeToUser.length > 1 && (
        <Polyline
          positions={routeToUser.map((p) => [p.lat, p.lng] as [number, number])}
          pathOptions={{
            color: "hsl(38, 92%, 50%)",
            weight: 3,
            opacity: 0.8,
            dashArray: "8, 12",
          }}
        />
      )}

      {/* Route: user to hospital */}
      {routeToHospital && routeToHospital.length > 1 && (
        <Polyline
          positions={routeToHospital.map((p) => [p.lat, p.lng] as [number, number])}
          pathOptions={{
            color: "hsl(142, 71%, 45%)",
            weight: 3,
            opacity: 0.8,
            dashArray: "8, 12",
          }}
        />
      )}
    </MapContainer>
  )
}
