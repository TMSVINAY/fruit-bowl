/** Plain data shapes shared between server components and client components. */

export type AddressRecord = {
  id: string;
  label: string;
  fullName: string;
  mobile: string;
  houseFlat: string;
  building: string | null;
  street: string;
  area: string;
  city: string;
  state: string | null;
  pincode: string;
  landmark: string | null;
  latitude: number;
  longitude: number;
  isDefault: boolean;
};

export function toAddressRecord(address: AddressRecord): AddressRecord {
  return {
    id: address.id,
    label: address.label,
    fullName: address.fullName,
    mobile: address.mobile,
    houseFlat: address.houseFlat,
    building: address.building ?? null,
    street: address.street,
    area: address.area,
    city: address.city,
    state: address.state ?? null,
    pincode: address.pincode,
    landmark: address.landmark ?? null,
    latitude: Number(address.latitude),
    longitude: Number(address.longitude),
    isDefault: Boolean(address.isDefault),
  };
}

export type PlanRecord = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  durationType: string;
  bowlSize: string;
  deliveryDays: number;
  price: number;
  isActive: boolean;
  sortOrder: number;
};

export type GeocodeAddress = {
  street?: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
  label?: string;
};

export type ApiFailure = { ok: false; error?: string };
export type ApiSuccess = { ok: true; [key: string]: unknown };
export type ApiResponse = ApiFailure | ApiSuccess;

/** POST helper that always sends a JSON body and never throws on non-JSON errors. */
export async function postJson(url: string, body: unknown = {}): Promise<ApiSuccess> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  let data: ApiResponse = { ok: false, error: 'Unexpected server response. Please try again.' };
  try {
    data = (await response.json()) as ApiResponse;
  } catch {
    // keep fallback
  }
  if (!response.ok || !data.ok) {
    throw new Error((!data.ok && data.error) || 'Something went wrong. Please try again.');
  }
  return data;
}

export async function patchJson(url: string, body: unknown): Promise<ApiSuccess> {
  const response = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  let data: ApiResponse = { ok: false, error: 'Unexpected server response. Please try again.' };
  try {
    data = (await response.json()) as ApiResponse;
  } catch {
    // keep fallback
  }
  if (!response.ok || !data.ok) {
    throw new Error((!data.ok && data.error) || 'Something went wrong. Please try again.');
  }
  return data;
}

export async function deleteJson(url: string): Promise<ApiSuccess> {
  const response = await fetch(url, { method: 'DELETE' });
  let data: ApiResponse = { ok: false, error: 'Unexpected server response. Please try again.' };
  try {
    data = (await response.json()) as ApiResponse;
  } catch {
    // keep fallback
  }
  if (!response.ok || !data.ok) {
    throw new Error((!data.ok && data.error) || 'Something went wrong. Please try again.');
  }
  return data;
}
