import { calendarDate } from '../lib/calendar.js';
import { validateLocation } from './geo.js';

export function validateItineraryDay(date, stops) {
  if (!calendarDate(date)) throw new Error('Choose a valid itinerary date.');
  if (!Array.isArray(stops) || stops.length > 20) throw new Error('A day can have at most 20 stops.');
  for (const stop of stops) validateLocation({ locations: [stop] });
}
