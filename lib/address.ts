export type AddressLike = {
  houseFlat: string;
  building?: string | null;
  street: string;
  area: string;
  city: string;
  state?: string | null;
  pincode: string;
};

export function formatAddress(address: AddressLike): string {
  return [
    address.houseFlat,
    address.building,
    address.street,
    address.area,
    address.city,
    address.state,
    address.pincode,
  ]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(', ');
}

export function googleMapsDirectionsUrl(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`;
}

export function googleMapsPinUrl(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

export function plusCode(latitude: number, longitude: number): string {
  return `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
}
