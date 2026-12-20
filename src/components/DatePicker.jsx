import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { calendarDate, calendarDays, clampCalendarDate, moveDay, moveMonth } from '../lib/calendar';
import { CustomSelect } from './ui';

const locale = undefined;
const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
const displayDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
const weekdayName = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
const weekdays = Array.from({ length: 7 }, (_, index) => weekdayName.format(new Date(Date.UTC(2024, 0, 7 + index))));

function localToday() {
  const date = new Date();
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function DatePicker({ label, value, onChange, min, max, required = false, error }) {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState('');
  const trigger = useRef(null);
  const dialog = useRef(null);
  const focusDay = useRef(false);
  const minimum = calendarDate(min) ? min : '';
  const maximum = calendarDate(max) ? max : '';
  const selected = calendarDate(value);
  const shown = calendarDate(focused);

  const openCalendar = () => {
    const initial = selected ? value : localToday();
    focusDay.current = true;
    setFocused(clampCalendarDate(initial, minimum, maximum));
    setOpen(true);
  };
  const closeCalendar = () => {
    if (dialog.current?.open) dialog.current.close();
    setOpen(false);
    trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    const element = dialog.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, [open]);

  useEffect(() => {
    if (!open || !focusDay.current) return;
    dialog.current?.querySelector(`[data-date="${focused}"]`)?.focus();
    focusDay.current = false;
  }, [focused, open]);

  const changeFocus = (date, focus = false) => {
    if (!date) return;
    focusDay.current = focus;
    const next = clampCalendarDate(date, minimum, maximum);
    if (next === focused && focus) dialog.current?.querySelector(`[data-date="${next}"]`)?.focus();
    else setFocused(next);
  };

  const changeMonth = (offset, focus = false) => changeFocus(moveMonth(focused, offset), focus);
  const choose = (date) => { onChange(date); closeCalendar(); };
  const onDayKey = (event) => {
    const current = event.currentTarget.dataset.date;
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (event.key in offsets) {
      event.preventDefault();
      changeFocus(moveDay(current, offsets[event.key]), true);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const weekday = calendarDate(current).getUTCDay();
      changeFocus(moveDay(current, event.key === 'Home' ? -weekday : 6 - weekday), true);
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      changeFocus(moveMonth(current, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1)), true);
    }
  };

  const year = shown?.getUTCFullYear();
  const month = shown?.getUTCMonth();
  const years = shown ? Array.from({ length: Math.min(9999, year + 100) - Math.max(1, year - 100) + 1 }, (_, index) => Math.max(1, year - 100) + index) : [];
  const days = shown ? calendarDays(focused) : [];
  const today = localToday();

  return (
    <div className="field date-field">
      <span>{label}</span>
      <button ref={trigger} type="button" className={`input date-trigger ${error ? 'date-invalid' : ''}`}
        aria-label={`${label}: ${selected ? displayDate.format(selected) : 'Choose date'}`} aria-haspopup="dialog"
        aria-expanded={open} aria-invalid={Boolean(error)} onClick={openCalendar}>
        <span>{selected ? displayDate.format(selected) : 'Choose date'}</span><CalendarDays size={18} aria-hidden="true" />
      </button>
      {error && <small className="error" role="alert">{error}</small>}
      {open && shown && (
        <dialog ref={dialog} className="calendar-dialog" aria-label={`Choose ${label.toLowerCase()}`}
          onClick={(event) => { event.stopPropagation(); if (event.target === event.currentTarget) closeCalendar(); }}
          onCancel={(event) => { event.preventDefault(); closeCalendar(); }}
          onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeCalendar(); } }}>
          <div className="calendar-content">
            <div className="calendar-heading"><strong>{label}</strong><button type="button" className="link" onClick={closeCalendar}>Close</button></div>
            <div className="calendar-nav">
              <button type="button" className="calendar-nav-button" aria-label="Previous month" onClick={() => changeMonth(-1)}
                disabled={!moveMonth(focused, -1) || (minimum && moveMonth(focused, -1).slice(0, 7) < minimum.slice(0, 7))}><ChevronLeft size={20} /></button>
              <CustomSelect ariaLabel="Month" value={String(month)}
                onChange={(value) => changeMonth(Number(value) - month)}
                options={Array.from({ length: 12 }, (_, index) => {
                  const date = new Date(Date.UTC(2024, index, 1));
                  return { value: String(index), label: monthName.format(date) };
                })} />
              <CustomSelect ariaLabel="Year" value={String(year)}
                onChange={(value) => changeMonth((Number(value) - year) * 12)}
                options={years.map((item) => ({ value: String(item), label: String(item) }))} />
              <button type="button" className="calendar-nav-button" aria-label="Next month" onClick={() => changeMonth(1)}
                disabled={!moveMonth(focused, 1) || (maximum && moveMonth(focused, 1).slice(0, 7) > maximum.slice(0, 7))}><ChevronRight size={20} /></button>
            </div>
            <div role="grid" aria-label={`${monthName.format(shown)} ${year}`} className="calendar-grid">
              <div role="row" className="calendar-row">
                {weekdays.map((day, index) => <span key={index} role="columnheader" className="calendar-weekday">{day}</span>)}
              </div>
              {Array.from({ length: days.length / 7 }, (_, week) => (
                <div role="row" className="calendar-row" key={week}>
                  {days.slice(week * 7, week * 7 + 7).map((day, index) => {
                    const date = calendarDate(day);
                    const disabled = !date || Boolean(minimum && day < minimum) || Boolean(maximum && day > maximum);
                    return <div role="gridcell" aria-selected={day === value} key={day || `empty-${index}`}>
                      {date && <button type="button" data-date={day} disabled={disabled} tabIndex={day === focused ? 0 : -1}
                        className={`calendar-day ${date.getUTCMonth() !== month ? 'outside' : ''} ${day === value ? 'selected' : ''}`}
                        aria-label={fullDate.format(date)} aria-current={day === today ? 'date' : undefined}
                        onKeyDown={onDayKey} onClick={() => choose(day)}>
                        {date.getUTCDate()}
                      </button>}
                    </div>;
                  })}
                </div>
              ))}
            </div>
            <div className="calendar-footer">
              {!required && value && <button type="button" className="link" onClick={() => choose('')}>Clear</button>}
              <button type="button" className="link" disabled={Boolean((minimum && today < minimum) || (maximum && today > maximum))}
                onClick={() => choose(today)}>Today</button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
