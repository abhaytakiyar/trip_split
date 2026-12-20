import { useEffect, useMemo, useRef, useState } from 'react';
import { FileUp, Lock, ClipboardPaste, Flag, Sparkles } from 'lucide-react';
import { parseStatementWithMetadata, parsePastedText, reconcileStatementTransactions } from '../lib/statementParser';
import { classifyAll, CATEGORIES } from '../lib/classifier';
import { addExpensesBulk } from '../lib/db';
import { money, haptic } from '../lib/format';
import { possibleStatementDuplicate } from '../lib/statementDuplicates';
import { effectiveEndDate, isoDate } from '../lib/tripDates';
import { Avatar, Sheet, useToast } from './ui';
import SplitwiseImporter from './SplitwiseImporter';
import DatePicker from './DatePicker';

export default function ImportSheet({ open, onClose, trip, me, uid, expenses }) {
  const [mode, setMode] = useState('statement');
  const [importing, setImporting] = useState(false);
  const close = (result) => {
    if (importing) return;
    setMode('statement');
    onClose(result);
  };
  const imported = (result) => { setImporting(false); setMode('statement'); onClose(result); };
  return (
    <Sheet open={open} onClose={close} title="Import expenses 📄" tall closeDisabled={importing}>
      {open && <>
        <div className="seg import-mode">
          <button type="button" disabled={importing} className={mode === 'statement' ? 'on' : ''} onClick={() => setMode('statement')}>Bank statement</button>
          <button type="button" disabled={importing} className={mode === 'splitwise' ? 'on' : ''} onClick={() => setMode('splitwise')}>Splitwise</button>
        </div>
        {mode === 'statement'
          ? <Importer {...{ trip, me, uid, expenses }} onClose={imported} onImportingChange={setImporting} />
          : <SplitwiseImporter {...{ trip, uid, expenses }} onClose={imported} onImportingChange={setImporting} />}
      </>}
    </Sheet>
  );
}

function Importer({ onClose, onImportingChange, trip, me, uid, expenses }) {
  const toast = useToast();
  const members = trip.members.filter((m) => !m.uid || trip.memberUids.includes(m.uid));
  const [payer, setPayer] = useState(me?.id || members[0].id);
  const [file, setFile] = useState(null);
  const [password, setPassword] = useState('');
  const [needPw, setNeedPw] = useState(false);
  const [paste, setPaste] = useState('');
  const [pasteDate, setPasteDate] = useState('');
  const [needsPasteDate, setNeedsPasteDate] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [splitWith, setSplitWith] = useState(() => members.map((m) => m.id));
  const [ocrSource, setOcrSource] = useState(false);
  const [ocrConfirmed, setOcrConfirmed] = useState(false);
  const [statementMetadata, setStatementMetadata] = useState(null);
  const [progress, setProgress] = useState('');
  const importLock = useRef(false);

  useEffect(() => {
    setRows((current) => current?.map((row) => ({ ...row, duplicateConfirmed: false })) || null);
  }, [expenses]);

  const process = (txns, usedOcr = false, metadata = null) => {
    const reconciled = reconcileStatementTransactions(txns);
    const classified = classifyAll(reconciled, { startDate: trip.startDate, endDate: effectiveEndDate(trip) });
    const candidates = classified.map((t, i) => ({ ...t, key: i }));
    const out = candidates.map((t) => {
      const dup = possibleStatementDuplicate(t, candidates, expenses, payer);
      const inRange = t.date >= trip.startDate && t.date <= effectiveEndDate(trip);
      return { ...t, inRange, action: !t.isDebit || !inRange || dup ? 'skip' : t.flagged ? 'mine' : 'split', duplicateConfirmed: false };
    });
    if (!out.length) { toast('No transactions found. Check the document or try a clearer image.', 'err'); return; }
    setOcrSource(usedOcr);
    setStatementMetadata(metadata);
    setOcrConfirmed(false);
    setRows(out);
    haptic(20);
  };

  const run = async (f = file, pw = password) => {
    if (!f) return;
    setBusy(true);
    onImportingChange(true);
    setProgress('Reading and classifying…');
    try {
      let usedOcr = false;
      const result = await parseStatementWithMetadata(f, pw || undefined, {
        onOcr: () => { usedOcr = true; },
        onProgress: setProgress,
        comparePaddle: false
      });
      process(result.transactions, usedOcr || result.document.scannedPages > 0, result.document);
      setNeedPw(false);
    } catch (e) {
      if (e.code === 'PASSWORD') { setNeedPw(true); if (pw) toast('Wrong password', 'err'); }
      else toast(`Couldn't read file: ${e.message}`, 'err');
    } finally { setBusy(false); onImportingChange(false); setProgress(''); }
  };

  const visible = useMemo(() => rows?.filter((r) => showAll || r.inRange) || [], [rows, showAll]);
  const stats = useMemo(() => {
    if (!rows) return null;
    const pick = rows.filter((r) => r.action !== 'skip');
    return {
      found: rows.length,
      inRange: rows.filter((r) => r.inRange && r.isDebit).length,
      flagged: rows.filter((r) => r.inRange && r.flagged && r.isDebit).length,
      count: pick.length,
      split: pick.filter((r) => r.action === 'split').reduce((a, r) => a + r.amount, 0)
    };
  }, [rows]);

  const setRow = (key, patch) => {
    setOcrConfirmed(false);
    setRows((rs) => rs.map((r) => {
      const affectsDuplicates = 'date' in patch || 'amount' in patch || 'isDebit' in patch;
      if (r.key !== key) return affectsDuplicates ? { ...r, duplicateConfirmed: false } : r;
      const updated = { ...r, ...patch };
      if (affectsDuplicates) updated.duplicateConfirmed = false;
      if ('date' in patch) updated.inRange = updated.date >= trip.startDate && updated.date <= effectiveEndDate(trip);
      if (patch.isDebit === false) updated.action = 'skip';
      return updated;
    }));
  };

  const analyzePaste = () => {
    const transactions = parsePastedText(paste);
    const missingDate = transactions.some((t) => !t.date);
    if (missingDate && !pasteDate) {
      setNeedsPasteDate(true);
      return;
    }
    setNeedsPasteDate(false);
    process(transactions.map((t) => t.date ? t : { ...t, date: pasteDate }));
  };

  const doImport = async () => {
    if (importLock.current) return;
    const chosen = rows.filter((r) => r.action !== 'skip');
    if (!chosen.length) return toast('Nothing selected', 'err');
    if (!splitWith.length) return toast('Pick who to split with', 'err');
    if (ocrSource && !ocrConfirmed) return toast('Confirm you checked the scanned transactions.', 'err');
    for (const row of chosen) {
      if (!row.isDebit) return toast('Credit transactions cannot be imported as expenses.', 'err');
      if (!isoDate(row.date)) return toast('Enter a valid date for every selected transaction.', 'err');
      if (!/^\d+(?:\.\d{1,2})?$/.test(String(row.amount)) || Number(row.amount) <= 0 || Number(row.amount) >= 100000000) {
        return toast('Enter a valid amount with at most two decimal places.', 'err');
      }
      if (!row.title.trim() || row.title.trim().length > 80) return toast('Enter a description of up to 80 characters.', 'err');
      if (possibleStatementDuplicate(row, rows, expenses, payer) && !row.duplicateConfirmed) {
        return toast('Confirm each selected possible duplicate before importing.', 'err');
      }
    }
    importLock.current = true;
    setBusy(true);
    onImportingChange(true);
    try {
      const result = await addExpensesBulk(trip.id, chosen.map((r) => ({
        type: 'expense', title: r.title.trim(), amount: Number(r.amount), paidBy: payer, date: r.date, category: r.category,
        splitType: 'equal', splits: Object.fromEntries(splitWith.map((id) => [id, 1])),
        personal: r.action === 'mine', flagged: r.action === 'split' && r.flagged, flagReasons: r.flagReasons,
        source: 'statement', rawDescription: r.description.slice(0, 200), note: '', createdBy: uid
      })));
      toast(result?.queued ? `Saved ${chosen.length} expenses on this device · waiting to sync` : `Imported ${chosen.length} expenses 🚀`);
      onClose('saved');
    } catch (e) { toast(e.message, 'err'); }
    finally { importLock.current = false; setBusy(false); onImportingChange(false); }
  };

  if (!rows) return (
    <div className="stack">
      <div className="field">
        <span>Whose statement is this?</span>
        <div className="member-pick">
          {members.map((m) => (
            <button type="button" key={m.id} className={payer === m.id ? 'on' : ''} onClick={() => setPayer(m.id)}>
              <Avatar member={m} size={34} /><small>{m.name.split(' ')[0]}</small>
            </button>
          ))}
        </div>
      </div>

      <label className="dropzone" aria-disabled={busy}>
        <FileUp size={34} />
        <strong>{file ? file.name : 'Tap to upload statement'}</strong>
        <small>PDF, CSV, text or JPEG/PNG/WebP · up to 15 MB · stays on this device</small>
        <input type="file" className="visually-hidden" disabled={busy} accept=".pdf,.csv,.txt,.jpg,.jpeg,.png,.webp,application/pdf,text/csv,text/plain,image/jpeg,image/png,image/webp"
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
          <div className="field">
            <DatePicker label="Date for messages without a date" value={pasteDate} onChange={(value) => { setPasteDate(value); setNeedsPasteDate(false); }} />
            <small className={needsPasteDate ? 'error' : 'muted'}>
              {needsPasteDate ? 'Choose the transaction date before analyzing.' : 'Only needed for messages that do not include a date. The same date is used for all undated messages.'}
            </small>
          </div>
          <button className="btn primary block" disabled={!paste.trim()} onClick={analyzePaste}><Sparkles size={18} /> Analyze</button>
        </>
      )}
      {busy && <div className="scan" role="status"><div className="scan-bar" /> {progress}</div>}
    </div>
  );

  return (
    <div className="stack">
      <div className="import-stats">
        <div><b>{stats.found}</b><small>transactions found</small></div>
        <div><b>{stats.inRange}</b><small>during trip</small></div>
        <div className="warn"><b>{stats.flagged}</b><small>look personal</small></div>
      </div>
      {ocrSource && <p className="error">OCR can misread or miss transactions. Compare dates, amounts, descriptions and debit/credit types with the original document.</p>}
      {statementMetadata?.pages?.length > 0 && <p className="muted small">
        Source: {statementMetadata.type === 'mixed' ? 'digital + scanned pages' : statementMetadata.type}
        {statementMetadata.scannedPages > 0 ? ` · ${statementMetadata.scannedPages} scanned page(s)` : ''}
      </p>}
      <p className="muted small">Credits are shown for review but cannot be imported as expenses. Possible duplicates are skipped unless you confirm them.</p>

      <div className="row between">
        <label className="toggle-row small"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /><span className="switch" /> Show outside trip dates</label>
        <div className="row gap small">
          <button className="link" onClick={() => { setOcrConfirmed(false); setRows(rows.map((r) => (visible.includes(r) && r.isDebit && !possibleStatementDuplicate(r, rows, expenses, payer) ? { ...r, action: 'split' } : r))); }}>All</button>
          <button className="link" onClick={() => { setOcrConfirmed(false); setRows(rows.map((r) => (visible.includes(r) ? { ...r, action: 'skip' } : r))); }}>None</button>
        </div>
      </div>

      <div className="import-list">
        {visible.map((r) => (
          <div key={r.key} className={`import-row ${r.action} ${r.flagged ? 'flagged' : ''}`}>
            <div className="import-main">
              <span className="cat-emoji" style={{ background: CATEGORIES[r.category].color + '33' }}>{CATEGORIES[r.category].emoji}</span>
              <div className="grow">
                <input className="inline-edit" aria-label="Transaction description" maxLength={80} value={r.title} onChange={(e) => setRow(r.key, { title: e.target.value })} />
                <small className="muted"><select className="inline-select" aria-label="Transaction category" value={r.category} onChange={(e) => setRow(r.key, { category: e.target.value })}>
                  {Object.entries(CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.emoji} {c.label}</option>)}
                </select></small>
              </div>
            </div>
            <div className="grid2">
              <DatePicker label="Date" value={r.date || ''} onChange={(value) => setRow(r.key, { date: value })} />
              <label className="field"><span>Amount ({trip.currency})</span><input className="input" type="number" min="0.01" step="0.01" value={r.amount} onChange={(e) => setRow(r.key, { amount: e.target.value })} /></label>
            </div>
            {(r.pageNumber || r.referenceNumber || r.confidence != null) && <p className="muted small">
              {r.pageNumber ? `Page ${r.pageNumber}` : 'Source'}
              {r.referenceNumber ? ` · Ref ${r.referenceNumber}` : ''}
              {r.confidence != null ? ` · ${r.engine || 'OCR'} confidence ${Math.round(r.confidence * 100)}%` : ''}
            </p>}
            <label className="field"><span>Transaction type</span><select className="input" value={r.isDebit ? 'debit' : 'credit'} onChange={(e) => setRow(r.key, { isDebit: e.target.value === 'debit' })}><option value="debit">Debit / expense</option><option value="credit">Credit / refund (not imported)</option></select></label>
            {r.flagReasons.length > 0 && (
              <div className="flags">{r.flagReasons.map((f) => <span key={f}><Flag size={11} /> {f}</span>)}</div>
            )}
            {possibleStatementDuplicate(r, rows, expenses, payer) && <label className="splitwise-select"><input type="checkbox" checked={r.duplicateConfirmed} onChange={(e) => setRow(r.key, { duplicateConfirmed: e.target.checked })} /> Possible duplicate: I checked and want to allow this transaction</label>}
            <div className="seg tiny">
              {[['skip', 'Skip'], ['split', 'Split'], ['mine', 'Personal']].map(([k, l]) => (
                <button key={k} disabled={!r.isDebit && k !== 'skip'} className={r.action === k ? 'on' : ''} onClick={() => { haptic(5); setRow(r.key, { action: k }); }}>{l}</button>
              ))}
            </div>
          </div>
        ))}
        {!visible.length && <p className="muted center-text">No spends during trip dates. Toggle "Show outside trip dates".</p>}
      </div>

      <div className="field">
        <span>Split shared ones with</span>
        <div className="chips">
          {members.map((m) => (
            <button key={m.id} className={`chip ${splitWith.includes(m.id) ? 'on' : ''}`}
              onClick={() => setSplitWith(splitWith.includes(m.id) ? splitWith.filter((x) => x !== m.id) : [...splitWith, m.id])}>{m.name}</button>
          ))}
        </div>
      </div>

      {ocrSource && <label className="splitwise-select"><input type="checkbox" checked={ocrConfirmed} onChange={(e) => setOcrConfirmed(e.target.checked)} /> I checked the scanned transactions against the original document</label>}
      <div className="sticky-cta">
        <button className="btn ghost" onClick={() => setRows(null)}>Back</button>
        <button className="btn primary block" disabled={busy} onClick={doImport}>
          Import {stats.count} · {money(stats.split, trip.currency)} shared
        </button>
      </div>
    </div>
  );
}
