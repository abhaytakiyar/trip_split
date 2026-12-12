import { useMemo, useState } from 'react';
import { FileUp, Lock, ClipboardPaste, Flag, Sparkles } from 'lucide-react';
import { parseStatement, parsePastedText } from '../lib/statementParser';
import { classifyAll, CATEGORIES } from '../lib/classifier';
import { addExpensesBulk } from '../lib/db';
import { money, prettyDate, haptic } from '../lib/format';
import { Avatar, Sheet, useToast } from './ui';

export default function ImportSheet({ open, onClose, trip, me, uid, expenses }) {
  return (
    <Sheet open={open} onClose={onClose} title="Import statement 📄" tall>
      {open && <Importer {...{ onClose, trip, me, uid, expenses }} />}
    </Sheet>
  );
}

function Importer({ onClose, trip, me, uid, expenses }) {
  const toast = useToast();
  const [payer, setPayer] = useState(me?.id || trip.members[0].id);
  const [file, setFile] = useState(null);
  const [password, setPassword] = useState('');
  const [needPw, setNeedPw] = useState(false);
  const [paste, setPaste] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [splitWith, setSplitWith] = useState(() => trip.members.map((m) => m.id));

  const process = (txns) => {
    const debits = txns.filter((t) => t.isDebit);
    const classified = classifyAll(debits, { startDate: trip.startDate, endDate: trip.endDate });
    const out = classified.map((t, i) => {
      const dup = expenses.some((e) => e.date === t.date && Math.abs(e.amount - t.amount) < 0.01 && e.paidBy === payer);
      const inRange = t.date >= trip.startDate && t.date <= trip.endDate;
      const reasons = dup ? [...t.flagReasons, 'Already added'] : t.flagReasons;
      return { ...t, key: i, inRange, dup, flagReasons: reasons, action: !inRange || dup ? 'skip' : t.flagged ? 'mine' : 'split' };
    });
    if (!out.length) { toast('No spends found in that file 🤔', 'err'); return; }
    setRows(out);
    haptic(20);
  };

  const run = async (f = file, pw = password) => {
    if (!f) return;
    setBusy(true);
    try {
      process(await parseStatement(f, pw || undefined));
      setNeedPw(false);
    } catch (e) {
      if (e.code === 'PASSWORD') { setNeedPw(true); if (pw) toast('Wrong password', 'err'); }
      else toast(`Couldn't read file: ${e.message}`, 'err');
    } finally { setBusy(false); }
  };

  const visible = useMemo(() => rows?.filter((r) => showAll || r.inRange) || [], [rows, showAll]);
  const stats = useMemo(() => {
    if (!rows) return null;
    const pick = rows.filter((r) => r.action !== 'skip');
    return {
      found: rows.length,
      inRange: rows.filter((r) => r.inRange).length,
      flagged: rows.filter((r) => r.inRange && r.flagged).length,
      count: pick.length,
      split: pick.filter((r) => r.action === 'split').reduce((a, r) => a + r.amount, 0)
    };
  }, [rows]);

  const setRow = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const doImport = async () => {
    const chosen = rows.filter((r) => r.action !== 'skip');
    if (!chosen.length) return toast('Nothing selected', 'err');
    if (!splitWith.length) return toast('Pick who to split with', 'err');
    setBusy(true);
    try {
      await addExpensesBulk(trip.id, chosen.map((r) => ({
        type: 'expense', title: r.title, amount: r.amount, paidBy: payer, date: r.date, category: r.category,
        splitType: 'equal', splits: Object.fromEntries(splitWith.map((id) => [id, 1])),
        personal: r.action === 'mine', flagged: r.action === 'split' && r.flagged, flagReasons: r.flagReasons,
        source: 'statement', rawDescription: r.description.slice(0, 200), note: '', createdBy: uid
      })));
      toast(`Imported ${chosen.length} expenses 🚀`);
      onClose('saved');
    } catch (e) { toast(e.message, 'err'); setBusy(false); }
  };

  if (!rows) return (
    <div className="stack">
      <div className="field">
        <span>Whose statement is this?</span>
        <div className="member-pick">
          {trip.members.map((m) => (
            <button type="button" key={m.id} className={payer === m.id ? 'on' : ''} onClick={() => setPayer(m.id)}>
              <Avatar member={m} size={34} /><small>{m.name.split(' ')[0]}</small>
            </button>
          ))}
        </div>
      </div>

      <label className="dropzone" aria-disabled={busy}>
        <FileUp size={34} />
        <strong>{file ? file.name : 'Tap to upload statement'}</strong>
        <small>PDF or CSV from any bank / credit card · stays on your phone</small>
        <input type="file" className="visually-hidden" disabled={busy} accept=".pdf,.csv,.txt,application/pdf,text/csv,text/plain"
          onChange={(e) => { const f = e.target.files[0]; if (f) { setFile(f); setPassword(''); run(f, ''); } e.target.value = ''; }} />
      </label>

      {needPw && (
        <form className="row gap" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <div className="input-icon"><Lock size={16} /><input className="input" type="password" placeholder="PDF password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus /></div>
          <button className="btn primary" disabled={busy}>Unlock</button>
        </form>
      )}
      {needPw && <p className="muted small">Indian banks usually use DOB/name-based passwords (e.g. first 4 letters of name + DDMM).</p>}

      <button className="btn ghost block" onClick={() => setShowPaste(!showPaste)}><ClipboardPaste size={18} /> Or paste bank SMS / text</button>
      {showPaste && (
        <>
          <textarea className="input" rows={6} placeholder={'Rs.450.00 debited from A/c XX1234 on 12-03-26 to VPA zomato@icici...\nOne transaction per line'} value={paste} onChange={(e) => setPaste(e.target.value)} />
          <button className="btn primary block" disabled={!paste.trim()} onClick={() => process(parsePastedText(paste))}><Sparkles size={18} /> Analyze</button>
        </>
      )}
      {busy && <div className="scan"><div className="scan-bar" /> Reading & classifying…</div>}
    </div>
  );

  return (
    <div className="stack">
      <div className="import-stats">
        <div><b>{stats.found}</b><small>spends found</small></div>
        <div><b>{stats.inRange}</b><small>during trip</small></div>
        <div className="warn"><b>{stats.flagged}</b><small>look personal</small></div>
      </div>

      <div className="row between">
        <label className="toggle-row small"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /><span className="switch" /> Show outside trip dates</label>
        <div className="row gap small">
          <button className="link" onClick={() => setRows(rows.map((r) => (visible.includes(r) ? { ...r, action: 'split' } : r)))}>All</button>
          <button className="link" onClick={() => setRows(rows.map((r) => (visible.includes(r) ? { ...r, action: 'skip' } : r)))}>None</button>
        </div>
      </div>

      <div className="import-list">
        {visible.map((r) => (
          <div key={r.key} className={`import-row ${r.action} ${r.flagged ? 'flagged' : ''}`}>
            <div className="import-main">
              <span className="cat-emoji" style={{ background: CATEGORIES[r.category].color + '33' }}>{CATEGORIES[r.category].emoji}</span>
              <div className="grow">
                <input className="inline-edit" value={r.title} onChange={(e) => setRow(r.key, { title: e.target.value })} />
                <small className="muted">{prettyDate(r.date)} · <select className="inline-select" value={r.category} onChange={(e) => setRow(r.key, { category: e.target.value })}>
                  {Object.entries(CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.emoji} {c.label}</option>)}
                </select></small>
              </div>
              <b>{money(r.amount, trip.currency)}</b>
            </div>
            {r.flagReasons.length > 0 && (
              <div className="flags">{r.flagReasons.map((f) => <span key={f}><Flag size={11} /> {f}</span>)}</div>
            )}
            <div className="seg tiny">
              {[['skip', 'Skip'], ['split', 'Split'], ['mine', 'Personal']].map(([k, l]) => (
                <button key={k} className={r.action === k ? 'on' : ''} onClick={() => { haptic(5); setRow(r.key, { action: k }); }}>{l}</button>
              ))}
            </div>
          </div>
        ))}
        {!visible.length && <p className="muted center-text">No spends during trip dates. Toggle "Show outside trip dates".</p>}
      </div>

      <div className="field">
        <span>Split shared ones with</span>
        <div className="chips">
          {trip.members.map((m) => (
            <button key={m.id} className={`chip ${splitWith.includes(m.id) ? 'on' : ''}`}
              onClick={() => setSplitWith(splitWith.includes(m.id) ? splitWith.filter((x) => x !== m.id) : [...splitWith, m.id])}>{m.name}</button>
          ))}
        </div>
      </div>

      <div className="sticky-cta">
        <button className="btn ghost" onClick={() => setRows(null)}>Back</button>
        <button className="btn primary block" disabled={busy} onClick={doImport}>
          Import {stats.count} · {money(stats.split, trip.currency, true)} shared
        </button>
      </div>
    </div>
  );
}
