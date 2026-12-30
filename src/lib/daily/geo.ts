/** Places, routes and distances from OpenStreetMap services: free, no key. */

export type Point = { lat: number; lon: number };
export type Place = Point & { name: string; address?: string };
export type Route = { meters: number; seconds: number; line: [number, number][] };

export const MODES = { car: 'routed-car', bicycle: 'routed-bike', walking: 'routed-foot' } as const;
export type Mode = keyof typeof MODES;

/** OpenStreetMap tags of what people look for */
export const CATEGORIES = {
  petrol_pump: 'amenity=fuel',
  ev_charging: 'amenity=charging_station',
  atm: 'amenity=atm',
  bank: 'amenity=bank',
  hospital: 'amenity=hospital',
  clinic: 'amenity=clinic',
  pharmacy: 'amenity=pharmacy',
  police: 'amenity=police',
  restaurant: 'amenity=restaurant',
  cafe: 'amenity=cafe',
  hotel: 'tourism=hotel',
  supermarket: 'shop=supermarket',
  mall: 'shop=mall',
  parking: 'amenity=parking',
  mechanic: 'shop=car_repair',
  bus_stop: 'highway=bus_stop',
  railway_station: 'railway=station',
  school: 'amenity=school',
  gym: 'leisure=fitness_centre',
  park: 'leisure=park',
  temple: 'amenity=place_of_worship',
  toilet: 'amenity=toilets',
} as const;
export type Category = keyof typeof CATEGORIES;

const HEADERS = { 'User-Agent': 'jarvis-assistant/1.0' };
const INDIA: Point = { lat: 22.5, lon: 79 };

async function getJson(url: string, timeoutMs = 8_000, init?: RequestInit) {
  const response = await fetch(url, { ...init, headers: HEADERS, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`${new URL(url).hostname}: status ${response.status}`);
  return response.json();
}

/** What the browser sent as the position of the user. */
export function readPoint(value: unknown): Point | undefined {
  const { lat, lon } = (value ?? {}) as Partial<Point>;
  const valid = typeof lat === 'number' && typeof lon === 'number' && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return valid ? { lat, lon } : undefined;
}

/** Straight line in meters */
export function straightDistance(a: Point, b: Point): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(radians(b.lat - a.lat) / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lon - a.lon) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const formatDistance = (meters: number) =>
  meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(meters < 100_000 ? 1 : 0)} km`;

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

type PhotonFeature = { properties: Record<string, string | undefined>; geometry: { coordinates: [number, number] } };

function toPlace({ properties: p, geometry }: PhotonFeature): Place {
  const [lon, lat] = geometry.coordinates;
  const parts = [p.street, p.district, p.city, p.state, p.country].filter((part) => part && part !== p.name);
  return { lat, lon, name: p.name ?? p.street ?? p.city ?? 'Unknown place', address: [...new Set(parts)].join(', ') };
}

export async function findPlace(query: string, near?: Point): Promise<Place | null> {
  const { lat, lon } = near ?? INDIA;
  const params = new URLSearchParams({ q: query, limit: '1', lang: 'en', lat: String(lat), lon: String(lon), zoom: near ? '10' : '4' });
  const data = (await getJson(`https://photon.komoot.io/api/?${params}`)) as { features: PhotonFeature[] };
  return data.features[0] ? toPlace(data.features[0]) : null;
}

export async function describePoint({ lat, lon }: Point): Promise<Place | null> {
  const data = (await getJson(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&lang=en`)) as { features: PhotonFeature[] };
  return data.features[0] ? { ...toPlace(data.features[0]), lat, lon } : null;
}

/** The fastest way first, then other ways if there are any. */
export async function findRoutes(from: Point, to: Point, mode: Mode): Promise<Route[]> {
  const url = `https://routing.openstreetmap.de/${MODES[mode]}/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=simplified&geometries=geojson&alternatives=true`;
  const data = (await getJson(url, 15_000)) as {
    routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
  };
  return (data.routes ?? []).map(({ distance, duration, geometry }) => ({
    meters: distance,
    seconds: duration,
    line: geometry.coordinates.map(([lon, lat]) => [lat, lon]),
  }));
}

type OsmElement = Partial<Point> & { center?: Point; tags?: Record<string, string> };
export type NearbyPlace = Place & { meters: number; phone?: string; hours?: string };

/** Nearest first; the same place is often on the map as a point and as a building. */
export function sortNearby(elements: OsmElement[], from: Point, label: string, limit = 8): NearbyPlace[] {
  const places = elements.flatMap(({ lat, lon, center, tags = {} }) => {
    const point = readPoint(center ?? { lat, lon });
    if (!point) return [];
    return {
      ...point,
      name: tags.name ?? tags['name:en'] ?? tags.brand ?? tags.operator ?? label,
      address: [tags['addr:street'], tags['addr:suburb'], tags['addr:city']].filter(Boolean).join(', ') || undefined,
      phone: tags.phone ?? tags['contact:phone'],
      hours: tags.opening_hours,
      meters: straightDistance(from, point),
    };
  });
  places.sort((a, b) => a.meters - b.meters);
  return places
    .filter((place, index) => !places.slice(0, index).some((other) => other.name === place.name && straightDistance(other, place) < 60))
    .slice(0, limit);
}

export async function findNearby(category: Category, from: Point, radiusMeters: number): Promise<NearbyPlace[]> {
  const [key, value] = CATEGORIES[category].split('=');
  const query = `[out:json][timeout:12];nwr[${key}=${value}](around:${Math.round(radiusMeters)},${from.lat},${from.lon});out tags center 400;`;
  const body = new URLSearchParams({ data: query });
  let lastError: unknown;
  // These free servers are sometimes busy
  for (const host of ['overpass-api.de', 'overpass.private.coffee']) {
    try {
      const data = (await getJson(`https://${host}/api/interpreter`, 14_000, { method: 'POST', body })) as { elements: OsmElement[] };
      return sortNearby(data.elements, from, category.replace('_', ' '));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
