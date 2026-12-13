import { isoDate } from './tripDates.js';

export function calendarDate(value) {
  const iso = isoDate(value);
  return iso && iso.slice(0, 4) !== '0000' ? new Date(`${iso}T12:00:00Z`) : null;
}

export function dateISO(date) {
  const year = date.getUTCFullYear();
  return year >= 1 && year <= 9999 ? date.toISOString().slice(0, 10) : null;
}

export function moveMonth(iso, offset) {
  const date = calendarDate(iso);
  if (!date) return null;
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const year = date.getUTCFullYear();
  if (year < 1 || year > 9999) return null;
  const month = date.getUTCMonth();
  date.setUTCMonth(month + 1, 0);
  const lastDay = date.getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return dateISO(date);
}

export function moveDay(iso, offset) {
  const date = calendarDate(iso);
  if (!date) return null;
  date.setUTCDate(date.getUTCDate() + offset);
  return dateISO(date);
}

export function calendarDays(iso) {
  const date = calendarDate(iso);
  if (!date) return [];
  date.setUTCDate(1);
  const firstOffset = date.getUTCDay();
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const weeks = Math.ceil((firstOffset + end.getUTCDate()) / 7);
  date.setUTCDate(1 - firstOffset);
  return Array.from({ length: weeks * 7 }, () => {
    const day = dateISO(date);
    date.setUTCDate(date.getUTCDate() + 1);
    return day;
  });
}

export function clampCalendarDate(value, min, max) {
  if (min && value < min) return min;
  if (max && value > max) return max;
  return value;
}
