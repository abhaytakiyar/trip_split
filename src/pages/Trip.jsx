import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Plus, FileUp, HandCoins, ListOrdered, Scale, PieChart, Users, Search, Flag, Share2, Copy,
  Download, Trash2, Pencil, UserPlus, X, LogOut, Camera
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { watchTrip, watchExpenses, updateTrip, deleteTrip, addExpense, uid8 } from '../lib/db';
import { computeBalances, simplifyDebts, shareOf } from '../lib/balances';
import { CATEGORIES } from '../lib/classifier';
import { money, prettyDate, prettyTime, dayLabel, daysBetween, todayISO, nowTime, downloadCSV, haptic, tripBg } from '../lib/format';
import { compressImage } from '../lib/image';
import { Avatar, Donut, Empty, Sheet, useToast, Confetti, ThemePicker, AppFooter } from '../components/ui';
import ExpenseSheet from '../components/ExpenseSheet';
import ImportSheet from '../components/ImportSheet';
import TripForm from '../components/TripForm';
import PaySheet from '../components/PaySheet';

const TABS = [
  ['feed', 'Timeline', ListOrdered],
  ['balances', 'Balances', Scale],
  ['insights', 'Insights', PieChart],
  ['crew', 'Crew', Users]
];

export default function Trip() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [trip, setTrip] = useState(undefined);
  const [expenses, setExpenses] = useState([]);
  const [tab, setTab] = useState('feed');
  const [sheet, setSheet] = useState(null);
  const [editing, setEditing] = useState(null);
  const [preset, setPreset] = useState(null);
  const [fab, setFab] = useState(false);
  const [party, setParty] = useState(0);
  const [paying, setPaying] = useState(null);

  useEffect(() => watchTrip(id, setTrip, () => setTrip(null)), [id]);
  const isMember = trip?.memberUids?.includes(user.uid);
  useEffect(() => (isMember ? watchExpenses(id, setExpenses) : undefined), [id, isMember]);

  const me = trip?.members.find((m) => m.uid === user.uid);
  const byId = useMemo(() => Object.fromEntries((trip?.members || []).map((m) => [m.id, m])), [trip]);
  const bal = useMemo(() => (trip ? computeBalances(trip.members, expenses) : null), [trip, expenses]);
  const debts = useMemo(() => (bal ? simplifyDebts(bal.net) : []), [bal]);
  const spends = expenses.filter((e) => e.type !== 'settlement');
  const total = spends.filter((e) => !e.personal).reduce((a, e) => a + e.amount, 0);

  if (trip === undefined) return <div className="splash"><div className="logo-orb">{'🧳'}</div></div>;
  if (trip === null || !isMember) return (
    <div className="page center"><Empty emoji="🔒" title="Trip not available" text="It was deleted or you're not a member."
      action={<button className="btn primary" onClick={() => nav('/')}>Home</button>} /><AppFooter /></div>
  );

  const cur = trip.currency;
  const closeSheet = (result) => {
    setSheet(null); setEditing(null); setPreset(null);
    if (result === 'settled' && simplifyDebts(computeBalances(trip.members, expenses).net).length <= 1) setParty(Date.now());
  };
  const open = (name, opts = {}) => { haptic(); setFab(false); setEditing(opts.expense || null); setPreset(opts.preset || null); setSheet(name); };

  const recordPaid = async (d) => {
    await addExpense(trip.id, {
      type: 'settlement', title: 'Settlement', amount: d.amount, paidBy: d.from, to: d.to, date: todayISO(), time: nowTime(),
      category: 'other', splits: {}, note: 'Paid via UPI', createdBy: user.uid
    });
    setPaying(null);
    haptic(30);
    toast('Payment recorded 🤝');
    if (debts.length <= 1) setParty(Date.now());
  };

  const today = todayISO();
  const tripDays = daysBetween(trip.startDate, trip.endDate) + 1;
  const dayNo = today < trip.startDate ? 0 : Math.min(daysBetween(trip.startDate, today) + 1, tripDays);
  const myNet = me ? bal.net[me.id] || 0 : 0;

  return (
    <div className="page trip-page">
      <div className={`trip-hero ${trip.cover ? 'has-cover' : ''}`} style={{ background: tripBg(trip) }}>
        <div className="row between">
          <button className="icon-btn light" onClick={() => nav('/')} aria-label="Back"><ArrowLeft size={20} /></button>
          <div className="row gap">
            <button className="icon-btn light" onClick={() => open('editTrip')} aria-label="Edit trip"><Pencil size={18} /></button>
            <button className="icon-btn light" onClick={() => setTab('crew')} aria-label="Invite"><Share2 size={18} /></button>
          </div>
        </div>
        <div className="trip-hero-title">
          <span className="trip-emoji big">{trip.emoji}</span>
          <div>
            <h1>{trip.name}</h1>
            <p>{prettyDate(trip.startDate)} – {prettyDate(trip.endDate)} · {dayNo ? `Day ${dayNo}/${tripDays}` : `${daysBetween(today, trip.startDate)} days to go`}</p>
          </div>
        </div>
        <div className="hero-stats">
          <div><small>Group spend</small><b className="count-up">{money(total, cur, true)}</b></div>
          <div className={myNet >= 0 ? 'pos' : 'neg'}>
            <small>{Math.abs(myNet) < 0.01 ? 'You are' : myNet > 0 ? 'You get back' : 'You owe'}</small>
            <b>{Math.abs(myNet) < 0.01 ? 'Settled ✨' : money(Math.abs(myNet), cur, true)}</b>
          </div>
        </div>
        {trip.budget > 0 && (
          <div className="budget">
            <div className="budget-bar"><i style={{ width: `${Math.min((total / trip.budget) * 100, 100)}%` }} className={total > trip.budget ? 'over' : ''} /></div>
            <small>{Math.round((total / trip.budget) * 100)}% of {money(trip.budget, cur, true)} budget</small>
          </div>
        )}
      </div>

      <div className="action-bar">
        <button onClick={() => open('expense')}><Plus size={20} /><span>Add</span></button>
        <button onClick={() => open('import')}><FileUp size={20} /><span>Import</span></button>
        <button onClick={() => open('expense', { preset: { type: 'settlement', paidBy: me?.id } })}><HandCoins size={20} /><span>Settle</span></button>
      </div>

      <nav className="tabs">
        {TABS.map(([k, label, Icon]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => { haptic(5); setTab(k); }}>
            <Icon size={18} /><span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="tab-body" key={tab}>
        {tab === 'feed' && <Feed {...{ trip, expenses, byId, me, onOpen: (e) => open('expense', { expense: e }), onAdd: () => open('expense'), onImport: () => open('import') }} />}
        {tab === 'balances' && <Balances {...{ trip, bal, debts, byId, me, onPay: setPaying, onSettle: (d) => open('expense', { preset: { type: 'settlement', paidBy: d.from, to: d.to, amount: d.amount } }) }} />}
        {tab === 'insights' && <Insights {...{ trip, spends, bal, byId, total }} />}
        {tab === 'crew' && <Crew {...{ trip, me, user, expenses, bal, toast, nav, onEditTrip: () => open('editTrip') }} />}
      </div>

      {tab === 'feed' && fab && <div className="fab-backdrop" onClick={() => setFab(false)} />}
      {tab === 'feed' && <div className={`fab-wrap ${fab ? 'open' : ''}`}>
        <button className="fab-item" onClick={() => open('import')}><FileUp size={18} /> Import statement</button>
        <button className="fab-item" onClick={() => open('expense', { preset: { type: 'settlement', paidBy: me?.id } })}><HandCoins size={18} /> Record payment</button>
        <button className="fab-item" onClick={() => open('expense')}><Plus size={18} /> Add expense</button>
        <button className="fab" onClick={() => { haptic(); setFab(!fab); }} aria-label="Add"><Plus size={28} /></button>
      </div>}

      <ExpenseSheet open={sheet === 'expense'} onClose={closeSheet} trip={trip} me={me} uid={user.uid} expense={editing} preset={preset} />
      <ImportSheet open={sheet === 'import'} onClose={closeSheet} trip={trip} me={me} uid={user.uid} expenses={expenses} />
      <Sheet open={sheet === 'editTrip'} onClose={() => setSheet(null)} title="Edit trip ✏️" tall>
        <TripForm initial={{ name: trip.name, emoji: trip.emoji, theme: trip.theme || 0, cover: trip.cover || '', currency: trip.currency, startDate: trip.startDate, endDate: trip.endDate, budget: trip.budget || '' }}
          submitLabel="Save changes" onSubmit={async (data) => { await updateTrip(trip.id, data); setSheet(null); toast('Trip updated ✅'); }} />
      </Sheet>
      <PaySheet debt={paying} trip={trip} byId={byId} onClose={() => setPaying(null)} onPaid={recordPaid} />
      <AppFooter />
      <Confetti fire={party} />
    </div>
  );
}

/* ---------------------------------- Timeline ---------------------------------- */
function Feed({ trip, expenses, byId, me, onOpen, onAdd, onImport }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const flaggedCount = expenses.filter((e) => e.flagged).length;

  const list = expenses.filter((e) => {
    if (filter === 'flagged' && !e.flagged) return false;
    if (filter === 'mine' && e.paidBy !== me?.id && !(me && shareOf(e)[me.id])) return false;
    if (filter === 'settle' && e.type !== 'settlement') return false;
    if (CATEGORIES[filter] && e.category !== filter) return false;
    return !q || `${e.title} ${e.note} ${byId[e.paidBy]?.name}`.toLowerCase().includes(q.toLowerCase());
  });
  const groups = list.reduce((acc, e) => { (acc[e.date] ||= []).push(e); return acc; }, {});
  const created = (e) => e.createdAt?.seconds ?? (typeof e.createdAt === 'number' ? e.createdAt / 1000 : 0);
  Object.values(groups).forEach((items) => items.sort((a, b) => (b.time || '').localeCompare(a.time || '') || created(b) - created(a)));

  if (!expenses.length) return (
    <Empty emoji="🧾" title="No expenses yet" text="Add one manually or drop a bank statement and let the magic happen."
      action={<div className="row gap"><button className="btn primary" onClick={onAdd}><Plus size={18} /> Add</button><button className="btn ghost" onClick={onImport}><FileUp size={18} /> Import</button></div>} />
  );

  return (
    <>
      <div className="input-icon"><Search size={16} /><input className="input" placeholder="Search expenses" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="chips scroll">
        <button className={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>All</button>
        {flaggedCount > 0 && <button className={`chip warn ${filter === 'flagged' ? 'on' : ''}`} onClick={() => setFilter('flagged')}><Flag size={12} /> Flagged {flaggedCount}</button>}
        <button className={`chip ${filter === 'mine' ? 'on' : ''}`} onClick={() => setFilter('mine')}>Involving me</button>
        <button className={`chip ${filter === 'settle' ? 'on' : ''}`} onClick={() => setFilter('settle')}>Payments</button>
        {Object.entries(CATEGORIES).filter(([k]) => expenses.some((e) => e.category === k && e.type !== 'settlement')).map(([k, c]) => (
          <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{c.emoji} {c.label.split(' ')[0]}</button>
        ))}
      </div>

      <div className="timeline">
        {Object.entries(groups).map(([date, items]) => {
          const n = daysBetween(trip.startDate, date) + 1;
          const dayTotal = items.filter((e) => e.type !== 'settlement' && !e.personal).reduce((a, e) => a + e.amount, 0);
          return (
            <section key={date} className="day">
              <div className="day-head">
                <span className="day-dot" />
                <div className="grow">
                  <b>{n >= 1 && date <= trip.endDate ? `Day ${n}` : date < trip.startDate ? 'Pre-trip' : 'Post-trip'}</b>
                  <small className="muted"> · {dayLabel(date)}</small>
                </div>
                <small className="muted">{money(dayTotal, trip.currency, true)}</small>
              </div>
              {items.map((e, i) => <ExpenseRow key={e.id} e={e} trip={trip} byId={byId} me={me} onClick={() => onOpen(e)} delay={i} />)}
            </section>
          );
        })}
        {!list.length && <p className="muted center-text">Nothing matches.</p>}
      </div>
    </>
  );
}

function ExpenseRow({ e, trip, byId, me, onClick, delay }) {
  const cur = trip.currency;
  if (e.type === 'settlement') {
    return (
      <button className="exp-row settle" onClick={onClick} style={{ animationDelay: `${delay * 30}ms` }}>
        <span className="cat-emoji" style={{ background: '#00e0a433' }}>🤝</span>
        <div className="grow"><b>{byId[e.paidBy]?.name} paid {byId[e.to]?.name}</b><small className="muted">Settlement{e.time && ` · ${prettyTime(e.time)}`}</small></div>
        <b className="pos">{money(e.amount, cur)}</b>
      </button>
    );
  }
  const cat = CATEGORIES[e.category] || CATEGORIES.other;
  const myShare = me ? shareOf(e)[me.id] || 0 : 0;
  const iPaid = me && e.paidBy === me.id;
  const lent = iPaid ? e.amount - myShare : 0;
  return (
    <button className={`exp-row ${e.flagged ? 'flagged' : ''} ${e.personal ? 'personal' : ''}`} onClick={onClick} style={{ animationDelay: `${delay * 30}ms` }}>
      <span className="cat-emoji" style={{ background: cat.color + '33' }}>{cat.emoji}</span>
      <div className="grow">
        <b className="ellipsis">{e.title}</b>
        <small className="muted">
          {e.time && `${prettyTime(e.time)} · `}{iPaid ? 'You' : byId[e.paidBy]?.name} paid{e.source === 'statement' && ' · 📄'}{e.personal && ' · personal'}
          {e.flagged && <span className="flag-pill"><Flag size={10} /> {e.flagReasons?.[0] || 'Check'}</span>}
        </small>
      </div>
      <div className="amt">
        <b>{money(e.amount, cur)}</b>
        {!e.personal && me && (iPaid
          ? lent > 0.009 && <small className="pos">you lent {money(lent, cur, true)}</small>
          : myShare > 0 && <small className="neg">you owe {money(myShare, cur, true)}</small>)}
      </div>
    </button>
  );
}

/* ---------------------------------- Balances ---------------------------------- */
function Balances({ trip, bal, debts, byId, me, onSettle, onPay }) {
  const cur = trip.currency;
  const max = Math.max(...Object.values(bal.net).map(Math.abs), 1);

  return (
    <>
      <h3 className="section-title">Who owes whom</h3>
      {!debts.length && <Empty emoji="🎉" title="All settled up!" text="Nobody owes anything. Legendary." />}
      <div className="stack">
        {debts.map((d, i) => {
          const mine = me && (d.from === me.id || d.to === me.id);
          const iOwe = me && d.from === me.id && cur === 'INR';
          const hasUpi = Boolean(byId[d.to]?.upi);
          return (
            <div key={i} className={`debt card glass ${mine ? 'mine' : ''}`}>
              <div className="debt-people">
                <Avatar member={byId[d.from]} size={38} />
                <div className="debt-arrow"><small>pays</small><b>{money(d.amount, cur)}</b><i /></div>
                <Avatar member={byId[d.to]} size={38} />
              </div>
              <div className="row between small">
                <span>{d.from === me?.id ? 'You' : byId[d.from]?.name} → {d.to === me?.id ? 'You' : byId[d.to]?.name}</span>
              </div>
              <div className="debt-actions">
                {iOwe && hasUpi && <button type="button" className="btn upi block" onClick={() => onPay(d)}>Pay now</button>}
                <button type="button" className={`btn block ${iOwe && hasUpi ? 'ghost' : 'primary'}`} onClick={() => onSettle(d)}>Mark paid</button>
              </div>
              {iOwe && !hasUpi && <small className="muted">Ask {byId[d.to]?.name} to add their UPI ID in Crew to enable Pay now</small>}
            </div>
          );
        })}
      </div>

      <h3 className="section-title">Net balances</h3>
      <div className="card glass stack">
        {trip.members.map((m) => {
          const v = bal.net[m.id] || 0;
          return (
            <div key={m.id} className="net-row">
              <Avatar member={m} size={30} />
              <span className="grow">{m.name}{m.id === me?.id && ' (you)'}</span>
              <div className="net-bar">
                <i className={v >= 0 ? 'pos' : 'neg'} style={{ width: `${(Math.abs(v) / max) * 50}%`, [v >= 0 ? 'left' : 'right']: '50%' }} />
              </div>
              <b className={v > 0.009 ? 'pos' : v < -0.009 ? 'neg' : 'muted'}>{v > 0.009 ? '+' : ''}{money(v, cur, true)}</b>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ---------------------------------- Insights ---------------------------------- */
function Insights({ trip, spends, bal, byId, total }) {
  const cur = trip.currency;
  const shared = spends.filter((e) => !e.personal);
  if (!shared.length) return <Empty emoji="📊" title="No data yet" text="Insights appear once you add expenses." />;

  const byCat = Object.entries(shared.reduce((a, e) => { a[e.category] = (a[e.category] || 0) + e.amount; return a; }, {}))
    .map(([k, v]) => ({ key: k, value: v, color: (CATEGORIES[k] || CATEGORIES.other).color })).sort((a, b) => b.value - a.value);
  const byDay = shared.reduce((a, e) => { a[e.date] = (a[e.date] || 0) + e.amount; return a; }, {});
  const days = Object.keys(byDay).sort();
  const maxDay = Math.max(...Object.values(byDay));
  const top = [...shared].sort((a, b) => b.amount - a.amount).slice(0, 5);
  const heads = trip.members.length;
  const tripDays = daysBetween(trip.startDate, trip.endDate) + 1;
  const maxPaid = Math.max(...trip.members.map((m) => Math.max(bal.paid[m.id] || 0, bal.consumed[m.id] || 0)), 1);
  const personal = spends.filter((e) => e.personal).reduce((a, e) => a + e.amount, 0);

  return (
    <div className="stack">
      <div className="stat-grid">
        <div className="stat"><small>Per person</small><b>{money(total / heads, cur, true)}</b></div>
        <div className="stat"><small>Per day</small><b>{money(total / tripDays, cur, true)}</b></div>
        <div className="stat"><small>Expenses</small><b>{shared.length}</b></div>
        <div className="stat"><small>Personal tracked</small><b>{money(personal, cur, true)}</b></div>
      </div>

      <div className="card glass">
        <h3>Where the money went</h3>
        <div className="donut-wrap">
          <Donut data={byCat} center={<><small>Total</small><b>{money(total, cur, true)}</b></>} />
          <div className="legend">
            {byCat.map((c) => (
              <div key={c.key}><i style={{ background: c.color }} />{CATEGORIES[c.key]?.emoji} {CATEGORIES[c.key]?.label}<b>{Math.round((c.value / total) * 100)}%</b></div>
            ))}
          </div>
        </div>
      </div>

      <div className="card glass">
        <h3>Daily burn 🔥</h3>
        <div className="bars">
          {days.map((d) => (
            <div key={d} className="bar-col" title={`${d}: ${money(byDay[d], cur)}`}>
              <small>{money(byDay[d], cur, true).replace(/\.\d+/, '')}</small>
              <i style={{ height: `${(byDay[d] / maxDay) * 100}%` }} />
              <span>{prettyDate(d, { day: 'numeric' })}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="card glass">
        <h3>Paid vs. consumed</h3>
        <div className="stack">
          {trip.members.map((m) => (
            <div key={m.id} className="pvc">
              <div className="row between small"><span><Avatar member={m} size={22} /> {m.name}</span><span className="muted">{money(bal.paid[m.id] || 0, cur, true)} / {money(bal.consumed[m.id] || 0, cur, true)}</span></div>
              <div className="pvc-bar"><i className="paid" style={{ width: `${((bal.paid[m.id] || 0) / maxPaid) * 100}%` }} /></div>
              <div className="pvc-bar"><i className="used" style={{ width: `${((bal.consumed[m.id] || 0) / maxPaid) * 100}%` }} /></div>
            </div>
          ))}
          <div className="row gap small muted"><span><i className="key paid" /> Paid</span><span><i className="key used" /> Consumed</span></div>
        </div>
      </div>

      <div className="card glass">
        <h3>Biggest splurges 💸</h3>
        {top.map((e, i) => (
          <div key={e.id} className="top-row"><span className="rank">#{i + 1}</span><span className="grow ellipsis">{CATEGORIES[e.category]?.emoji} {e.title}</span><small className="muted">{byId[e.paidBy]?.name}</small><b>{money(e.amount, cur, true)}</b></div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------- Crew ---------------------------------- */
function Crew({ trip, me, user, expenses, bal, toast, nav, onEditTrip }) {
  const [newName, setNewName] = useState('');
  const [editMember, setEditMember] = useState(null);
  const link = `${location.origin}/join/${trip.joinCode}`;
  const cur = trip.currency;

  const share = async () => {
    const text = `Join "${trip.name}" on TripSplit ✈️\nCode: ${trip.joinCode}\n${link}`;
    if (navigator.share) { try { await navigator.share({ title: trip.name, text, url: link }); } catch { /* dismissed */ } }
    else { await navigator.clipboard.writeText(text); toast('Invite copied 📋'); }
  };

  const setMembers = (members) => updateTrip(trip.id, { members });

  const addMember = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await setMembers([...trip.members, { id: uid8(), name: newName.trim(), uid: null, photo: null, upi: '' }]);
    setNewName(''); toast('Added 👋');
  };

  const removeMember = async (m) => {
    const used = expenses.some((e) => e.paidBy === m.id || e.to === m.id || (e.splits && e.splits[m.id]));
    if (used) return toast(`${m.name} has expenses — can't remove`, 'err');
    if (!confirm(`Remove ${m.name}?`)) return;
    await updateTrip(trip.id, { members: trip.members.filter((x) => x.id !== m.id), memberUids: trip.memberUids.filter((u) => u !== m.uid) });
  };

  const saveMember = async (id, patch) => {
    const upi = (patch.upi || '').trim();
    if (upi && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upi)) return toast('UPI ID looks invalid', 'err');
    await setMembers(trip.members.map((m) => (m.id === id ? { ...m, ...patch, name: patch.name.trim() || m.name, upi } : m)));
    setEditMember(null);
    toast('Saved ✅');
  };

  const exportCSV = () => {
    const byId = Object.fromEntries(trip.members.map((m) => [m.id, m.name]));
    const rows = [['Date', 'Title', 'Category', 'Amount', 'Currency', 'Paid by', 'Type', 'Personal', 'Flagged', ...trip.members.map((m) => `Share: ${m.name}`)]];
    [...expenses].reverse().forEach((e) => {
      const s = e.type === 'settlement' ? {} : shareOf(e);
      rows.push([e.date, e.type === 'settlement' ? `${byId[e.paidBy]} → ${byId[e.to]}` : e.title, e.category, e.amount, cur, byId[e.paidBy], e.type, e.personal ? 'yes' : '', e.flagged ? 'yes' : '',
        ...trip.members.map((m) => (s[m.id] ? s[m.id].toFixed(2) : ''))]);
    });
    rows.push([]);
    rows.push(['Net balance', ...trip.members.map((m) => `${m.name}: ${(bal.net[m.id] || 0).toFixed(2)}`)]);
    downloadCSV(`${trip.name.replace(/\W+/g, '_')}.csv`, rows);
  };

  const leave = async () => {
    if (Math.abs(bal.net[me.id] || 0) > 0.01) return toast('Settle your balance before leaving', 'err');
    if (!confirm('Leave this trip?')) return;
    await updateTrip(trip.id, { memberUids: trip.memberUids.filter((u) => u !== user.uid), members: trip.members.map((m) => (m.id === me.id ? { ...m, uid: null } : m)) });
    nav('/');
  };

  return (
    <div className="stack">
      <div className="card glass invite">
        <small className="muted">Invite code</small>
        <div className="code">{trip.joinCode}</div>
        <div className="row gap">
          <button className="btn primary block" onClick={share}><Share2 size={18} /> Share invite</button>
          <button className="btn ghost" onClick={() => navigator.clipboard.writeText(link).then(() => toast('Link copied 📋'))}><Copy size={18} /></button>
        </div>
      </div>

      <div className="card glass stack">
        <h3>Travellers ({trip.members.length})</h3>
        <small className="muted">Tap anyone to edit name, photo or UPI</small>
        {trip.members.map((m) => (
          <div key={m.id} className="member-row">
            <button className="member-tap" onClick={() => setEditMember(m)}>
              <Avatar member={m} size={42} />
              <div className="grow">
                <b>{m.name}{m.id === me?.id && ' (you)'}</b>
                <small className="muted">{m.upi ? `UPI: ${m.upi}` : m.uid ? 'Joined' : 'Not joined yet'}</small>
              </div>
              <Pencil size={16} className="muted" />
            </button>
            {!m.uid && <button className="icon-btn" onClick={() => removeMember(m)} aria-label="Remove"><X size={16} /></button>}
          </div>
        ))}
        <form className="row gap" onSubmit={addMember}>
          <input className="input" placeholder="Add someone by name" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} />
          <button className="btn ghost"><UserPlus size={18} /></button>
        </form>
      </div>

      {me && (
        <button className="card glass member-tap" onClick={() => setEditMember(me)}>
          <Avatar member={me} size={48} />
          <div className="grow"><b>Your profile</b><small className="muted">Change your photo, name & UPI ID</small></div>
          <Camera size={20} />
        </button>
      )}

      <div className="card glass stack">
        <h3>Trip</h3>
        <div className="row between"><span className="small muted">Appearance</span><ThemePicker /></div>
        <button className="btn ghost block" onClick={onEditTrip}><Pencil size={18} /> Edit trip details & cover</button>
        <button className="btn ghost block" onClick={exportCSV}><Download size={18} /> Export to CSV / Excel</button>
        {trip.createdBy === user.uid
          ? <button className="btn danger block" onClick={async () => { if (confirm('Delete this trip for everyone? This cannot be undone.')) { await deleteTrip(trip); nav('/'); } }}><Trash2 size={18} /> Delete trip</button>
          : <button className="btn danger block" onClick={leave}><LogOut size={18} /> Leave trip</button>}
      </div>

      <Sheet open={Boolean(editMember)} onClose={() => setEditMember(null)} title={editMember?.id === me?.id ? 'Your profile' : `Edit ${editMember?.name || ''}`}>
        {editMember && <MemberForm key={editMember.id} member={editMember} onSave={(patch) => saveMember(editMember.id, patch)} toast={toast} />}
      </Sheet>
    </div>
  );
}

function MemberForm({ member, onSave, toast }) {
  const [m, setM] = useState({ name: member.name, upi: member.upi || '', photo: member.photo || null });
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { setM({ ...m, photo: await compressImage(f, { width: 160, height: 160, square: true, quality: 0.8 }) }); }
    catch (err) { toast(err.message, 'err'); }
  };
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSave(m); } finally { setBusy(false); } }}>
      <div className="avatar-edit">
        <Avatar member={{ ...member, ...m }} size={110} />
        <label className="avatar-cam" aria-label="Change photo">
          <Camera size={18} />
          <input type="file" accept="image/*" className="visually-hidden" onChange={pick} />
        </label>
      </div>
      {m.photo && <button type="button" className="link small center-text" onClick={() => setM({ ...m, photo: null })}>Remove photo</button>}
      <label className="field"><span>Name</span><input className="input" value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} maxLength={40} required /></label>
      <label className="field"><span>UPI ID (friends can pay in 1 tap)</span><input className="input" placeholder="name@okicici" value={m.upi} onChange={(e) => setM({ ...m, upi: e.target.value })} autoCapitalize="none" autoCorrect="off" /></label>
      <button className="btn primary block" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
