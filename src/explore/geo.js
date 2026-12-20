export const TAGS = ['Hills', 'Beaches', 'Heritage', 'Food', 'Adventure', 'International'];
export const TAG_COLORS = {
  Hills: '#3B6D11', Beaches: '#0F6E56', Heritage: '#854F0B',
  Food: '#993C1D', Adventure: '#534AB7', International: '#993556'
};

export function hasLocation(trip) {
  return typeof trip.lat === 'number' && Number.isFinite(trip.lat) && trip.lat >= -90 && trip.lat <= 90
    && typeof trip.lng === 'number' && Number.isFinite(trip.lng) && trip.lng >= -180 && trip.lng <= 180;
}

export function placeSearchResults(data) {
  if (!Array.isArray(data?.features)) throw new Error('Invalid place search response.');
  return data.features.map((feature) => {
    const [lng, lat] = feature.geometry?.coordinates || [];
    const properties = feature.properties || {};
    const name = (properties.formatted || [...new Set([properties.name, properties.city, properties.state, properties.country].filter(Boolean))].join(', ')).slice(0, 100);
    return { name, lat, lng };
  }).filter((place) => place.name && hasLocation(place)).slice(0, 5);
}

export function searchTrips(trips, query) {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return [];
  return trips.filter((trip) => [trip.name, trip.placeName]
    .some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(term)));
}

export function validateLocation(data) {
  for (const [key, limit] of [['lat', 90], ['lng', 180]]) {
    if (key in data && data[key] !== null && (typeof data[key] !== 'number' || !Number.isFinite(data[key]) || Math.abs(data[key]) > limit)) {
      throw new Error(`Invalid ${key}.`);
    }
  }
  if ('placeName' in data && (typeof data.placeName !== 'string' || data.placeName.length > 100)) throw new Error('Invalid place name.');
  if ('tag' in data && !['', ...TAGS].includes(data.tag)) throw new Error('Invalid trip tag.');
}

export function tripFeatures(trips) {
  return {
    type: 'FeatureCollection',
    features: trips.filter(hasLocation).map((trip) => ({
      type: 'Feature', id: trip.id,
      properties: { id: trip.id, name: typeof trip.name === 'string' ? trip.name : '', color: TAG_COLORS[trip.tag] || '#777777' },
      geometry: { type: 'Point', coordinates: [trip.lng, trip.lat] }
    }))
  };
}

export function demoLocations(trips, demo) {
  if (!demo) return trips;
  const samples = {
    'goa-demo': { lat: 15.4909, lng: 73.8278, placeName: 'Goa, India', tag: 'Beaches' },
    'feature-test-demo': { lat: 32.2396, lng: 77.1887, placeName: 'Manali, India', tag: 'Hills' }
  };
  return trips.map((trip) => {
    if (!samples[trip.id] || ['lat', 'lng', 'placeName', 'tag'].some((key) => key in trip)) return trip;
    return { ...trip, ...samples[trip.id] };
  });
}
