import { NextResponse } from 'next/server';
import { apiError, handleApiError } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import type { GeocodeAddress } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NOMINATIM_HEADERS = {
  'User-Agent': 'FruitBowl/1.0 (hello@fruitbowl.in)',
  'Accept-Language': 'en-IN,en;q=0.8',
};

function googleKey(): string | undefined {
  return process.env.GOOGLE_MAPS_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || undefined;
}

function fromNominatim(address: Record<string, string | undefined>, displayName?: string): GeocodeAddress {
  const street = [address.house_number, address.road].filter(Boolean).join(' ');
  return {
    street: street || address.road || undefined,
    area: address.suburb || address.neighbourhood || address.residential || address.city_district || address.quarter || undefined,
    city: address.city || address.town || address.village || address.municipality || address.state_district || undefined,
    state: address.state || undefined,
    pincode: address.postcode || undefined,
    label: displayName,
  };
}

type GoogleResult = {
  formatted_address?: string;
  address_components?: Array<{ long_name: string; types: string[] }>;
};

function fromGoogle(result: GoogleResult): GeocodeAddress {
  const pick = (...types: string[]): string | undefined => {
    for (const type of types) {
      const part = result.address_components?.find((component) => component.types.includes(type));
      if (part) return part.long_name;
    }
    return undefined;
  };
  const houseNumber = pick('street_number');
  const route = pick('route');
  const premise = pick('premise', 'subpremise');
  return {
    street: [premise, houseNumber, route].filter(Boolean).join(' ') || route || undefined,
    area: pick('sublocality_level_1', 'sublocality', 'neighborhood', 'locality'),
    city: pick('locality', 'administrative_area_level_2'),
    state: pick('administrative_area_level_1'),
    pincode: pick('postal_code'),
    label: result.formatted_address,
  };
}

async function reverseWithGoogle(lat: number, lng: number, key: string): Promise<GeocodeAddress | null> {
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(key)}&language=en&region=in`;
    const response = await fetch(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!response.ok) return null;
    const data = (await response.json()) as { status?: string; results?: GoogleResult[] };
    if (data.status !== 'OK' || !data.results?.length) return null;
    const mapped = fromGoogle(data.results[0]);
    const cityPart = data.results.find((result) => result.address_components?.some((c) => c.types.includes('locality')));
    if (cityPart) {
      const locality = fromGoogle(cityPart);
      if (locality.city) mapped.city = locality.city;
    }
    return mapped;
  } catch {
    return null;
  }
}

async function reverseWithNominatim(lat: number, lng: number): Promise<GeocodeAddress | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat}&lon=${lng}`;
    const response = await fetch(url, { headers: NOMINATIM_HEADERS, signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!response.ok) return null;
    const data = (await response.json()) as { address?: Record<string, string | undefined>; display_name?: string; error?: string };
    if (!data.address) return null;
    return fromNominatim(data.address, data.display_name);
  } catch {
    return null;
  }
}

/** GET /api/geo/reverse?lat=..&lng=.. — turns a map pin into address fields. */
export async function GET(request: Request) {
  try {
    await requireApiUser(['CUSTOMER', 'ADMIN']);
    const url = new URL(request.url);
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return apiError('Valid latitude and longitude are required.', 422);
    }

    const key = googleKey();
    let address: GeocodeAddress | null = null;
    if (key) address = await reverseWithGoogle(lat, lng, key);
    if (!address) address = await reverseWithNominatim(lat, lng);
    if (!address) return apiError('Could not find an address for this pin. Please type it below.', 502);

    return NextResponse.json({ ok: true, address });
  } catch (error) {
    return handleApiError(error);
  }
}
