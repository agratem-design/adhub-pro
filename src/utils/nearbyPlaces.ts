/**
 * Named places (shops, mosques, pharmacies, …) around a point WITH their coordinates,
 * so they can be drawn on a map and clicked to copy the name.
 * Sources: Google Places (New) searchNearby, then OpenStreetMap Overpass as a free fallback,
 * plus landmarks the team saved before (local memory, no coordinates).
 */
import { getLandmarksFromMemory, isGenericLocationName } from '@/utils/geocoding';

export interface NearbyPlace {
  name: string;
  lat: number;
  lng: number;
  distanceM: number;
  kind?: string;
  source: 'google' | 'osm';
}

export interface NearbyPlacesResult {
  places: NearbyPlace[];
  /** saved landmark names near this point (no coordinates) */
  remembered: string[];
}

const GOOGLE_KEY: string | undefined = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
const CACHE = new Map<string, { at: number; value: NearbyPlacesResult }>();
const INFLIGHT = new Map<string, Promise<NearbyPlacesResult>>();
const CACHE_MS = 10 * 60 * 1000;
let googleCooldownUntil = 0;
let overpassCooldownUntil = 0;

export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

async function fromGoogle(lat: number, lng: number, radius: number): Promise<NearbyPlace[]> {
  if (!GOOGLE_KEY || Date.now() < googleCooldownUntil) return [];
  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': GOOGLE_KEY,
        'X-Goog-FieldMask': 'places.displayName,places.location,places.primaryTypeDisplayName',
      },
      body: JSON.stringify({
        locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius } },
        rankPreference: 'DISTANCE',
        maxResultCount: 20,
        languageCode: 'ar',
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 429 || res.status === 403) {
      googleCooldownUntil = Date.now() + 30 * 60 * 1000;
      return [];
    }
    if (!res.ok) return [];
    const data = await res.json();
    return (data.places || [])
      .map((p: any): NearbyPlace | null => {
        const name = p.displayName?.text?.trim();
        const pLat = p.location?.latitude;
        const pLng = p.location?.longitude;
        if (!name || typeof pLat !== 'number' || typeof pLng !== 'number') return null;
        return { name, lat: pLat, lng: pLng, distanceM: distanceMeters(lat, lng, pLat, pLng), kind: p.primaryTypeDisplayName?.text, source: 'google' };
      })
      .filter(Boolean) as NearbyPlace[];
  } catch {
    return [];
  }
}

async function fromOverpass(lat: number, lng: number, radius: number): Promise<NearbyPlace[]> {
  if (Date.now() < overpassCooldownUntil) return [];
  const q = `[out:json][timeout:10];nwr(around:${radius},${lat},${lng})["name"][~"^(amenity|shop|tourism|leisure|office|healthcare|craft|building)$"~"."];out center 80;`;
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(q),
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) {
      if (res.status === 429 || res.status >= 500) overpassCooldownUntil = Date.now() + 5 * 60 * 1000;
      return [];
    }
    const data = await res.json();
    return (data.elements || [])
      .map((el: any): NearbyPlace | null => {
        const name = (el.tags?.['name:ar'] || el.tags?.name || '').trim();
        const pLat = el.lat ?? el.center?.lat;
        const pLng = el.lon ?? el.center?.lon;
        if (!name || typeof pLat !== 'number' || typeof pLng !== 'number') return null;
        const kind = el.tags?.amenity || el.tags?.shop || el.tags?.office || el.tags?.tourism;
        return { name, lat: pLat, lng: pLng, distanceM: distanceMeters(lat, lng, pLat, pLng), kind, source: 'osm' };
      })
      .filter(Boolean) as NearbyPlace[];
  } catch {
    return [];
  }
}

/** Places within `radius` meters, nearest first, de-duplicated by name. */
export async function fetchNearbyPlaces(lat: number, lng: number, radius = 300): Promise<NearbyPlacesResult> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)},${radius}`;
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    // distances are relative to the requested point, not the cached one
    return {
      remembered: hit.value.remembered,
      places: hit.value.places
        .map(p => ({ ...p, distanceM: distanceMeters(lat, lng, p.lat, p.lng) }))
        .sort((a, b) => a.distanceM - b.distanceM),
    };
  }
  if (INFLIGHT.has(key)) return INFLIGHT.get(key)!;

  const job = (async () => {
    const [google, osm] = await Promise.all([fromGoogle(lat, lng, radius), fromOverpass(lat, lng, radius)]);
    const seen = new Set<string>();
    const places = [...google, ...osm]
      .filter(p => !isGenericLocationName(p.name))
      .sort((a, b) => a.distanceM - b.distanceM)
      .filter(p => {
        const k = p.name.replace(/\s+/g, ' ').toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 40);
    const remembered = getLandmarksFromMemory(lat, lng).filter(n => !seen.has(n.toLowerCase()));
    const value = { places, remembered };
    CACHE.set(key, { at: Date.now(), value });
    return value;
  })().finally(() => INFLIGHT.delete(key));

  INFLIGHT.set(key, job);
  return job;
}
