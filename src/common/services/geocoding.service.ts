import { Injectable, Logger } from '@nestjs/common';

export interface GeocodedLocation {
  lat: number;
  lng: number;
  displayName: string;
}

@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);
  private readonly cache = new Map<string, GeocodedLocation | null>();

  /** Resolves a city or street address using OpenStreetMap Nominatim (no hardcoded coords). */
  async geocode(query?: string | null): Promise<GeocodedLocation | null> {
    const cleaned = (query || '').trim();
    if (!cleaned) return null;

    const cacheKey = cleaned.toLowerCase();
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey) ?? null;
    }

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(cleaned)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'HealthSphere/1.0 (Unified Health Intelligence Platform)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) {
        this.logger.warn(`Nominatim returned HTTP ${res.status} for "${cleaned}"`);
        return null;
      }

      const data: unknown = await res.json();
      if (!Array.isArray(data) || data.length === 0) {
        this.cache.set(cacheKey, null);
        return null;
      }

      const first = data[0] as { lat?: string; lon?: string; display_name?: string };
      const lat = Number(first.lat);
      const lng = Number(first.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        this.cache.set(cacheKey, null);
        return null;
      }

      const result: GeocodedLocation = {
        lat,
        lng,
        displayName: first.display_name || cleaned,
      };
      this.cache.set(cacheKey, result);
      return result;
    } catch (err) {
      this.logger.warn(`Geocoding lookup failed for "${cleaned}": ${(err as Error).message}`);
      return null;
    }
  }

  /** Great-circle distance in kilometers between two WGS84 points. */
  haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Number((R * c).toFixed(1));
  }
}
