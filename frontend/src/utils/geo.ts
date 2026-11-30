import { CITY_CENTRES, SAUDI_CITIES } from '../config/app.config';

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle distance in kilometres */
export function distanceKm([lat1, lng1]: [number, number], [lat2, lng2]: [number, number]): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/** The listed city closest to a point, with how far away it is */
export function nearestCity(point: [number, number]): { city: (typeof SAUDI_CITIES)[number]; km: number } {
  return SAUDI_CITIES.map((city) => ({ city, km: distanceKm(point, CITY_CENTRES[city]) })).reduce((best, next) => (next.km < best.km ? next : best));
}
