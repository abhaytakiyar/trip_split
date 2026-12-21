import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Sun, Moon, SunMoon, ChevronDown, Check } from 'lucide-react';
import { colorFor, initials, haptic } from '../lib/format';
import { RELEASE_NOTES } from '../lib/releaseNotes';
import { getThemePref, setThemePref } from '../lib/theme';
import FeedbackForm from './FeedbackForm';

const THEME_OPTS = [['system', 'Auto', SunMoon], ['light', 'Light', Sun], ['dark', 'Dark', Moon]];

export function CustomSelect({ label, value, options, onChange, disabled = false, ariaLabel, className = '' }) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ left: 0, top: 0, width: 0, placement: 'bottom' });
  const wrapper = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const selected = options.find((option) => option.value === value) || options[0];

  const positionMenu = useCallback(() => {
    const triggerRect = trigger.current?.getBoundingClientRect();
    if (!triggerRect) return;
    const estimatedHeight = Math.min(260, options.length * 40 + 12);
    const edge = 12;
    const preferredWidth = Math.max(triggerRect.width, 190);
    const viewportWidth = window.innerWidth;
    const width = Math.min(preferredWidth, viewportWidth - edge * 2);
    let left = triggerRect.left;
    left = Math.max(edge, Math.min(left, viewportWidth - width - edge));
    const roomBelow = window.innerHeight - triggerRect.bottom;
    const placement = roomBelow >= estimatedHeight + edge || roomBelow >= triggerRect.top ? 'bottom' : 'top';
    const top = placement === 'bottom'
      ? triggerRect.bottom + 6
      : Math.max(edge, triggerRect.top - estimatedHeight - 6);
    setMenuPosition({ left, top, width, placement });
  }, [options.length]);

  useEffect(() => {
    if (!open) return undefined;
    positionMenu();
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    const closeOutside = (event) => {
      if (!wrapper.current?.contains(event.target) && !menu.current?.contains(event.target)
        && !event.target.closest('.custom-select-backdrop')) setOpen(false);
    };
    const closeEscape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);
    return () => {
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeEscape);
    };
  }, [open]);

  const choose = (option) => {
    onChange(option.value);
    trigger.current?.blur();
    setOpen(false);
    window.requestAnimationFrame(() => trigger.current?.focus());
  };

  return (
    <div className={`custom-select ${className}`} ref={wrapper}>
      {label && <span className="custom-select-label">{label}</span>}
      <button ref={trigger} type="button" className="input custom-select-trigger" aria-label={ariaLabel || label}
        aria-haspopup="listbox" aria-expanded={open} disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setOpen(true);
            window.requestAnimationFrame(() => {
              const controls = menu.current?.querySelectorAll('[role="option"]');
              const selectedIndex = options.findIndex((option) => option.value === value);
              controls?.[Math.max(selectedIndex, 0)]?.focus();
            });
          }
        }}>
        <span>{selected?.label}</span><ChevronDown size={15} className={open ? 'open' : ''} />
      </button>
      {open && createPortal(<>
        <button type="button" className="custom-select-backdrop" aria-label="Close options" onClick={() => { setOpen(false); trigger.current?.focus(); }} />
        <div ref={menu} className={`custom-select-menu ${menuPosition.placement}`} role="listbox"
        aria-label={`${ariaLabel || label || 'Select'} options`}
        style={{ position: 'fixed', left: menuPosition.left, top: menuPosition.top, right: 'auto', width: menuPosition.width }}>
          <span className="custom-select-sheet-handle" aria-hidden="true" />
          <div className="custom-select-sheet-heading">
            <strong>{label || 'Select option'}</strong>
            <button type="button" onClick={() => { setOpen(false); trigger.current?.focus(); }}>Done</button>
          </div>
        {options.map((option, index) => (
          <button type="button" role="option" aria-selected={option.value === value} key={option.value}
            className={option.value === value ? 'selected' : ''} onClick={() => choose(option)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const offset = event.key === 'ArrowDown' ? 1 : -1;
                const controls = menu.current?.querySelectorAll('[role="option"]');
                controls?.[(index + offset + options.length) % options.length]?.focus();
              }
            }}>
            <span>{option.label}</span>{option.value === value && <Check size={15} />}
          </button>
        ))}
        </div>
      </>, document.body)}
    </div>
  );
}

const shortVersion = (version) => `v${version.split('.').slice(0, 2).join('.')}`;
export const APP_VERSION = shortVersion(__APP_VERSION__);

export function ReleaseHistory({ releases = RELEASE_NOTES }) {
  return (
    <ol className="release-history">
      {releases.map((release, index) => (
        <li className="release-entry" key={release.version}>
          <details open={index === 0}>
            <summary className="release-heading">
              <strong>{shortVersion(release.version)}</strong>
              {index === 0 && <span className="release-latest">Latest</span>}
              {release.date && <time className="muted small" dateTime={release.date}>{release.date}</time>}
              <ChevronDown className="release-chevron" size={18} aria-hidden="true" />
            </summary>
            <ul className="release-changes">
              {release.changes.map((change) => <li key={change}>{change}</li>)}
            </ul>
          </details>
        </li>
      ))}
    </ol>
  );
}

export function ReleaseNotesSheet({ open, onClose }) {
  return (
    <Sheet open={open} onClose={onClose} title="Release notes" autoFocusClose>
      <div className="stack release-notes">
        <ReleaseHistory />
        <FeedbackForm />
      </div>
    </Sheet>
  );
}

export function VersionTag() {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  return (
    <>
      <button ref={trigger} type="button" className="icon-btn version-tag" title={`TripSplit ${APP_VERSION} release notes`}
        aria-label={`Release notes for TripSplit ${APP_VERSION}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {APP_VERSION}
      </button>
      <ReleaseNotesSheet open={open} onClose={close} />
    </>
  );
}

export function AppFooter() {
  return <footer className="app-footer">TripSplit <span aria-hidden="true">·</span> Travel together. Settle fairly.</footer>;
}

/** Compact icon button that cycles Auto → Light → Dark. */
export function ThemeToggle({ light }) {
  const [pref, setPref] = useState(getThemePref);
  const idx = THEME_OPTS.findIndex(([k]) => k === pref);
  const [, label, Icon] = THEME_OPTS[idx];
  const next = () => {
    const [k] = THEME_OPTS[(idx + 1) % THEME_OPTS.length];
    haptic(5); setThemePref(k); setPref(k);
  };
  return (
    <button className={`icon-btn theme-btn ${light ? 'light' : ''}`} onClick={next} aria-label={`Theme: ${label}`} title={`Theme: ${label}`}>
      <Icon size={18} /><small>{label}</small>
    </button>
  );
}

/** Full segmented picker for settings screens. */
export function ThemePicker() {
  const [pref, setPref] = useState(getThemePref);
  return (
    <div className="seg theme-seg">
      {THEME_OPTS.map(([k, label, Icon]) => (
        <button type="button" key={k} className={pref === k ? 'on' : ''} onClick={() => { setThemePref(k); setPref(k); }}>
          <Icon size={14} /> {label}
        </button>
      ))}
    </div>
  );
}

export function Avatar({ member, size = 36, onClick }) {
  const [failedPhoto, setFailedPhoto] = useState(null);
  if (!member) return null;
  const style = { width: size, height: size, fontSize: size * 0.4, background: colorFor(member.id) };
  const photo = member.profileImageOverride || member.photo;
  const content = photo && failedPhoto !== photo
    ? <img className="avatar" src={photo} alt={member.name} style={style} referrerPolicy="no-referrer" onError={() => setFailedPhoto(photo)} />
    : <span className="avatar" style={style}>{initials(member.name)}</span>;
  return onClick
    ? <button type="button" className="avatar-button" onClick={onClick} aria-label={`Preview ${member.name}'s profile picture`}>{content}</button>
    : content;
}

export function Sheet({ open, onClose, title, children, tall, autoFocusClose = false, closeDisabled = false }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className={`sheet ${tall ? 'tall' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} disabled={closeDisabled} aria-label="Close" autoFocus={autoFocusClose}><X size={20} /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function ActionConfirmation({ message, detail, confirmLabel, busy, onConfirm, onCancel, destructive = true }) {
  return (
    <div className="stack">
      <p>{message}</p>
      {detail && <p className="muted small">{detail}</p>}
      <button type="button" className={`btn ${destructive ? 'danger' : 'primary'} block`} disabled={busy} onClick={onConfirm}>
        {busy ? 'Please wait…' : confirmLabel}
      </button>
      <button type="button" className="btn ghost block" autoFocus disabled={busy} onClick={onCancel}>Cancel</button>
    </div>
  );
}

export function Donut({ data, size = 180, stroke = 22, center }) {
  const total = data.reduce((a, d) => a + d.value, 0) || 1;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth={stroke} />
        {data.map((d, i) => {
          const len = (d.value / total) * c;
          const el = (
            <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color} strokeWidth={stroke}
              strokeDasharray={`${Math.max(len - 2, 0)} ${c}`} strokeDashoffset={-offset} strokeLinecap="round"
              transform={`rotate(-90 ${size / 2} ${size / 2})`} className="donut-seg" style={{ animationDelay: `${i * 80}ms` }} />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="donut-center">{center}</div>
    </div>
  );
}

export function Empty({ emoji, title, text, action }) {
  return (
    <div className="empty">
      <div className="empty-emoji">{emoji}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((msg, kind = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

export function Confetti({ fire }) {
  if (!fire) return null;
  const colors = ['#805d68', '#554f8a', '#356b70', '#36735b', '#826640'];
  return (
    <div className="confetti" key={fire}>
      {Array.from({ length: 40 }, (_, i) => (
        <i key={i} style={{
          left: `${Math.random() * 100}%`, background: colors[i % colors.length],
          animationDelay: `${Math.random() * 0.4}s`, transform: `rotate(${Math.random() * 360}deg)`
        }} />
      ))}
    </div>
  );
}
