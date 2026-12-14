import { useEffect, useRef, useState } from 'react';
import { Clock3 } from 'lucide-react';

function partsFromValue(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(value || '');
  if (!match) return { hour24: 12, minute: 0 };
  const hour24 = Number(match[1]);
  const minute = Number(match[2]);
  if (hour24 < 0 || hour24 > 23 || minute < 0 || minute > 59) return { hour24: 12, minute: 0 };
  return { hour24, minute };
}

function displayTime(value) {
  const { hour24, minute } = partsFromValue(value);
  const hour = hour24 % 12 || 12;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${period}`;
}

export default function TimePicker({ label = 'Time', value, onChange, required = false }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const dialog = useRef(null);
  const initial = partsFromValue(value);
  const [hour24, setHour24] = useState(initial.hour24);
  const [minute, setMinute] = useState(initial.minute);

  useEffect(() => {
    if (!open) return undefined;
    const element = dialog.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, [open]);

  useEffect(() => {
    if (open) {
      const parts = partsFromValue(value);
      setHour24(parts.hour24);
      setMinute(parts.minute);
    }
  }, [open, value]);

  const close = () => {
    if (dialog.current?.open) dialog.current.close();
    setOpen(false);
    trigger.current?.focus();
  };
  const save = () => {
    onChange(`${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
    close();
  };
  const setNow = () => {
    const now = new Date();
    setHour24(now.getHours());
    setMinute(now.getMinutes());
  };
  const hour12 = hour24 % 12 || 12;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const setPeriod = (next) => {
    if (next === period) return;
    setHour24((hour12 % 12) + (next === 'PM' ? 12 : 0));
  };

  return (
    <div className="field time-field">
      <span>{label}</span>
      <button ref={trigger} type="button" className="input time-trigger" aria-label={`${label}: ${value ? displayTime(value) : 'Choose time'}`}
        aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <span>{value ? displayTime(value) : 'Choose time'}</span><Clock3 size={18} aria-hidden="true" />
      </button>
      {open && (
        <dialog ref={dialog} className="time-dialog" aria-label={`Choose ${label.toLowerCase()}`}
          onClick={(event) => { if (event.target === event.currentTarget) close(); }}
          onCancel={(event) => { event.preventDefault(); close(); }}>
          <div className="time-content">
            <div className="time-heading">
              <strong>{label}</strong>
              <button type="button" className="link" onClick={close}>Close</button>
            </div>
            <div className="time-display" aria-live="polite">
              {String(hour12).padStart(2, '0')}<span>:</span>{String(minute).padStart(2, '0')}
              <small>{period}</small>
            </div>
            <div className="time-columns">
              <div className="time-column time-hour-grid" aria-label="Hour">
                {Array.from({ length: 12 }, (_, index) => index + 1).map((hour) => (
                  <button type="button" key={hour}
                    className={hour === hour12 ? 'on' : ''}
                    onClick={() => setHour24((hour % 12) + (period === 'PM' ? 12 : 0))}>
                    {String(hour).padStart(2, '0')}
                  </button>
                ))}
              </div>
              <div className="time-column time-minute-grid" aria-label="Minute">
                {Array.from({ length: 12 }, (_, index) => index * 5).map((item) => (
                  <button type="button" key={item}
                    className={item === minute ? 'on' : ''}
                    onClick={() => setMinute(item)}>
                    {String(item).padStart(2, '0')}
                  </button>
                ))}
              </div>
              <div className="time-period" aria-label="AM or PM">
                {['AM', 'PM'].map((item) => (
                  <button type="button" key={item} className={item === period ? 'on' : ''} onClick={() => setPeriod(item)}>{item}</button>
                ))}
              </div>
            </div>
            <div className="time-footer">
              {!required && <button type="button" className="link" onClick={() => { onChange(''); close(); }}>Clear</button>}
              <button type="button" className="link" onClick={setNow}>Now</button>
              <button type="button" className="btn primary" onClick={save}>Done</button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
