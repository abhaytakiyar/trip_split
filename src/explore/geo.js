export const TAGS = ['Hills', 'Beaches', 'Heritage', 'Food', 'Adventure', 'International'];
export const TAG_COLORS = {
  Hills: '#3B6D11', Beaches: '#0F6E56', Heritage: '#854F0B',
  Food: '#993C1D', Adventure: '#534AB7', International: '#993556'
};
export const MAX_LOCATIONS = 20;

export function mapPreviewPadding(height, filtersBottom, previewTop) {
  const top = Math.min(Math.max(0, filtersBottom + 12), Math.max(0, height - 1));
  const bottom = Math.min(Math.max(0, height - previewTop + 12), Math.max(0, height - top - 1));
  return { top, bottom, left: 0, right: 0 };
}

function validCoordinates(place) {
  return typeof place.lat === 'number' && Number.isFinite(place.lat) && place.lat >= -90 && place.lat <= 90
    && typeof place.lng === 'number' && Number.isFinite(place.lng) && place.lng >= -180 && place.lng <= 180;
}

export function placeKey(place) {
  return place ? JSON.stringify([place.lat, place.lng, place.placeName || '']) : '';
}

export function placeExpenseSummary(expenses, place) {
  const key = placeKey(place);
  const matching = expenses.filter((expense) => expense.type !== 'settlement' && expense.place && placeKey(expense.place) === key);
  return { count: matching.length, total: matching.reduce((sum, expense) => sum + Math.round(Number(expense.amount) * 100), 0) / 100 };
}

export function tripLocations(trip) {
  if ('locations' in trip) return Array.isArray(trip.locations) ? trip.locations.map((place) => place?.point
    ? { lat: place.point.latitude, lng: place.point.longitude, placeName: place.placeName }
    : place).filter((place) => place && validCoordinates(place)) : [];
  return validCoordinates(trip) ? [{ lat: trip.lat, lng: trip.lng, placeName: trip.placeName || '' }] : [];
}

export function hasLocation(trip) {
  return tripLocations(trip).length > 0;
}

export function tripPlaceEntries(trips) {
  return trips.flatMap((trip) => {
    const places = tripLocations(trip);
    const occurrences = new Map();
    return (places.length ? places : [null]).map((place) => {
      const key = JSON.stringify([trip.id, place?.lat ?? null, place?.lng ?? null, place?.placeName ?? '']);
      const occurrence = occurrences.get(key) || 0;
      occurrences.set(key, occurrence + 1);
      return { id: JSON.stringify([key, occurrence]), trip, place };
    });
  });
}

export function placeSearchResults(data) {
  if (!Array.isArray(data?.features)) throw new Error('Invalid place search response.');
  return data.features.map((feature) => {
    const [lng, lat] = feature.geometry?.coordinates || [];
    const properties = feature.properties || {};
    const name = (properties.formatted || [...new Set([properties.name, properties.city, properties.state, properties.country].filter(Boolean))].join(', ')).slice(0, 100);
    return { name, lat, lng };
  }).filter((place) => place.name && validCoordinates(place)).slice(0, 5);
}

export function searchTrips(trips, query) {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return [];
  return tripPlaceEntries(trips).filter(({ trip, place }) => [trip.name, place?.placeName, !('locations' in trip) ? trip.placeName : '']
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
  if ('locations' in data) {
    if (!Array.isArray(data.locations) || data.locations.length > MAX_LOCATIONS) throw new Error(`Choose up to ${MAX_LOCATIONS} places.`);
    const places = new Set();
    for (const place of data.locations) {
      if (!place || typeof place !== 'object' || Array.isArray(place)
        || Object.keys(place).sort().join(',') !== 'lat,lng,placeName'
        || typeof place.placeName !== 'string' || place.placeName.length > 100 || !validCoordinates(place)) {
        throw new Error('Invalid saved place.');
      }
      const key = JSON.stringify([place.lat, place.lng, place.placeName]);
      if (places.has(key)) throw new Error('This place has already been added.');
      places.add(key);
    }
  }
}

export function tripFeatures(trips) {
  return {
    type: 'FeatureCollection',
    features: tripPlaceEntries(trips).filter(({ place }) => place).map(({ id, trip, place }) => ({
      type: 'Feature', id,
      properties: { id, name: typeof trip.name === 'string' ? trip.name : '', color: TAG_COLORS[trip.tag] || '#777777' },
      geometry: { type: 'Point', coordinates: [place.lng, place.lat] }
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
    if (!samples[trip.id] || ['lat', 'lng', 'placeName', 'tag', 'locations'].some((key) => key in trip)) return trip;
    return { ...trip, ...samples[trip.id] };
  });
}
