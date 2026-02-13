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
  hospitalId: string
  available: boolean
}

export interface LatLng {
  lat: number
  lng: number
}

// Fallback center used only when geolocation fails entirely
export const DEFAULT_CENTER: LatLng = { lat: 19.076, lng: 72.8777 }

// Haversine distance formula (returns km)
export function haversineDistance(a: LatLng, b: LatLng): number {
  const R = 6371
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

// Find nearest available ambulance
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

// Find nearest hospital with beds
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

// Generate intermediate points for smooth animation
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

// ---------- Fetch real hospitals from OpenStreetMap Overpass API ----------

interface OverpassElement {
  type: string
  id: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags?: Record<string, string>
}

export async function fetchNearbyHospitals(
  center: LatLng,
  radiusMeters = 10000
): Promise<Hospital[]> {
  const query = `
    [out:json][timeout:10];
    (
      node["amenity"="hospital"](around:${radiusMeters},${center.lat},${center.lng});
      way["amenity"="hospital"](around:${radiusMeters},${center.lat},${center.lng});
      relation["amenity"="hospital"](around:${radiusMeters},${center.lat},${center.lng});
    );
    out center;
  `

  try {
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      body: `data=${encodeURIComponent(query)}`,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    })

    if (!res.ok) throw new Error("Overpass API request failed")

    const data = await res.json() as { elements: OverpassElement[] }
    const elements = data.elements ?? []

    const hospitals: Hospital[] = elements
      .map((el, idx) => {
        const lat = el.lat ?? el.center?.lat
        const lon = el.lon ?? el.center?.lon
        if (lat == null || lon == null) return null

        const name =
          el.tags?.name ?? el.tags?.["name:en"] ?? `Hospital #${idx + 1}`

        return {
          id: `h-${el.id}`,
          name,
          lat,
          lng: lon,
          traumaBeds: 5 + Math.floor(Math.random() * 15),
          erBeds: 3 + Math.floor(Math.random() * 10),
        }
      })
      .filter(Boolean) as Hospital[]

    // Sort by distance from user, take the closest 8
    hospitals.sort(
      (a, b) => haversineDistance(center, a) - haversineDistance(center, b)
    )

    return hospitals.slice(0, 8)
  } catch {
    // Fallback: generate synthetic hospitals around the user's location
    return generateFallbackHospitals(center)
  }
}

function generateFallbackHospitals(center: LatLng): Hospital[] {
  const names = [
    "City Trauma Center",
    "Metro General Hospital",
    "Central Medical Center",
    "District Emergency Hospital",
    "Community Health Center",
  ]
  return names.map((name, i) => {
    const angle = (i / names.length) * Math.PI * 2
    const r = 0.015 + Math.random() * 0.02
    return {
      id: `h-fallback-${i}`,
      name,
      lat: center.lat + r * Math.cos(angle),
      lng: center.lng + r * Math.sin(angle),
      traumaBeds: 5 + Math.floor(Math.random() * 15),
      erBeds: 3 + Math.floor(Math.random() * 10),
    }
  })
}

// Generate one ambulance per hospital, parked at the hospital
export function generateAmbulancesAtHospitals(
  hospitals: Hospital[]
): Ambulance[] {
  return hospitals.map((h, i) => ({
    id: `a-${h.id}`,
    label: `AMB-${String(i + 1).padStart(2, "0")}`,
    lat: h.lat,
    lng: h.lng,
    hospitalId: h.id,
    available: true,
  }))
}

// ---------- Flood zone generation around user ----------
export function generateFloodZones(center: LatLng): LatLng[][] {
  const zones: LatLng[][] = []
  const numZones = 3 + Math.floor(Math.random() * 2)

  for (let z = 0; z < numZones; z++) {
    const angle = (z / numZones) * Math.PI * 2 + Math.random() * 0.5
    const dist = 0.008 + Math.random() * 0.012
    const cx = center.lat + dist * Math.cos(angle)
    const cy = center.lng + dist * Math.sin(angle)

    const numPoints = 5 + Math.floor(Math.random() * 3)
    const zone: LatLng[] = []
    for (let p = 0; p < numPoints; p++) {
      const pAngle = (p / numPoints) * Math.PI * 2
      const pDist = 0.002 + Math.random() * 0.004
      zone.push({
        lat: cx + pDist * Math.cos(pAngle),
        lng: cy + pDist * Math.sin(pAngle),
      })
    }
    zones.push(zone)
  }

  return zones
}
