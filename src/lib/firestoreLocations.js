import { GeoPoint } from 'firebase/firestore';

export function encodeTripLocations(data) {
  if (!('locations' in data)) return data;
  return { ...data, locations: data.locations.map(({ lat, lng, placeName }) => ({ point: new GeoPoint(lat, lng), placeName })) };
}
