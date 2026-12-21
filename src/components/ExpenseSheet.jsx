import { useMemo, useRef, useState } from 'react';
import { Trash2, Flag, Check } from 'lucide-react';
import { CATEGORIES, categorize } from '../lib/classifier';
import { addExpense, deleteExpense, updateExpense } from '../lib/db';
import { money, todayISO, nowTime, haptic } from '../lib/format';
import { exactSplitsMatch, validatePayerAmounts } from '../lib/payments';
import { formatCurrencyInput } from '../lib/currencyInput';
import { calendarDate } from '../lib/calendar';
import { effectiveEndDate } from '../lib/tripDates';
import { placeKey, tripLocations } from '../explore/geo';
import CurrencyInput from './CurrencyInput';
import DatePicker from './DatePicker';
import TimePicker from './TimePicker';
import { ActionConfirmation, Avatar, CustomSelect, Sheet, useToast } from './ui';

export default function ExpenseSheet({ open, onClose, trip, me, uid, expense, preset, canDelete }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const close = (result) => { setConfirmingDelete(false); onClose(result); };
  return (
    <Sheet open={open} onClose={close} tall
      title={confirmingDelete && canDelete ? 'Delete expense' : expense ? 'Edit' : (preset?.type === 'settlement' ? 'Record payment' : 'Add expense')}>
      {open && <ExpenseForm key={expense?.id || 'new'} {...{ trip, me, uid, expense, preset, canDelete, confirmingDelete, setConfirmingDelete }} onClose={close} />}
    </Sheet>
  );
}

function ExpenseForm({ onClose, trip, me, uid, expense, preset, canDelete, confirmingDelete, setConfirmingDelete }) {
  const toast = useToast();
  const members = expense ? trip.members : trip.members.filter((m) => !m.uid || trip.memberUids.includes(m.uid));
  const allIds = members.map((m) => m.id);
  const init = expense || preset || {};
  const originalExpense = useRef(expense);
  const [type] = useState(init.type || 'expense');
  const [amount, setAmount] = useState(init.amount ? String(init.amount) : '');
  const [title, setTitle] = useState(init.title || '');
  const [category, setCategory] = useState(init.category || 'food');
  const [catTouched, setCatTouched] = useState(Boolean(expense));
  const [paidBy, setPaidBy] = useState(init.paidBy || me?.id || allIds[0]);
  const [multiplePayers, setMultiplePayers] = useState(Boolean(init.payerAmounts && Object.keys(init.payerAmounts).length > 1));
  const [payerAmounts, setPayerAmounts] = useState(() => Object.fromEntries(
    Object.entries(init.payerAmounts || {}).map(([id, value]) => [id, String(value)])
  ));
  const [to, setTo] = useState(init.to || allIds.find((id) => id !== (init.paidBy || me?.id)));
  const [date, setDate] = useState(init.date || clampToday(trip));
  const [time, setTime] = useState(expense ? (expense.time || '') : (init.time || nowTime()));
  const [note, setNote] = useState(init.note || '');
  const [place, setPlace] = useState(init.place || null);
  const [splitType, setSplitType] = useState(init.splitType || 'equal');
  const [splits, setSplits] = useState(() => init.splits && Object.keys(init.splits).length
    ? Object.fromEntries(Object.entries(init.splits).map(([k, v]) => [k, String(v)]))
    : Object.fromEntries(allIds.map((id) => [id, '1'])));
  const [personal, setPersonal] = useState(Boolean(init.personal));
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(1);

  const amt = Number(amount) || 0;
  const exactSum = useMemo(() => Object.values(splits).reduce((a, v) => a + (Number(v) || 0), 0), [splits]);
  const payerSum = useMemo(() => Object.values(payerAmounts).reduce((a, v) => a + (Number(v) || 0), 0), [payerAmounts]);
  const selected = allIds.filter((id) => Number(splits[id]) > 0);
  const exactMatches = exactSplitsMatch(amount, Object.fromEntries(selected.map((id) => [id, splits[id]])));

  const onTitle = (v) => {
    setTitle(v);
    if (!catTouched) { const c = categorize(v); if (c !== 'other') setCategory(c); }
  };

  const toggle = (id) => {
    haptic(5);
    setSplits((s) => ({ ...s, [id]: Number(s[id]) > 0 ? '0' : (splitType === 'exact' ? Math.max(amt - exactSum, 0.01).toFixed(2) : '1') }));
  };

  const switchSplit = (t) => {
    setSplitType(t);
    if (t === 'exact') {
      const n = selected.length || 1;
      setSplits(Object.fromEntries(allIds.map((id) => [id, selected.includes(id) ? (amt / n).toFixed(2) : '0'])));
    } else {
      setSplits(Object.fromEntries(allIds.map((id) => [id, selected.includes(id) || !selected.length ? '1' : '0'])));
    }
  };

  const continueToSplit = () => {
    if (!amt) return toast('Enter an amount', 'err');
    if (!calendarDate(date)) return toast('Choose a valid expense date', 'err');
    haptic(5);
    window.setTimeout(() => setStep(2), 300);
  };

  const save = async (e) => {
    e?.preventDefault();
    if (!amt) return toast('Enter an amount', 'err');
    if (!calendarDate(date)) return toast('Choose a valid expense date', 'err');
    let data;
    if (type === 'settlement') {
      if (paidBy === to) return toast('Pick two different people', 'err');
      data = { type, title: 'Settlement', amount: amt, paidBy, to, date, time, category: 'other', splits: {}, note };
    } else {
      if (!personal && !selected.length) return toast('Select at least one person', 'err');
      if (!personal && splitType === 'exact' && !exactMatches) return toast(`Splits add to ${money(exactSum, trip.currency)}, not ${money(amt, trip.currency)}`, 'err');
      let contributions = null;
      if (multiplePayers) {
        try { contributions = validatePayerAmounts(amount, payerAmounts); }
        catch (err) { return toast(err.message, 'err'); }
      }
      const cleanSplits = Object.fromEntries(selected.map((id) => [id, Number(splits[id])]));
      data = {
        type, title: title.trim() || CATEGORIES[category].label, amount: amt,
        paidBy: contributions ? Object.keys(contributions)[0] : paidBy, date, time, category, note,
        splitType, splits: cleanSplits, personal, place
      };
      if (contributions || expense?.payerAmounts) data.payerAmounts = contributions;
      if (!expense) Object.assign(data, { source: 'manual', flagged: false, flagReasons: [] });
      if (personal && expense?.flagged) data.flagged = false;
    }
    setBusy(true);
    try {
      const result = expense
        ? await updateExpense(trip.id, expense.id, data, originalExpense.current)
        : await addExpense(trip.id, { ...data, createdBy: uid });
      haptic(20);
      toast(result?.queued ? 'Saved on this device · waiting to sync' : type === 'settlement' ? 'Payment recorded 🤝' : 'Saved ✅');
      onClose(type === 'settlement' ? 'settled' : 'saved');
    } catch (err) { toast(err.message, 'err'); setBusy(false); }
  };

  const remove = async () => {
    if (busy) return;
    if (!canDelete) return toast('Your expense permissions have changed', 'err');
    setBusy(true);
    try {
      const result = await deleteExpense(trip.id, expense.id, originalExpense.current);
      toast(result?.queued ? 'Deletion saved on this device · waiting to sync' : 'Deleted 🗑️');
      onClose();
    } catch (err) { toast(err.message, 'err'); setBusy(false); }
  };

  const perHead = selected.length ? amt / selected.length : 0;

  if (confirmingDelete && canDelete) return (
    <ActionConfirmation message={<>Delete <b>{expense.title}</b>?</>}
      detail="It will be removed from trip balances. The record will be retained."
      confirmLabel="Delete expense" busy={busy} onConfirm={remove} onCancel={() => setConfirmingDelete(false)} />
  );

  return (
    <div className="stack">
      {expense?.flagged && (
        <div className="flag-banner"><Flag size={16} /> Looks personal: {expense.flagReasons?.join(', ')}
          <button type="button" className="link" onClick={async () => {
            try {
              const result = await updateExpense(trip.id, expense.id, { flagged: false }, originalExpense.current);
              if (result?.queued) toast('Saved on this device · waiting to sync');
              onClose();
            } catch (error) { toast(error.message, 'err'); }
          }}>It's a trip expense</button>
        </div>
      )}
      <div className="amount-input">
        <span>{trip.currency}</span>
        <CurrencyInput autoFocus={!expense} aria-label="Amount" placeholder="0" currency={trip.currency} value={amount} onChange={setAmount}
          style={{ width: `${Math.max(formatCurrencyInput(amount, trip.currency).length, 1) + 1}ch` }} />
      </div>

      {type === 'settlement' ? (
        <form onSubmit={save} className="stack">
          <div className="settle-pick">
            <MemberPick label="From" members={members} value={paidBy} onChange={setPaidBy} />
            <div className="arrow">→</div>
            <MemberPick label="To" members={members} value={to} onChange={setTo} />
          </div>
          <div className="grid2">
            <DatePicker label="Date" value={date} onChange={setDate} required />
            <TimePicker label="Time" value={time} onChange={setTime} />
          </div>
          <input className="input" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          <div className="expense-actions">
            {expense && canDelete && <button type="button" className="btn danger" aria-label="Delete expense" disabled={busy} onClick={() => setConfirmingDelete(true)}><Trash2 size={18} /></button>}
            <button className="btn primary block" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="expense-stepper" aria-label="Expense form progress">
            {[['Details', 1], ['Payer & split', 2]].map(([label, index]) => (
              <button type="button" key={label} className={step === index ? 'on' : ''} aria-current={step === index ? 'step' : undefined}
                onClick={() => index === 1 ? setStep(1) : continueToSplit()}>
                <span>{index}</span><small>{label}</small>
              </button>
            ))}
          </div>

          {step === 1 ? (
            <>
              <input className="input" placeholder="What was it? (e.g. Dinner at Thalassa)" value={title} onChange={(e) => onTitle(e.target.value)} maxLength={80} />
              <div className="cat-grid">
                {Object.entries(CATEGORIES).map(([k, c]) => (
                  <button type="button" key={k} className={`cat ${category === k ? 'on' : ''}`} style={{ '--c': c.color }}
                    onClick={() => { setCategory(k); setCatTouched(true); }}>
                    <span>{c.emoji}</span><small>{c.label.split(' ')[0]}</small>
                  </button>
                ))}
              </div>
              <div className="grid2">
                <DatePicker label="Date" value={date} onChange={setDate} required />
                <TimePicker label="Time" value={time} onChange={setTime} />
              </div>
              {(tripLocations(trip).length > 0 || place) && <CustomSelect label="Place (optional)" value={placeKey(place)}
                options={[
                  { value: '', label: 'No place' },
                  ...tripLocations(trip).map((item) => ({ value: placeKey(item), label: item.placeName || 'Unnamed place' })),
                  ...(place && !tripLocations(trip).some((item) => placeKey(item) === placeKey(place))
                    ? [{ value: placeKey(place), label: `${place.placeName || 'Unnamed place'} (removed from trip)` }] : [])
                ]}
                onChange={(value) => {
                  const item = tripLocations(trip).find((candidate) => placeKey(candidate) === value);
                  setPlace(value ? item ? { lat: item.lat, lng: item.lng, placeName: item.placeName || '' } : place : null);
                }} />}
              <input className="input" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
            </>
          ) : (
            <>
              {!personal && (
                <div className="expense-split-summary" aria-live="polite">
                  <strong>{splitType === 'equal'
                    ? `Split equally among ${selected.length || 0} ${selected.length === 1 ? 'person' : 'people'}`
                    : splitType === 'exact'
                      ? `${money(exactSum, trip.currency)} entered of ${money(amt, trip.currency)}`
                      : `Weighted split across ${selected.length || 0} ${selected.length === 1 ? 'person' : 'people'}`}</strong>
                  {splitType === 'equal' && selected.length > 0 && <small>{money(perHead, trip.currency)} per person</small>}
                </div>
              )}
              <div className="field">
                <div className="row between">
                  <span>Paid by</span>
                  <div className="seg">
                    <button type="button" className={!multiplePayers ? 'on' : ''} onClick={() => setMultiplePayers(false)}>One person</button>
                    <button type="button" className={multiplePayers ? 'on' : ''} onClick={() => {
                      if (!Object.keys(payerAmounts).length) setPayerAmounts({ [paidBy]: amount });
                      setMultiplePayers(true);
                    }}>Multiple</button>
                  </div>
                </div>
                {multiplePayers ? (
                  <>
                    <p className="muted small">Enter how much each person paid. The amounts must add up to the total.</p>
                    <div className="split-list">
                      {members.map((m) => (
                        <label className="split-row on" key={m.id}>
                          <span className="split-who"><Avatar member={m} size={28} /> {m.name}{m.id === me?.id && ' (you)'}</span>
                          <CurrencyInput className="input mini" currency={trip.currency}
                            aria-label={`Amount paid by ${m.name}`} value={payerAmounts[m.id] || ''}
                            onChange={(value) => setPayerAmounts((current) => ({ ...current, [m.id]: value }))} />
                        </label>
                      ))}
                    </div>
                    <p className="muted small">{money(payerSum, trip.currency)} of {money(amt, trip.currency)} paid</p>
                  </>
                ) : <MemberPick label="Choose one person" members={members} value={paidBy} onChange={setPaidBy} />}
              </div>

              {!personal && (
                <div className="field">
                  <div className="row between">
                    <span>Split</span>
                    <div className="seg">
                      {['equal', 'exact', 'shares'].map((t) => (
                        <button type="button" key={t} className={splitType === t ? 'on' : ''} onClick={() => switchSplit(t)}>{t}</button>
                      ))}
                    </div>
                  </div>
                  <div className="split-list">
                    {members.map((m) => {
                      const on = Number(splits[m.id]) > 0;
                      return (
                        <div key={m.id} className={`split-row ${on ? 'on' : ''}`}>
                          <button type="button" className="split-who" onClick={() => toggle(m.id)}>
                            <span className="check">{on && <Check size={14} />}</span>
                            <Avatar member={m} size={28} /> {m.name}{m.id === me?.id && ' (you)'}
                          </button>
                          {splitType === 'equal' && on && <span className="muted small">{money(perHead, trip.currency)}</span>}
                          {splitType === 'exact' && (
                            <CurrencyInput className="input mini" currency={trip.currency} aria-label={`Share for ${m.name}`}
                              value={splits[m.id]} onChange={(value) => setSplits({ ...splits, [m.id]: value })} />
                          )}
                          {splitType === 'shares' && (
                            <input className="input mini" type="number" inputMode="numeric" min="0" step="1"
                              aria-label={`Shares for ${m.name}`} value={splits[m.id]} onChange={(e) => setSplits({ ...splits, [m.id]: e.target.value })} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {splitType === 'exact' && (
                    <p className={`small ${exactMatches ? 'ok' : 'error'}`}>
                      {money(exactSum, trip.currency)} of {money(amt, trip.currency)} · {money(amt - exactSum, trip.currency)} left
                    </p>
                  )}
                </div>
              )}
              <label className="toggle-row expense-personal-toggle">
                <input type="checkbox" checked={personal} onChange={(e) => setPersonal(e.target.checked)} />
                <span className="switch" /> Personal (not split, just tracked)
              </label>
            </>
          )}

          <div className="expense-actions">
            {step === 2 && <button type="button" className="btn ghost" disabled={busy} onClick={() => setStep(1)}>Previous</button>}
            {expense && canDelete && <button type="button" className="btn danger" aria-label="Delete expense" disabled={busy} onClick={() => setConfirmingDelete(true)}><Trash2 size={18} /></button>}
            {step === 1
              ? <button type="button" className="btn primary block" disabled={busy} onClick={continueToSplit}>Continue</button>
              : <button type="button" className="btn primary block" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>}
          </div>
        </>
      )}
    </div>
  );
}

function MemberPick({ label, members, value, onChange }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="member-pick">
        {members.map((m) => (
          <button type="button" key={m.id} className={value === m.id ? 'on' : ''} onClick={() => { haptic(5); onChange(m.id); }}>
            <Avatar member={m} size={34} /><small>{m.name.split(' ')[0]}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

function clampToday(trip) {
  const t = todayISO();
  if (t < trip.startDate) return trip.startDate;
  if (t > effectiveEndDate(trip)) return effectiveEndDate(trip);
  return t;
}
