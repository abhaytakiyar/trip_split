import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Plus, FileUp, ListOrdered, Scale, PieChart, Users, Search, Flag, Share2, Copy,
  Download, Pencil, UserPlus, X, LogOut, MoreHorizontal, Trash2, UserRound, Check
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { watchTrip, watchExpenses, watchPayments, recordPayment, reviewPayment, updateTrip, deleteTrip, ensureInvite, changeTripAccess, reassignGuestTransactions, watchJoinRequests, reviewJoinRequest, uid8 } from '../lib/db';
import { computeBalances, simplifyDebts, shareOf } from '../lib/balances';
import { confirmedSettlements, paymentsOf } from '../lib/payments';
import { tripRole, tripIsReadOnly, canManageTrip, canEditExpense, canDeleteExpense, checkMemberLimit } from '../lib/permissions';
import { shareTripInvite } from '../lib/shareTrip';
import { CATEGORIES } from '../lib/classifier';
import { money, prettyDate, prettyTime, dayLabel, daysBetween, todayISO, downloadCSV, haptic, tripBg } from '../lib/format';
import { ActionConfirmation, Avatar, Donut, Empty, Sheet, useToast, Confetti, AppFooter } from '../components/ui';
import ExpenseSheet from '../components/ExpenseSheet';
import ImportSheet from '../components/ImportSheet';
import TripForm from '../components/TripForm';
import ProfileSheet from '../components/ProfileSheet';
import CurrencyInput from '../components/CurrencyInput';
import { useExpenseDrafts } from '../components/ExpenseSync';
import { overlayExpenseDrafts } from '../lib/offlineExpenses';

const TABS = [
  ['feed', 'Timeline', ListOrdered],
  ['balances', 'Balances', Scale],
  ['insights', 'Insights', PieChart],
  ['crew', 'Crew', Users]
];

function payerNames(expense, byId, me) {
  return Object.keys(paymentsOf(expense)).map((id) => id === me?.id ? 'You' : (byId[id]?.name || 'Unknown member')).join(', ');
}

export default function Trip() {
  const { id } = useParams();
  const { user, demo, demoProfile } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [storedTrip, setTrip] = useState(undefined);
  const [serverExpenses, setExpenses] = useState([]);
  const [expenseError, setExpenseError] = useState('');
  const [payments, setPayments] = useState([]);
  const [paymentsLoaded, setPaymentsLoaded] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const drafts = useExpenseDrafts();
  const [tab, setTab] = useState('feed');
  const [sheet, setSheet] = useState(null);
  const [editing, setEditing] = useState(null);
  const [preset, setPreset] = useState(null);
  const [fab, setFab] = useState(false);
  const [party, setParty] = useState(0);
  const [busyTripAction, setBusyTripAction] = useState(false);
  const [pendingTripAction, setPendingTripAction] = useState(null);
  const settingsTrigger = useRef(null);

  const trip = useMemo(() => {
    if (!storedTrip || !demo || !demoProfile) return storedTrip;
    return {
      ...storedTrip,
      members: storedTrip.members.map((member) => member.uid === user.uid ? { ...member, ...demoProfile } : member)
    };
  }, [storedTrip, demo, demoProfile, user.uid]);
  const expenses = useMemo(() => [
    ...overlayExpenseDrafts(serverExpenses, drafts, id),
    ...confirmedSettlements(payments)
  ].sort((a, b) => (b.date || '').localeCompare(a.date || '')), [serverExpenses, drafts, id, payments]);
  useEffect(() => watchTrip(id, setTrip, () => setTrip(null)), [id]);
  const isMember = !trip?.deleted && trip?.memberUids?.includes(user.uid);
  useEffect(() => {
    setExpenses([]); setExpenseError('');
    if (!isMember) return undefined;
    return watchExpenses(id, (items) => { setExpenses(items); setExpenseError(''); }, (error) => setExpenseError(error.message));
  }, [id, isMember]);
  useEffect(() => {
    setPayments([]); setPaymentError(''); setPaymentsLoaded(false);
    if (!isMember) return undefined;
    return watchPayments(id, (items) => { setPayments(items); setPaymentsLoaded(true); },
      (error) => { setPaymentError(error.message); setPaymentsLoaded(true); });
  }, [id, isMember]);

  const me = trip?.members.find((m) => m.uid === user.uid);
  const readOnly = tripIsReadOnly(trip);
  const role = readOnly ? null : tripRole(trip, user.uid);
  const canManage = canManageTrip(role);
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
  const closeSettings = () => { setPendingTripAction(null); setSheet(null); settingsTrigger.current?.focus(); };

  const exportCSV = () => {
    const names = Object.fromEntries(trip.members.map((m) => [m.id, m.name]));
    const rows = [['Date', 'Title', 'Category', 'Amount', 'Currency', 'Paid by', 'Type', 'Personal', 'Flagged', ...trip.members.map((m) => `Share: ${m.name}`)]];
    [...expenses].reverse().forEach((e) => {
      const s = e.type === 'settlement' ? {} : shareOf(e);
      const payers = Object.entries(paymentsOf(e));
      const paidBy = payers.length === 1 ? names[payers[0][0]] : payers.map(([id, amount]) => `${names[id] || 'Unknown member'}: ${amount.toFixed(2)}`).join('; ');
      rows.push([e.date, e.type === 'settlement' ? `${names[e.paidBy]} → ${names[e.to]}` : e.title, e.category, e.amount, cur, paidBy, e.type, e.personal ? 'yes' : '', e.flagged ? 'yes' : '',
        ...trip.members.map((m) => (s[m.id] ? s[m.id].toFixed(2) : ''))]);
    });
    rows.push([]);
    rows.push(['Net balance', ...trip.members.map((m) => `${m.name}: ${(bal.net[m.id] || 0).toFixed(2)}`)]);
    downloadCSV(`${trip.name.replace(/\W+/g, '_')}.csv`, rows);
  };

  const requestLeave = () => {
    if (Math.abs(bal.net[me.id] || 0) > 0.01) return toast('Settle your balance before leaving', 'err');
    setPendingTripAction('leave');
  };

  const confirmTripAction = async () => {
    if (busyTripAction) return;
    if ((pendingTripAction === 'delete' && role !== 'owner')
      || (pendingTripAction === 'leave' && (!role || role === 'owner'))) {
      setPendingTripAction(null);
      return toast('Your trip permissions have changed', 'err');
    }
    if (pendingTripAction === 'leave' && Math.abs(bal.net[me.id] || 0) > 0.01) {
      setPendingTripAction(null);
      return toast('Settle your balance before leaving', 'err');
    }
    setBusyTripAction(true);
    try {
      if (pendingTripAction === 'delete') {
        await deleteTrip(trip.id);
        toast('Trip deleted');
      } else if (pendingTripAction === 'leave') {
        await changeTripAccess(trip.id, 'leave', user.uid);
      } else {
        throw new Error('Unknown trip action');
      }
      nav('/');
    } catch (err) {
      toast(err.message, 'err');
    } finally { setBusyTripAction(false); }
  };

  const today = todayISO();
  const tripDays = daysBetween(trip.startDate, trip.endDate) + 1;
  const dayNo = today < trip.startDate ? 0 : Math.min(daysBetween(trip.startDate, today) + 1, tripDays);
  const myNet = me ? bal.net[me.id] || 0 : 0;
  const owner = trip.ownerId ? trip.members.find((member) => member.uid === trip.ownerId) : null;
  const summary = <>
    <div className="hero-stats">
      <div><small>Group spend</small><b className="count-up">{money(total, cur)}</b></div>
      <div className={myNet >= 0 ? 'pos' : 'neg'}>
        <small>{Math.abs(myNet) < 0.01 ? 'You are' : myNet > 0 ? 'You get back' : 'You owe'}</small>
        <b>{Math.abs(myNet) < 0.01 ? 'Settled ✨' : money(Math.abs(myNet), cur)}</b>
      </div>
    </div>
    {trip.budget > 0 && (
      <div className="budget">
        <div className="budget-bar"><i style={{ width: `${Math.min((total / trip.budget) * 100, 100)}%` }} className={total > trip.budget ? 'over' : ''} /></div>
        <small>{Math.round((total / trip.budget) * 100)}% of {money(trip.budget, cur)} budget</small>
      </div>
    )}
  </>;

  return (
    <div className="page trip-page">
      <div className={`trip-hero ${trip.cover ? 'has-cover' : ''}`} style={{ background: tripBg(trip, { lightCoverOverlay: true }) }}>
        <div className="row between">
          <button className="icon-btn light" onClick={() => nav('/')} aria-label="Back"><ArrowLeft size={20} /></button>
          <div className="row gap">
            {canManage && <button className="icon-btn light" onClick={() => open('editTrip')} aria-label="Edit trip"><Pencil size={18} /></button>}
            {!readOnly && <button className="icon-btn light" onClick={() => setTab('crew')} aria-label="Invite"><Share2 size={18} /></button>}
            <button type="button" ref={settingsTrigger} className="icon-btn light" onClick={() => open('tripSettings')} aria-label="Trip settings" aria-haspopup="dialog"><MoreHorizontal size={20} /></button>
          </div>
        </div>
        <div className="trip-hero-title">
          <span className="trip-emoji big">{trip.emoji}</span>
          <div>
            <h1>{trip.name}</h1>
            <p>{prettyDate(trip.startDate)} – {prettyDate(trip.endDate)} · {dayNo ? `Day ${dayNo}/${tripDays}` : `${daysBetween(today, trip.startDate)} days to go`}</p>
            <p>Trip owner: {owner ? `${owner.name}${owner.uid === user.uid ? ' (you)' : ''}` : 'Unavailable'}</p>
          </div>
        </div>
        {!trip.cover && summary}
      </div>
      {trip.cover && <div className="photo-trip-summary">{summary}</div>}

      {readOnly ? <p className="error">This trip has more than 10 participants and is read-only until it is reviewed.</p>
        : !role && <p className="error">This trip needs an ownership review before changes can be made.</p>}
      {expenseError && <p className="error">Expenses could not be loaded: {expenseError} Balances may be incomplete.</p>}
      <div className="action-bar">
        {role && <>
        <button onClick={() => open('expense')}><Plus size={20} /><span>Add</span></button>
        <button onClick={() => open('import')}><FileUp size={20} /><span>Import</span></button>
        </>}
      </div>

      <nav className="tabs">
        {TABS.map(([k, label, Icon]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => { haptic(5); setTab(k); }}>
            <Icon size={18} /><span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="tab-body" key={tab}>
        {tab === 'feed' && <Feed {...{ trip, expenses, byId, me, role, onOpen: (e) => open('expense', { expense: e }), onAdd: () => open('expense'), onImport: () => open('import') }} />}
        {tab === 'balances' && <Balances {...{ trip, bal, debts, byId, me, user, payments, paymentsLoaded, paymentError, expenseError, toast, readOnly }} />}
        {tab === 'insights' && <Insights {...{ trip, spends, bal, byId, total, me }} />}
        {tab === 'crew' && <Crew {...{ trip, me, user, demo, role, expenses, drafts, toast, readOnly }} />}
      </div>

      {tab === 'feed' && role && fab && <div className="fab-backdrop" onClick={() => setFab(false)} />}
      {tab === 'feed' && role && <div className={`fab-wrap ${fab ? 'open' : ''}`}>
        <button className="fab-item" onClick={() => open('import')}><FileUp size={18} /> Import statement</button>
        <button className="fab-item" onClick={() => open('expense')}><Plus size={18} /> Add expense</button>
        <button className="fab" onClick={() => { haptic(); setFab(!fab); }} aria-label="Add"><Plus size={28} /></button>
      </div>}

      <ExpenseSheet open={sheet === 'expense'} onClose={closeSheet} trip={trip} me={me} uid={user.uid} expense={editing} preset={preset}
        canDelete={Boolean(editing && canDeleteExpense(role, editing, user.uid))} />
      <ImportSheet open={sheet === 'import'} onClose={closeSheet} trip={trip} me={me} uid={user.uid} expenses={expenses} />
      <Sheet open={sheet === 'editTrip'} onClose={() => setSheet(null)} title="Edit trip ✏️">
        <TripForm initial={{ name: trip.name, emoji: trip.emoji, theme: trip.theme || 0, cover: trip.cover || '', currency: trip.currency, startDate: trip.startDate, endDate: trip.endDate, budget: trip.budget || '' }}
          submitLabel="Save changes" onSubmit={async (data) => { await updateTrip(trip.id, data); setSheet(null); toast('Trip updated ✅'); }} />
      </Sheet>
      <Sheet open={sheet === 'tripSettings'} onClose={closeSettings}
        title={pendingTripAction === 'delete' ? 'Delete trip' : pendingTripAction === 'leave' ? 'Leave trip' : 'Trip settings'}>
        {pendingTripAction ? <ActionConfirmation
          message={pendingTripAction === 'delete' ? <>Delete <b>{trip.name}</b> for everyone?</> : <>Leave <b>{trip.name}</b>?</>}
          detail={pendingTripAction === 'delete' ? 'It will disappear from the app. Financial records will be retained, but you cannot restore it here.' : undefined}
          confirmLabel={pendingTripAction === 'delete' ? 'Delete trip' : 'Leave trip'} busy={busyTripAction}
          onConfirm={confirmTripAction} onCancel={() => setPendingTripAction(null)} /> :
          <div className="stack">
            <button type="button" className="btn ghost block" autoFocus disabled={busyTripAction} onClick={exportCSV}><Download size={18} /> Export to CSV / Excel</button>
            {role === 'owner'
              ? <button type="button" className="btn danger block" disabled={busyTripAction} onClick={() => setPendingTripAction('delete')}><Trash2 size={18} /> Delete trip</button>
              : role && <button type="button" className="btn danger block" disabled={busyTripAction} onClick={requestLeave}><LogOut size={18} /> Leave trip</button>}
          </div>}
      </Sheet>
      <AppFooter />
      <Confetti fire={party} />
    </div>
  );
}

/* ---------------------------------- Timeline ---------------------------------- */
function Feed({ trip, expenses, byId, me, role, onOpen, onAdd, onImport }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const flaggedCount = expenses.filter((e) => e.flagged).length;

  const list = expenses.filter((e) => {
    if (filter === 'flagged' && !e.flagged) return false;
    if (filter === 'mine' && !(me && (e.type === 'settlement'
      ? e.paidBy === me.id || e.to === me.id : paymentsOf(e)[me.id] || shareOf(e)[me.id]))) return false;
    if (filter === 'settle' && e.type !== 'settlement') return false;
    if (CATEGORIES[filter] && e.category !== filter) return false;
    return !q || `${e.title} ${e.note} ${payerNames(e, byId)}`.toLowerCase().includes(q.toLowerCase());
  });
  const groups = list.reduce((acc, e) => { (acc[e.date] ||= []).push(e); return acc; }, {});
  const created = (e) => e.createdAt?.seconds ?? (typeof e.createdAt === 'number' ? e.createdAt / 1000 : 0);
  Object.values(groups).forEach((items) => items.sort((a, b) => (b.time || '').localeCompare(a.time || '') || created(b) - created(a)));

  if (!expenses.length) return (
    <Empty emoji="🧾" title="No expenses yet" text={role ? 'Add one manually or drop a bank statement and let the magic happen.' : 'No expenses have been recorded.'}
      action={role && <div className="row gap"><button className="btn primary" onClick={onAdd}><Plus size={18} /> Add</button><button className="btn ghost" onClick={onImport}><FileUp size={18} /> Import</button></div>} />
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
                <small className="muted">{money(dayTotal, trip.currency)}</small>
              </div>
              {items.map((e, i) => <ExpenseRow key={e.id} e={e} trip={trip} byId={byId} me={me} onClick={e.type !== 'settlement' && canEditExpense(role) ? () => onOpen(e) : undefined} delay={i} />)}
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
      <button className="exp-row settle" onClick={onClick} disabled={!onClick} style={{ animationDelay: `${delay * 30}ms` }}>
        <span className="cat-emoji" style={{ background: '#00e0a433' }}>🤝</span>
        <div className="grow"><b>{byId[e.paidBy]?.name} paid {byId[e.to]?.name}</b><small className="muted">Settlement{e.time && ` · ${prettyTime(e.time)}`}</small></div>
        <b className="pos">{money(e.amount, cur)}</b>
      </button>
    );
  }
  const cat = CATEGORIES[e.category] || CATEGORIES.other;
  const myShare = me ? shareOf(e)[me.id] || 0 : 0;
  const contributions = paymentsOf(e);
  const payers = Object.entries(contributions);
  const summary = payers.length > 1
    ? payers.map(([id, amount]) => `${id === me?.id ? 'You' : (byId[id]?.name || 'Unknown member')} ${money(amount, cur)}`).join(', ')
    : payerNames(e, byId, me);
  const myPaid = me ? contributions[me.id] || 0 : 0;
  const net = myPaid - myShare;
  return (
    <button className={`exp-row ${e.flagged ? 'flagged' : ''} ${e.personal ? 'personal' : ''}`} onClick={onClick} disabled={!onClick} style={{ animationDelay: `${delay * 30}ms` }}>
      <span className="cat-emoji" style={{ background: cat.color + '33' }}>{cat.emoji}</span>
      <div className="grow">
        <b className="ellipsis">{e.title}</b>
        <small className="muted">
          {e.time && `${prettyTime(e.time)} · `}{summary} paid{e.source === 'statement' && ' · 📄'}{e.personal && ' · personal'}
          {e.flagged && <span className="flag-pill"><Flag size={10} /> {e.flagReasons?.[0] || 'Check'}</span>}
        </small>
      </div>
      <div className="amt">
        <b>{money(e.amount, cur)}</b>
        {!e.personal && me && (net > 0.009
          ? <small className="pos">you lent {money(net, cur)}</small>
          : net < -0.009 && <small className="neg">you owe {money(-net, cur)}</small>)}
      </div>
    </button>
  );
}

/* ---------------------------------- Balances ---------------------------------- */
function Balances({ trip, bal, debts, byId, me, user, payments, paymentsLoaded, paymentError, expenseError, toast, readOnly }) {
  const cur = trip.currency;
  const max = Math.max(...Object.values(bal.net).map(Math.abs), 1);
  const [draft, setDraft] = useState(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await recordPayment(trip, user, { ...draft, amount });
      setDraft(null);
      toast('Payment sent for confirmation');
    } catch (error) { toast(error.message, 'err'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <h3 className="section-title balance-title">Who owes whom</h3>
      <p className="muted small balance-notice">Recorded payments affect balances only after the recipient confirms receiving them.</p>
      {!paymentsLoaded && <p className="muted small balance-notice">Loading payments; balances may be incomplete.</p>}
      {paymentError && <p className="error balance-notice">Payments could not be loaded: {paymentError}. Balances may be incomplete.</p>}
      {draft && <form className="card glass stack" onSubmit={submit}>
        <b>Record payment to {byId[draft.to]?.name}</b>
        <CurrencyInput className="input" aria-label="Payment amount" currency={cur} value={amount} onChange={setAmount} />
        <div className="row gap">
          <button className="btn primary" disabled={busy}>Request confirmation</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
        </div>
      </form>}
      {!debts.length && <Empty emoji="🎉" title="All settled up!" text="Nobody owes anything. Legendary." />}
      <div className="stack">
        {debts.map((d, i) => {
          const mine = me && (d.from === me.id || d.to === me.id);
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
              {!readOnly && paymentsLoaded && !paymentError && !expenseError && d.from === me?.id && byId[d.to]?.uid && trip.memberUids.includes(byId[d.to].uid)
                && <button className="btn ghost" onClick={() => { setDraft(d); setAmount(d.amount.toFixed(2)); }}>Record payment</button>}
            </div>
          );
        })}
      </div>

      {payments.length > 0 && <>
        <h3 className="section-title">Payment requests</h3>
        <div className="card glass stack">{payments.map((payment) => <div key={payment.id} className="stack">
          <span>{byId[payment.paidBy]?.name || 'Unknown'} → {byId[payment.to]?.name || 'Unknown'} · {money(payment.amount, cur)} · {payment.status}</span>
          {payment.status === 'pending' && payment.recipientUid === user.uid && !readOnly && <div className="row gap">
            {[true, false].map((confirmed) => <button key={String(confirmed)} className={`btn ${confirmed ? 'primary' : 'ghost'}`} disabled={busy} onClick={async () => {
              setBusy(true);
              try { await reviewPayment(trip.id, payment.id, user.uid, confirmed); toast(confirmed ? 'Payment confirmed' : 'Payment rejected'); }
              catch (error) { toast(error.message, 'err'); }
              finally { setBusy(false); }
            }}>{confirmed ? 'Confirm received' : 'Reject'}</button>)}
          </div>}
        </div>)}</div>
      </>}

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
              <b className={v > 0.009 ? 'pos' : v < -0.009 ? 'neg' : 'muted'}>{v > 0.009 ? '+' : ''}{money(v, cur)}</b>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ---------------------------------- Insights ---------------------------------- */
function SpendingTotals({ trip, bal, me }) {
  const maxPaid = Math.max(...trip.members.map((m) => Math.max(bal.paid[m.id] || 0, bal.consumed[m.id] || 0)), 1);
  return (
    <div className="card glass">
      <h3>Spending by person</h3>
      <p className="muted small spending-description">Paid is what each person paid upfront. Share is their own portion, including personal expenses. Settlements are not included.</p>
      <div className="stack">
        {trip.members.map((m) => (
          <div key={m.id} className="pvc">
            <div className="row small"><Avatar member={m} size={22} /> <b>{m.name}{m.id === me?.id ? ' (you)' : ''}</b></div>
            <div className="pvc-values">
              <div>
                <small className="muted">Paid upfront</small>
                <b>{money(bal.paid[m.id] || 0, trip.currency)}</b>
                <div className="pvc-bar" aria-hidden="true"><i className="paid" style={{ width: `${((bal.paid[m.id] || 0) / maxPaid) * 100}%` }} /></div>
              </div>
              <div>
                <small className="muted">Their share</small>
                <b>{money(bal.consumed[m.id] || 0, trip.currency)}</b>
                <div className="pvc-bar" aria-hidden="true"><i className="used" style={{ width: `${((bal.consumed[m.id] || 0) / maxPaid) * 100}%` }} /></div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Insights({ trip, spends, bal, byId, total, me }) {
  const cur = trip.currency;
  const shared = spends.filter((e) => !e.personal);
  if (!spends.length) return <Empty emoji="📊" title="No data yet" text="Insights appear once you add expenses." />;
  if (!shared.length) return <div className="stack"><SpendingTotals {...{ trip, bal, me }} /><Empty emoji="📊" title="No shared expenses yet" text="More insights appear when you add shared expenses." /></div>;

  const byCat = Object.entries(shared.reduce((a, e) => { a[e.category] = (a[e.category] || 0) + e.amount; return a; }, {}))
    .map(([k, v]) => ({ key: k, value: v, color: (CATEGORIES[k] || CATEGORIES.other).color })).sort((a, b) => b.value - a.value);
  const top = [...shared].sort((a, b) => b.amount - a.amount).slice(0, 5);
  const heads = trip.members.length;
  const personal = spends.filter((e) => e.personal).reduce((a, e) => a + e.amount, 0);

  return (
    <div className="stack">
      <SpendingTotals {...{ trip, bal, me }} />
      <div className="stat-grid">
        <div className="stat"><small>Per person</small><b>{money(total / heads, cur)}</b></div>
        <div className="stat"><small>Expenses</small><b>{shared.length}</b></div>
        <div className="stat"><small>Personal tracked</small><b>{money(personal, cur)}</b></div>
      </div>

      <div className="card glass">
        <h3>Where the money went</h3>
        <div className="donut-wrap">
          <Donut data={byCat} center={<><small>Total</small><b>{money(total, cur)}</b></>} />
          <div className="legend">
            {byCat.map((c) => (
              <div key={c.key}><i style={{ background: c.color }} />{CATEGORIES[c.key]?.emoji} {CATEGORIES[c.key]?.label}<b>{Math.round((c.value / total) * 100)}%</b></div>
            ))}
          </div>
        </div>
      </div>

      <div className="card glass">
        <h3>Biggest splurges 💸</h3>
        {top.map((e, i) => (
          <div key={e.id} className="top-row">
            <span className="rank">#{i + 1}</span>
            <div className="top-row-details">
              <span>{CATEGORIES[e.category]?.emoji} {e.title}</span>
              <small className="muted">{payerNames(e, byId)}</small>
            </div>
            <b>{money(e.amount, cur)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------- Crew ---------------------------------- */
function Crew({ trip, me, user, demo, role, expenses, drafts, toast, readOnly }) {
  const [newName, setNewName] = useState('');
  const [crewSearch, setCrewSearch] = useState('');
  const [busyMember, setBusyMember] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState(null);
  const [pendingMemberAction, setPendingMemberAction] = useState(null);
  const [editProfile, setEditProfile] = useState(false);
  const [requests, setRequests] = useState([]);
  const [requestError, setRequestError] = useState('');
  const [requestGuest, setRequestGuest] = useState({});
  const [busyRequest, setBusyRequest] = useState('');
  const [transferGuestId, setTransferGuestId] = useState(null);
  const [transferTargetId, setTransferTargetId] = useState('');
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const memberActionTrigger = useRef(null);
  const transferTrigger = useRef(null);
  const profileTrigger = useRef(null);
  const selectedMember = trip.members.find((m) => m.id === selectedMemberId);
  const transferGuest = trip.members.find((member) => member.id === transferGuestId && !member.uid);
  const transferTargets = trip.members.filter((member) => member.uid && trip.memberUids.includes(member.uid));
  const transferTarget = transferTargets.find((member) => member.id === transferTargetId);
  const selectedRole = selectedMember?.uid && tripRole(trip, selectedMember.uid);
  const canActOnSelected = selectedMember?.uid !== user.uid
    && (role === 'owner' ? Boolean(selectedRole) : role === 'admin' && selectedRole === 'member');
  const canRemovePlaceholder = canManageTrip(role) && selectedMember && !selectedMember.uid;
  const showMemberConfirmation = pendingMemberAction === 'placeholder' ? canRemovePlaceholder
    : pendingMemberAction === 'remove' ? canActOnSelected
      : pendingMemberAction === 'promote' ? role === 'owner' && selectedRole === 'member' && canActOnSelected
        : pendingMemberAction === 'demote' ? role === 'owner' && selectedRole === 'admin' && canActOnSelected
          : pendingMemberAction === 'transfer' && role === 'owner' && canActOnSelected;
  useEffect(() => {
    if (pendingMemberAction && !showMemberConfirmation) setPendingMemberAction(null);
  }, [pendingMemberAction, showMemberConfirmation]);
  useEffect(() => {
    if (demo || !canManageTrip(role) || readOnly) return undefined;
    return watchJoinRequests(trip.id, setRequests, (error) => setRequestError(error.message));
  }, [demo, role, readOnly, trip.id]);
  const closeMemberActions = () => {
    setSelectedMemberId(null);
    setPendingMemberAction(null);
    memberActionTrigger.current?.focus();
  };
  const closeTransfer = () => {
    if (busyMember) return;
    setTransferGuestId(null);
    setTransferTargetId('');
    setConfirmTransfer(false);
    transferTrigger.current?.focus();
  };
  const confirmGuestTransfer = async () => {
    if (busyMember) return;
    if (!canManageTrip(role) || readOnly || !transferGuest || !transferTarget) {
      return toast('The guest, member or your permissions have changed.', 'err');
    }
    if (drafts.some((draft) => draft.tripId === trip.id)) return toast('Sync or review your expense drafts for this trip first.', 'err');
    setBusyMember(true);
    try {
      const count = await reassignGuestTransactions(trip.id, transferGuest.id, transferTarget.id);
      setTransferGuestId(null);
      setTransferTargetId('');
      setConfirmTransfer(false);
      transferTrigger.current?.focus();
      toast(`${count} ${count === 1 ? 'transaction' : 'transactions'} reassigned`);
    } catch (error) { toast(error.message, 'err'); }
    finally { setBusyMember(false); }
  };

  const share = async () => {
    try {
      if (await shareTripInvite(await ensureInvite(trip)) === 'copied') toast('Invite copied 📋');
    } catch (err) {
      if (err.name !== 'AbortError') toast(err.message, 'err');
    }
  };

  const setMembers = (members) => updateTrip(trip.id, { members });
  const canManage = canManageTrip(role);

  const addMember = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      checkMemberLimit(trip.members.length + 1);
      await setMembers([...trip.members, { id: uid8(), name: newName.trim(), uid: null, photo: null, upi: '' }]);
      setNewName(''); toast('Added 👋');
    } catch (error) { toast(error.message, 'err'); }
  };

  const requestRemovePlaceholder = (m, trigger) => {
    const used = expenses.some((e) => paymentsOf(e)[m.id] || e.to === m.id || (e.splits && e.splits[m.id]));
    if (used) return toast(`${m.name} has expenses — can't remove`, 'err');
    memberActionTrigger.current = trigger;
    setSelectedMemberId(m.id);
    setPendingMemberAction('placeholder');
  };

  const confirmMemberAction = async () => {
    if (busyMember) return;
    if (!selectedMember || !showMemberConfirmation) return;
    if (pendingMemberAction === 'placeholder' && expenses.some((e) => paymentsOf(e)[selectedMember.id] || e.to === selectedMember.id || (e.splits && e.splits[selectedMember.id]))) {
      closeMemberActions();
      return toast(`${selectedMember.name} has expenses — can't remove`, 'err');
    }
    setBusyMember(true);
    try {
      if (pendingMemberAction === 'placeholder') {
        await updateTrip(trip.id, { members: trip.members.filter((m) => m.id !== selectedMember.id), memberUids: trip.memberUids.filter((uid) => uid !== selectedMember.uid), guestRemovalIndex: trip.members.indexOf(selectedMember) });
      } else {
        await changeTripAccess(trip.id, pendingMemberAction, selectedMember.uid);
      }
      closeMemberActions();
      toast('Membership updated');
    } catch (err) { toast(err.message, 'err'); }
    finally { setBusyMember(false); }
  };

  return (
    <div className="stack">
      {!readOnly && <div className="card glass invite">
        <small className="muted">Invite code</small>
        <div className="code">{demo ? trip.joinCode : (trip.shortCode || 'Not generated')}</div>
        {!demo && <small className="muted">Code requests need owner or admin approval. Private links allow direct access; share links only with trusted people.</small>}
        {!demo && !trip.shortCode && canManage && <button className="btn ghost" onClick={async () => {
          try { await ensureInvite(trip); } catch (error) { toast(error.message, 'err'); }
        }}>Generate code</button>}
        {!demo && !trip.shortCode && !canManage && <small className="muted">Ask an owner or admin to generate a code.</small>}
        <div className="row gap">
          <button className="btn primary block" onClick={share}><Share2 size={18} /> Share invite</button>
          <button className="btn ghost" onClick={async () => {
            try {
              const invitedTrip = await ensureInvite(trip);
              await navigator.clipboard.writeText(`${location.origin}/join/${invitedTrip.joinCode}`);
              toast('Link copied 📋');
            } catch (error) { toast(error.message, 'err'); }
          }}><Copy size={18} /></button>
        </div>
      </div>}

      {!demo && canManage && !readOnly && <div className="card glass stack">
        <div className="notification-heading">
          <h3>Join requests</h3>
          {requests.length > 0 && <span className="count-badge">{requests.length} pending</span>}
        </div>
        <small className="muted">Names can be impersonated. Verify the requester before approving.</small>
        {requestError && <p className="error">{requestError}</p>}
        {!requestError && requests.length === 0 && <small className="muted">No pending requests.</small>}
        {requests.map((request) => <div key={request.uid} className="stack">
          <b>{request.name}</b>
          <small className="muted">Account ID: {request.uid}</small>
          {request.claimName && <small className="muted">Requested guest: {request.claimName}</small>}
          <label>Approve as
            <select className="input" value={requestGuest[request.uid] || ''} onChange={(event) => setRequestGuest({ ...requestGuest, [request.uid]: event.target.value })}>
              <option value="">New traveller</option>
              {trip.members.filter((member) => !member.uid).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          </label>
          <div className="row gap">
            {[true, false].map((approve) => <button key={String(approve)} className={`btn ${approve ? 'primary' : 'ghost'}`} disabled={Boolean(busyRequest)} onClick={async () => {
              setBusyRequest(request.uid);
              try {
                await reviewJoinRequest(trip.id, request.uid, approve, requestGuest[request.uid]);
                toast(approve ? 'Request approved' : 'Request rejected');
              } catch (error) { toast(error.message, 'err'); }
              finally { setBusyRequest(''); }
            }}>{approve ? 'Approve' : 'Reject'}</button>)}
          </div>
        </div>)}
      </div>}

      <div className="card glass stack travellers-card">
        <h3>Travellers ({trip.members.length})</h3>
        <small className="muted">{demo ? 'Your demo profile is shared across active trips.' : 'Profile details are visible to trip members.'}</small>
        {trip.members.length > 6 && (
          <label className="input-icon crew-search">
            <Search size={16} />
            <input className="input" value={crewSearch} onChange={(event) => setCrewSearch(event.target.value)} placeholder="Search travellers" />
          </label>
        )}
        {trip.members.filter((member) => member.name.toLowerCase().includes(crewSearch.trim().toLowerCase())).map((m) => (
          <div key={m.id} className="member-row">
            <div className="member-tap">
              <Avatar member={m} size={42} />
              <div className="grow">
                <b className="ellipsis">{m.name}{m.id === me?.id && ' (you)'}</b>
                <small className="muted ellipsis">{m.uid ? (tripRole(trip, m.uid) || 'Inactive or awaiting review') : 'Not joined yet'}</small>
              </div>
            </div>
            {m.uid === user.uid && <button type="button" ref={profileTrigger} className="icon-btn"
              onClick={() => setEditProfile(true)} aria-label="View your profile" aria-haspopup="dialog"><UserRound size={16} /></button>}
            {canManage && !m.uid && <div className="member-actions">
              <button type="button" className="member-action" disabled={busyMember || !transferTargets.length}
                onClick={(event) => { transferTrigger.current = event.currentTarget; setTransferGuestId(m.id); }}
                aria-label={`Reassign transactions for ${m.name}`} aria-haspopup="dialog"><Share2 size={16} /><span>Reassign</span></button>
              <button type="button" className="member-action danger" disabled={busyMember} onClick={(event) => requestRemovePlaceholder(m, event.currentTarget)} aria-label={`Remove ${m.name}`}><X size={16} /><span>Remove</span></button>
            </div>}
            {m.uid && m.uid !== user.uid && (role === 'owner' ? tripRole(trip, m.uid) : role === 'admin' && tripRole(trip, m.uid) === 'member') &&
              <button type="button" className="member-action" disabled={busyMember} onClick={(event) => { memberActionTrigger.current = event.currentTarget; setSelectedMemberId(m.id); }}
                aria-label={`Manage ${m.name}`} aria-haspopup="dialog"><MoreHorizontal size={16} /><span>Manage</span></button>}
          </div>
        ))}
        {canManage && <form className="row gap" onSubmit={addMember}>
          <input className="input" placeholder="Add someone by name" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} />
          <button className="btn ghost"><UserPlus size={18} /></button>
        </form>}
      </div>

      <ProfileSheet open={Boolean(me && editProfile)} onClose={() => { setEditProfile(false); profileTrigger.current?.focus(); }} />

      <Sheet open={Boolean(transferGuestId)} onClose={closeTransfer} title={confirmTransfer ? 'Confirm reassignment' : 'Reassign guest transactions'} closeDisabled={busyMember}>
        {confirmTransfer && transferGuest && transferTarget ? <ActionConfirmation
          message={<>Move <b>{transferGuest.name}</b>'s transactions to <b>{transferTarget.name}</b>?</>}
          detail="The guest stays in the trip. Contributions and shares are combined; historical settlement expenses are included. Deleted transactions are not moved. Ask everyone to sync first: offline drafts that sync later are not moved. This requires a connection and temporarily pauses financial changes."
          confirmLabel="Reassign transactions" busy={busyMember} destructive={false} onConfirm={confirmGuestTransfer} onCancel={() => setConfirmTransfer(false)} />
          : <div className="stack">
            <p className="muted small">Move up to 450 active transactions from this guest to an existing active member. The guest will remain in the trip.</p>
            <div className="field">
              <span>Move {transferGuest?.name || 'guest'} to</span>
              <div className="transfer-member-list" role="radiogroup" aria-label="Choose member">
                {transferTargets.map((member) => {
                  const selected = transferTargetId === member.id;
                  return (
                    <button type="button" role="radio" aria-checked={selected}
                      key={member.id} className={`transfer-member-row ${selected ? 'on' : ''}`}
                      onClick={() => { haptic(5); setTransferTargetId(member.id); }}>
                      <span className="transfer-radio" aria-hidden="true">{selected && <Check size={14} />}</span>
                      <Avatar member={member} size={36} />
                      <span className="transfer-member-name">{member.name}{member.uid === user.uid ? ' (you)' : ''}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <button type="button" className="btn primary block" disabled={!transferGuest || !transferTarget || !canManage || readOnly} onClick={() => setConfirmTransfer(true)}>Continue</button>
          </div>}
      </Sheet>

      <Sheet open={Boolean(selectedMember && (canActOnSelected || showMemberConfirmation))} onClose={closeMemberActions}
        title={showMemberConfirmation
          ? ({ promote: 'Make admin', demote: 'Demote to member', remove: 'Remove member', placeholder: 'Remove member', transfer: 'Transfer ownership' })[pendingMemberAction]
          : `Manage ${selectedMember?.name || 'member'}`}>
        {selectedMember && showMemberConfirmation ? <ActionConfirmation
          message={pendingMemberAction === 'transfer' ? <>Transfer ownership of <b>{trip.name}</b> to <b>{selectedMember.name}</b>?</>
            : pendingMemberAction === 'promote' ? <>Make <b>{selectedMember.name}</b> an admin?</>
              : pendingMemberAction === 'demote' ? <>Demote <b>{selectedMember.name}</b> to member?</>
                : <>Remove <b>{selectedMember.name}</b>?</>}
          detail={pendingMemberAction === 'transfer' ? 'They will become the owner and you will become an admin. Only the new owner can transfer ownership again.'
            : pendingMemberAction === 'remove' ? 'Their financial history and balances will remain.' : undefined}
          confirmLabel={({ promote: 'Make admin', demote: 'Demote to member', remove: 'Remove member', placeholder: 'Remove member', transfer: 'Confirm transfer' })[pendingMemberAction]}
          busy={busyMember} destructive={pendingMemberAction !== 'promote'} onConfirm={confirmMemberAction}
          onCancel={() => pendingMemberAction === 'placeholder' ? closeMemberActions() : setPendingMemberAction(null)} /> :
          selectedMember && canActOnSelected && <div className="stack">
          {role === 'owner' && selectedRole === 'member' && <button type="button" className="btn ghost block" autoFocus disabled={busyMember} onClick={() => setPendingMemberAction('promote')}>Make admin</button>}
          {role === 'owner' && selectedRole === 'admin' && <button type="button" className="btn ghost block" autoFocus disabled={busyMember} onClick={() => setPendingMemberAction('demote')}>Demote to member</button>}
          {role === 'owner' && <button type="button" className="btn ghost block" disabled={busyMember} onClick={() => setPendingMemberAction('transfer')}>Transfer ownership</button>}
          <button type="button" className="btn danger block" autoFocus={role === 'admin'} disabled={busyMember} onClick={() => setPendingMemberAction('remove')}>Remove member</button>
        </div>}
      </Sheet>
    </div>
  );
}
