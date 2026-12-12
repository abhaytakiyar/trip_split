import { useEffect, useState } from 'react';
import { Users, FileUp, HandCoins } from 'lucide-react';
import { AppFooter } from './ui';
import { haptic } from '../lib/format';

const TITLES = [
  "let's go places!", 'where to next?', 'adventure awaits!', 'ready for takeoff?', 'the road is calling!',
  'pack light, dream big!', "let's make memories!", 'the mountains are calling!', 'beach or hills today?',
  'time to wander!', "let's chase sunsets!", 'your next escape starts here!'
];

const NOTES = [
  "Every great trip starts with good company. Pack your bags, round up the gang, and chase sunsets. We'll quietly keep track of who paid for what, so the only thing you split is the fun. 🌅",
  'Somewhere between the window seat and the last chai stop, the best stories are written. Go write yours, and leave the "who owes whom" to us. ☕',
  "Road trips, red-eye flights, and 3 AM maggi: the gang's all here. You handle the playlist; we'll handle the bills. 🎶",
  'Collect sunsets, street food and inside jokes, not awkward money talks. Every rupee gets split fair and square, automatically. 🍜',
  "The best views come after the hardest climbs. The best trips come with zero 'bro, you still owe me' messages. We've got that covered. 🏔️",
  'Your passport to stress-free trips is here. Drop the statement, snap the moment, and get back to the beach. 🏖️',
  'Plans change, flights get delayed, but your expense sheet will always be on time. Go explore; we\u2019ll do the math. ✈️',
  'From dhabas to duty-free, every spend finds its place. Travel more, calculate less. 🛣️',
  'Good friends, great food, and a fair split: the holy trinity of every legendary trip. Let\u2019s make this one count. 🙌',
  'Life is short and the world is wide. Go see more of it with your favourite people, and let us keep the receipts. 🌍',
  'Backpacks ready? Snacks packed? Someone definitely forgot their charger. Whatever happens, the money part is sorted. 🎒',
  'Leave footprints, take pictures, and split everything fairly with one tap. Happy travels, explorer! 📸',
  'Whether it\u2019s a weekend getaway or a month-long adventure, every trip deserves zero money drama. That\u2019s our job. 🧭',
  'Wanderlust activated. Turn on vacation mode, turn off the mental math. Let\u2019s roll! 🚐'
];

const QUOTES = [
  ['The world is a book, and those who do not travel read only one page.', 'Saint Augustine'],
  ['Travel is the only thing you buy that makes you richer.', 'Anonymous'],
  ['Collect moments, not things.', 'Anonymous'],
  ['Not all those who wander are lost.', 'J.R.R. Tolkien'],
  ['Adventure is worthwhile in itself.', 'Amelia Earhart'],
  ['Life is short and the world is wide.', 'Simon Raven'],
  ['Jobs fill your pocket, adventures fill your soul.', 'Jaime Lyn Beatty'],
  ['To travel is to live.', 'Hans Christian Andersen'],
  ['Once a year, go someplace you\u2019ve never been before.', 'Dalai Lama'],
  ['A journey is best measured in friends, rather than miles.', 'Tim Cahill'],
  ['We travel not to escape life, but for life not to escape us.', 'Anonymous']
];

const SCENES = [
  { plane: '✈️', clouds: ['☁️', '☁️'], spot: '🌍' },
  { plane: '✈️', clouds: ['☁️', '🌤️'], spot: '🏝️' },
  { plane: '🛩️', clouds: ['☁️', '☁️'], spot: '🏔️' },
  { plane: '✈️', clouds: ['🌥️', '☁️'], spot: '🗼' },
  { plane: '🎈', clouds: ['☁️', '☁️'], spot: '🏕️' },
  { plane: '✈️', clouds: ['☁️', '⭐'], spot: '🌋' }
];

/** Random index that differs from the one shown last time for this list. */
function pick(list, key) {
  const last = Number(localStorage.getItem(`tripsplit-last-${key}`));
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === last) i = (i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  return i;
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Night owl mode 🌙';
  if (h < 12) return 'Good morning ☀️';
  if (h < 17) return 'Good afternoon 🌤️';
  if (h < 21) return 'Good evening 🌆';
  return 'Good night 🌙';
}

export default function Welcome({ user, onDone }) {
  const first = (user.displayName || user.email || 'traveller').split(/[\s@]/)[0];
  const isNew = Boolean(user.metadata?.creationTime) && user.metadata.creationTime === user.metadata.lastSignInTime;
  const [idx] = useState(() => ({
    title: pick(TITLES, 'title'), note: pick(NOTES, 'note'), quote: pick(QUOTES, 'quote'), scene: pick(SCENES, 'scene')
  }));
  // Remember what was actually shown so the next login gets something different.
  useEffect(() => {
    Object.entries(idx).forEach(([k, v]) => localStorage.setItem(`tripsplit-last-${k}`, String(v)));
  }, [idx]);
  const c = { title: TITLES[idx.title], note: NOTES[idx.note], quote: QUOTES[idx.quote], scene: SCENES[idx.scene] };

  return (
    <div className="welcome">
      <div className="welcome-sky">
        <svg className="welcome-path" viewBox="0 0 400 160" preserveAspectRatio="none" aria-hidden="true">
          <path d="M-10 140 C 90 40, 180 150, 260 70 S 380 20, 420 30" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="2 12" strokeLinecap="round" />
        </svg>
        <span className="welcome-plane" aria-hidden="true">{c.scene.plane}</span>
        <span className="welcome-cloud c1" aria-hidden="true">{c.scene.clouds[0]}</span>
        <span className="welcome-cloud c2" aria-hidden="true">{c.scene.clouds[1]}</span>
        <span className="welcome-globe" aria-hidden="true">{c.scene.spot}</span>
      </div>

      <div className="welcome-body">
        <p className="welcome-kicker">{isNew ? 'Welcome aboard' : 'Welcome back'} · {greeting()}</p>
        <h1 className="welcome-title">Hey {first}, <span>{c.title}</span></h1>
        <p className="welcome-note">{c.note}</p>

        <blockquote className="welcome-quote">
          “{c.quote[0]}”<cite>— {c.quote[1]}</cite>
        </blockquote>

        <div className="welcome-steps">
          <div style={{ animationDelay: '0.15s' }}><span><Users size={18} /></span><div><b>Create a trip</b><small>Invite friends with a code or link</small></div></div>
          <div style={{ animationDelay: '0.3s' }}><span><FileUp size={18} /></span><div><b>Add or import spends</b><small>Type them in or drop a bank statement</small></div></div>
          <div style={{ animationDelay: '0.45s' }}><span><HandCoins size={18} /></span><div><b>Settle in one tap</b><small>See who owes whom and pay via UPI</small></div></div>
        </div>

        <button className="btn primary block welcome-cta" onClick={() => { haptic(20); onDone(); }}>
          {isNew ? "Let's start the journey 🚀" : "Let's continue the journey 🚀"}
        </button>
      </div>

      <AppFooter />
    </div>
  );
}
