export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'THB', 'SGD', 'JPY', 'AUD', 'IDR', 'VND', 'LKR', 'NPR'];
export const TRIP_CARD_HEIGHT = 224;

export function money(n, currency = 'INR') {
  const amount = Math.abs(n || 0) < 0.005 ? 0 : n;
  try {
    return new Intl.NumberFormat(currency === 'INR' || currency === 'NPR' ? 'en-IN' : undefined, {
      style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export const todayISO = () => new Date().toISOString().slice(0, 10);

export function prettyDate(iso, opts = { day: 'numeric', month: 'short' }) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString(undefined, opts);
}

export function dayLabel(iso) {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
}

export function daysBetween(a, b) {
  return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
}

export const initials = (name = '?') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('') || '?';

const AVATAR_COLORS = ['#ff4d8d', '#7c5cff', '#00d4ff', '#00e0a4', '#ffb020', '#ff6b3d', '#c04dff', '#3dd6ff'];
export function colorFor(id = '') {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export const THEMES = [
  'linear-gradient(135deg,#ff4d8d,#7c5cff)',
  'linear-gradient(135deg,#00d4ff,#7c5cff)',
  'linear-gradient(135deg,#00e0a4,#00a3ff)',
  'linear-gradient(135deg,#ffb020,#ff4d8d)',
  'linear-gradient(135deg,#ff6b3d,#c04dff)',
  'linear-gradient(135deg,#3dd6ff,#00e0a4)'
];

export const tripBg = (t, { lightCoverOverlay = false } = {}) => (t.cover
  ? `${lightCoverOverlay ? 'var(--cover-photo-overlay)' : 'linear-gradient(180deg, rgba(11,8,32,.15), rgba(11,8,32,.8))'}, url(${t.cover}) center/cover`
  : THEMES[t.theme || 0]);

export const nowTime = () => new Date().toTimeString().slice(0, 5);

export function prettyTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export const haptic = (pattern = 10) => {
  try {
    if (!navigator.vibrate || document.visibilityState !== 'visible') return false;
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
};

export function serializeCSV(rows) {
  const esc = (value) => {
    let text = String(value ?? '');
    if (typeof value === 'string' && (/^[\t\r\n]/.test(text) || /^[\s\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/u.test(text))) {
      text = `'${text}`;
    }
    return `"${text.replace(/"/g, '""')}"`;
  };
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

export function downloadCSV(filename, rows) {
  const csv = serializeCSV(rows);
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
