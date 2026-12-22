import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NOMINATIM_HEADERS = {
  'User-Agent': 'FruitBowl/1.0 (hello@fruitbowl.in)',
  'Accept-Language': 'en-IN,en;q=0.8',
};

function googleKey(): string | undefined {
  return process.env.GOOGLE_MAPS_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || undefined;
}

export type PlaceResult = {
  label: string;
  latitude: number;
  longitude: number;
};

async function searchWithGoogle(query: string, key: string): Promise<PlaceResult[] | null> {
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&key=${encodeURIComponent(key)}&components=country:IN&language=en&region=in`;
    const response = await fetch(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!response.ok) return null;
    const data = (await response.json()) as { status?: string; results?: Array<{ formatted_address?: string; geometry?: { location?: { lat: number; lng: number } } }> };
    if (data.status !== 'OK' || !data.results) return null;
    return data.results
      .filter((result) => result.geometry?.location)
      .slice(0, 5)
      .map((result) => ({
        label: result.formatted_address ?? query,
        latitude: result.geometry!.location!.lat,
        longitude: result.geometry!.location!.lng,
      }));
  } catch {
    return null;
  }
}

async function searchWithNominatim(query: string): Promise<PlaceResult[]> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=0&limit=5&countrycodes=in&q=${encodeURIComponent(query)}`;
    const response = await fetch(url, { headers: NOMINATIM_HEADERS, signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!response.ok) return [];
    const data = (await response.json()) as Array<{ display_name?: string; lat?: string; lon?: string }>;
    return data
      .map((item) => ({ label: item.display_name ?? query, latitude: Number(item.lat), longitude: Number(item.lon) }))
      .filter((item) => Number.isFinite(item.latitude) && Number.isFinite(item.longitude));
  } catch {
    return [];
  }
}

/** GET /api/geo/search?q=.. — address/area lookup for the map pin picker. */
export async function GET(request: Request) {
  try {
    await requireApiUser(['CUSTOMER', 'ADMIN']);
    const url = new URL(request.url);
    const query = (url.searchParams.get('q') ?? '').trim();
    if (query.length < 3) return NextResponse.json({ ok: true, results: [] as PlaceResult[] });

    const key = googleKey();
    let results: PlaceResult[] | null = null;
    if (key) results = await searchWithGoogle(query, key);
    if (!results) results = await searchWithNominatim(query);
    return NextResponse.json({ ok: true, results: results.slice(0, 5) });
  } catch (error) {
    return handleApiError(error);
  }
}
