export interface Hospital {
  id: string
  name: string
  lat: number
  lng: number
  traumaBeds: number
  erBeds: number
}

export interface Ambulance {
  id: string
  label: string
  lat: number
  lng: number
  available: boolean
}

export interface LatLng {
  lat: number
  lng: number
}

// Default center (Mumbai, a flood-prone city)
export const DEFAULT_CENTER: LatLng = { lat: 19.076, lng: 72.8777 }

// Predefined hospitals around Mumbai
export const INITIAL_HOSPITALS: Hospital[] = [
  {
    id: "h1",
    name: "City Trauma Center",
    lat: 19.082,
    lng: 72.882,
    traumaBeds: 12,
    erBeds: 8,
  },
  {
    id: "h2",
    name: "Metro General Hospital",
    lat: 19.068,
    lng: 72.868,
    traumaBeds: 8,
    erBeds: 6,
  },
  {
    id: "h3",
    name: "Coastal Medical Center",
    lat: 19.09,
    lng: 72.895,
    traumaBeds: 10,
    erBeds: 5,
  },
]

// Predefined ambulance positions
export const INITIAL_AMBULANCES: Ambulance[] = [
  {
    id: "a1",
    label: "AMB-01",
    lat: 19.085,
    lng: 72.89,
    available: true,
  },
  {
    id: "a2",
    label: "AMB-02",
    lat: 19.065,
    lng: 72.875,
    available: true,
  },
  {
    id: "a3",
    label: "AMB-03",
    lat: 19.072,
    lng: 72.86,
    available: true,
  },
]

// Flood zone polygons (areas around rivers/low-lying areas)
export const FLOOD_ZONES: LatLng[][] = [
  [
    { lat: 19.074, lng: 72.87 },
    { lat: 19.078, lng: 72.876 },
    { lat: 19.082, lng: 72.874 },
    { lat: 19.084, lng: 72.878 },
    { lat: 19.08, lng: 72.884 },
    { lat: 19.075, lng: 72.88 },
    { lat: 19.072, lng: 72.874 },
  ],
  [
    { lat: 19.062, lng: 72.865 },
    { lat: 19.066, lng: 72.858 },
    { lat: 19.07, lng: 72.862 },
    { lat: 19.068, lng: 72.87 },
    { lat: 19.064, lng: 72.872 },
  ],
  [
    { lat: 19.088, lng: 72.888 },
    { lat: 19.092, lng: 72.892 },
    { lat: 19.094, lng: 72.898 },
    { lat: 19.09, lng: 72.9 },
    { lat: 19.086, lng: 72.894 },
  ],
]

// Haversine distance formula
export function haversineDistance(a: LatLng, b: LatLng): number {
  const R = 6371 // Earth's radius in km
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const lat1 = (a.lat * Math.PI) / 180
  const lat2 = (b.lat * Math.PI) / 180

  const sinDLat = Math.sin(dLat / 2)
  const sinDLng = Math.sin(dLng / 2)
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
  return R * c
}

// Find nearest available ambulance to a given location
export function findNearestAmbulance(
  location: LatLng,
  ambulances: Ambulance[]
): Ambulance | null {
  const available = ambulances.filter((a) => a.available)
  if (available.length === 0) return null

  let nearest = available[0]
  let minDist = haversineDistance(location, nearest)

  for (let i = 1; i < available.length; i++) {
    const dist = haversineDistance(location, available[i])
    if (dist < minDist) {
      minDist = dist
      nearest = available[i]
    }
  }
  return nearest
}

// Find nearest hospital to a given location
export function findNearestHospital(
  location: LatLng,
  hospitals: Hospital[]
): Hospital | null {
  const withBeds = hospitals.filter((h) => h.traumaBeds > 0 || h.erBeds > 0)
  if (withBeds.length === 0) return null

  let nearest = withBeds[0]
  let minDist = haversineDistance(location, nearest)

  for (let i = 1; i < withBeds.length; i++) {
    const dist = haversineDistance(location, withBeds[i])
    if (dist < minDist) {
      minDist = dist
      nearest = withBeds[i]
    }
  }
  return nearest
}

// Generate intermediate points between two positions for smooth animation
export function interpolatePositions(
  from: LatLng,
  to: LatLng,
  steps: number
): LatLng[] {
  const positions: LatLng[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    positions.push({
      lat: from.lat + (to.lat - from.lat) * t,
      lng: from.lng + (to.lng - from.lng) * t,
    })
  }
  return positions
}
