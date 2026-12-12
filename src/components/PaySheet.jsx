import { useEffect, useRef, useState } from 'react';
import { Copy, CheckCircle2, Smartphone, ExternalLink } from 'lucide-react';
import { siGooglepay, siPhonepe, siPaytm } from 'simple-icons';
import { money, haptic } from '../lib/format';
import { Avatar, Sheet, useToast } from './ui';

const ua = navigator.userAgent;
const isAndroid = /android/i.test(ua);
const isIOS = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);

// Android: target each app by package. iOS: each app's own URL scheme. Logos from Simple Icons (CC0).
const APPS = [
  { id: 'gpay', name: 'Google Pay', color: '#ffffff', fg: '#4285f4', icon: siGooglepay, pkg: 'com.google.android.apps.nbu.paisa.user', ios: 'gpay://upi/pay' },
  { id: 'phonepe', name: 'PhonePe', color: '#5f259f', fg: '#ffffff', icon: siPhonepe, pkg: 'com.phonepe.app', ios: 'phonepe://pay' },
  { id: 'paytm', name: 'Paytm', color: '#ffffff', fg: '#00baf2', icon: siPaytm, pkg: 'net.one97.paytm', ios: 'paytmmp://pay' },
  { id: 'bhim', name: 'BHIM', color: '#ef7d00', letter: 'B', pkg: 'in.org.npci.upiapp', ios: 'bhim://upi/pay' },
  { id: 'cred', name: 'CRED', color: '#1b1b1b', letter: 'C', pkg: 'com.dreamplug.androidapp', ios: 'credpay://upi/pay' },
  { id: 'amazon', name: 'Amazon Pay', color: '#ff9900', letter: 'a', pkg: 'in.amazon.mShop.android.shopping', ios: null }
];

export default function PaySheet({ debt, trip, byId, onClose, onPaid }) {
  return (
    <Sheet open={Boolean(debt)} onClose={onClose} title="Pay now 💸">
      {debt && <PayBody {...{ debt, trip, byId, onPaid }} />}
    </Sheet>
  );
}

function PayBody({ debt, trip, byId, onPaid }) {
  const toast = useToast();
  const to = byId[debt.to];
  const [launched, setLaunched] = useState(false);
  const [amount, setAmount] = useState(debt.amount.toFixed(2));
  const leftAt = useRef(0);

  const query = new URLSearchParams({
    pa: to.upi, pn: to.name, am: Number(amount).toFixed(2), cu: 'INR', tn: `${trip.name} settle-up`.slice(0, 40)
  }).toString();

  // When the user comes back from the payment app, ask whether it went through.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') leftAt.current = Date.now();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const launch = (url) => {
    haptic(15);
    setLaunched(true);
    leftAt.current = 0;
    window.location.href = url;
    // If the page never got hidden, the app most likely isn't installed.
    setTimeout(() => {
      if (!leftAt.current && document.visibilityState === 'visible') toast('Couldn\u2019t open that app \u2014 is it installed?', 'err');
    }, 2000);
  };

  const openApp = (app) => {
    if (isAndroid) {
      const fallback = encodeURIComponent(`https://play.google.com/store/apps/details?id=${app.pkg}`);
      launch(`intent://pay?${query}#Intent;scheme=upi;package=${app.pkg};S.browser_fallback_url=${fallback};end`);
    } else {
      launch(`${app.ios}?${query}`);
    }
  };

  const copy = (text, label) => navigator.clipboard.writeText(text).then(() => toast(`${label} copied 📋`));
  const apps = isIOS ? APPS.filter((a) => a.ios) : APPS;

  return (
    <div className="stack pay">
      <div className="pay-head">
        <Avatar member={to} size={64} />
        <small className="muted">Paying</small>
        <h3>{to.name}</h3>
        <button className="upi-chip" onClick={() => copy(to.upi, 'UPI ID')}>{to.upi} <Copy size={12} /></button>
        <div className="pay-amount">
          <span>₹</span>
          <input type="number" inputMode="decimal" step="0.01" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: `${Math.max(amount.length, 1) + 1}ch` }} />
        </div>
        <small className="muted">for {trip.name}</small>
      </div>

      {isAndroid && (
        <button className="btn primary block" onClick={() => launch(`upi://pay?${query}`)}>
          <Smartphone size={18} /> Choose from all UPI apps
        </button>
      )}

      <small className="muted center-text" style={{ padding: 0 }}>{isAndroid ? 'or open a specific app' : 'Choose your payment app'}</small>
      <div className="pay-apps">
        {apps.map((a) => (
          <button key={a.id} className="pay-app" onClick={() => openApp(a)}>
            <span className="pay-logo" style={{ background: a.color, color: a.fg || '#fff' }}>
              {a.icon
                ? <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d={a.icon.path} /></svg>
                : a.letter}
            </span>
            <small>{a.name}</small>
          </button>
        ))}
        {!isAndroid && (
          <button className="pay-app" onClick={() => launch(`upi://pay?${query}`)}>
            <span className="pay-logo" style={{ background: 'var(--grad)' }}><ExternalLink size={18} /></span>
            <small>Other UPI</small>
          </button>
        )}
      </div>

      {launched && (
        <div className="pay-confirm">
          <b>Did the payment go through?</b>
          <div className="row gap">
            <button className="btn ghost block" onClick={() => setLaunched(false)}>Not yet</button>
            <button className="btn primary block" onClick={() => onPaid({ ...debt, amount: Number(amount) })}><CheckCircle2 size={18} /> Yes, mark paid</button>
          </div>
        </div>
      )}

      <div className="pay-manual">
        <small className="muted">App not opening? Pay manually:</small>
        <div className="row gap">
          <button className="btn ghost tiny block" onClick={() => copy(to.upi, 'UPI ID')}><Copy size={14} /> Copy UPI ID</button>
          <button className="btn ghost tiny block" onClick={() => copy(Number(amount).toFixed(2), 'Amount')}><Copy size={14} /> Copy amount</button>
        </div>
      </div>
    </div>
  );
}
