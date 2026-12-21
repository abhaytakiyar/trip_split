function validPoint(lat, lng) {
  return Number.isFinite(lat) && lat >= -90 && lat <= 90 && Number.isFinite(lng) && lng >= -180 && lng <= 180;
}

export function directionsUrl(place) {
  if (!validPoint(place?.lat, place?.lng)) throw new Error('Invalid destination.');
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('destination', `${place.lat},${place.lng}`);
  return url.href;
}

export async function nearbyPlaces(place, category, apiKey, signal) {
  if (!validPoint(place?.lat, place?.lng)) throw new Error('Invalid location.');
  if (!['catering', 'tourism.sights', 'accommodation', 'commercial'].includes(category)) throw new Error('Invalid place category.');
  if (!apiKey?.trim()) throw new Error('Nearby search is not configured.');
  const url = new URL('https://api.geoapify.com/v2/places');
  url.searchParams.set('categories', category);
  url.searchParams.set('filter', `circle:${place.lng},${place.lat},3000`);
  url.searchParams.set('bias', `proximity:${place.lng},${place.lat}`);
  url.searchParams.set('limit', '10');
  url.searchParams.set('apiKey', apiKey.trim());
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(response.status === 429 ? 'Nearby search quota exceeded. Try again later.' : `Nearby search failed (${response.status}).`);
  const data = await response.json();
  if (!Array.isArray(data?.features)) throw new Error('Invalid nearby search response.');
  return data.features.flatMap((feature) => {
    const [lng, lat] = feature.geometry?.coordinates || [];
    const name = feature.properties?.name || feature.properties?.address_line1;
    if (typeof name !== 'string' || !name.trim() || !validPoint(lat, lng)) return [];
    return [{ name: name.slice(0, 100), address: typeof feature.properties.formatted === 'string' ? feature.properties.formatted.slice(0, 200) : '', lat, lng }];
  });
}

export async function routeBetweenStops(stops, mode, apiKey, signal) {
  if (!Array.isArray(stops) || stops.length < 2 || stops.length > 20 || stops.some((place) => !validPoint(place?.lat, place?.lng))) {
    throw new Error('Choose between 2 and 20 valid stops.');
  }
  if (!['drive', 'walk', 'bicycle'].includes(mode)) throw new Error('Invalid travel mode.');
  if (!apiKey?.trim()) throw new Error('Route planning is not configured.');
  const url = new URL('https://api.geoapify.com/v1/routing');
  url.searchParams.set('waypoints', stops.map((place) => `${place.lat},${place.lng}`).join('|'));
  url.searchParams.set('mode', mode);
  url.searchParams.set('apiKey', apiKey.trim());
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(response.status === 429 ? 'Route quota exceeded. Try again later.' : `Route request failed (${response.status}).`);
  const data = await response.json();
  const feature = data?.features?.[0];
  const geometry = feature?.geometry;
  const lines = geometry?.type === 'MultiLineString' ? geometry.coordinates
    : geometry?.type === 'LineString' ? [geometry.coordinates] : null;
  if (!Array.isArray(lines) || !lines.length || lines.some((line) => !Array.isArray(line) || line.length < 2
    || line.some((point) => !Array.isArray(point) || !validPoint(point[1], point[0])))) {
    throw new Error('No valid route was returned.');
  }
  const { distance, time } = feature.properties || {};
  if (!Number.isFinite(distance) || distance < 0 || !Number.isFinite(time) || time < 0) throw new Error('Invalid route details.');
  return { geometry: { type: 'MultiLineString', coordinates: lines }, distance, time };
}
