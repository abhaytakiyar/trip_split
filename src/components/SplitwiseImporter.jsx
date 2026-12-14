import { useMemo, useRef, useState } from 'react';
import { Check, FileUp } from 'lucide-react';
import { addExpensesBulk, uid8 } from '../lib/db';
import { CATEGORIES } from '../lib/classifier';
import { haptic, money } from '../lib/format';
import { canManageTrip, tripRole } from '../lib/permissions';
import { buildSplitwiseExpense, NEW_GUEST, parseSplitwiseCSV, parseSplitwiseRows, resolveSplitwiseMembers } from '../lib/splitwiseImport';
import { screenshotSuggestions } from '../lib/splitwiseScreenshots';
import { createLocalOcrWorker } from '../lib/localOcr';
import { splitwiseDateUpdates } from '../lib/tripDates';
import { useToast } from './ui';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const expectedHeader = ['date', 'description', 'category', 'cost', 'currency'];

export default function SplitwiseImporter({ trip, uid, expenses, onClose, onImportingChange }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [mapping, setMapping] = useState([]);
  const [selected, setSelected] = useState({});
  const [entries, setEntries] = useState({});
  const [categories, setCategories] = useState({});
  const [confirmed, setConfirmed] = useState({});
  const [allowDuplicate, setAllowDuplicate] = useState({});
  const [screenshotPerson, setScreenshotPerson] = useState('');
  const [suggested, setSuggested] = useState({});
  const [autoReady, setAutoReady] = useState({});
  const [scanConflicts, setScanConflicts] = useState({});
  const [scanStatus, setScanStatus] = useState('');
  const [screenshotMatchedKeys, setScreenshotMatchedKeys] = useState({});
  const [step, setStep] = useState(1);
  const [reviewFilter, setReviewFilter] = useState('matched');
  const [busy, setBusy] = useState(false);
  const importLock = useRef(false);
  const screenshotTexts = useRef([]);
  const members = trip.members.filter((member) => !member.uid || trip.memberUids.includes(member.uid));
  const canCreateGuests = canManageTrip(tripRole(trip, uid));
  const existingKeys = useMemo(() => new Set(expenses.map((expense) => expense.sourceSplitwiseKey).filter(Boolean)), [expenses]);
  const duplicateKeys = useMemo(() => {
    const seen = new Set();
    const repeated = new Set();
    data?.expenses.forEach((row) => {
      if (seen.has(row.sourceKey)) repeated.add(row.sourceKey);
      seen.add(row.sourceKey);
    });
    return repeated;
  }, [data]);
  const possibleDuplicate = (row) => existingKeys.has(row.sourceKey) || duplicateKeys.has(row.sourceKey);

  const readFile = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > MAX_FILE_SIZE) throw new Error('Choose a file smaller than 5 MB.');
      let parsed;
      let sheetName = '';
      if (/\.csv$/i.test(file.name)) {
        parsed = parseSplitwiseCSV(await file.text(), trip.currency);
      } else if (/\.xlsx$/i.test(file.name)) {
        const { default: readExcelFile } = await import('read-excel-file/browser');
        const sheets = await readExcelFile(file);
        const matching = sheets.filter(({ data: rows }) => {
          const first = rows.find((row) => row.some((cell) => String(cell ?? '').trim()));
          return first && expectedHeader.every((name, i) => String(first[i] ?? '').trim().toLowerCase() === name);
        });
        if (matching.length !== 1) throw new Error('The workbook must contain exactly one sheet with Splitwise export columns.');
        sheetName = matching[0].sheet;
        parsed = parseSplitwiseRows(matching[0].data, trip.currency);
      } else throw new Error('Choose a Splitwise .csv or .xlsx file.');
      const repeated = new Set();
      const seen = new Set();
      parsed.expenses.forEach((row) => {
        if (seen.has(row.sourceKey)) repeated.add(row.sourceKey);
        seen.add(row.sourceKey);
      });
      setMapping(parsed.members.map((name) => {
        const matches = members.filter((member) => member.name.trim().toLowerCase() === name.toLowerCase());
        return matches.length === 1 ? matches[0].id : matches.length === 0 && canCreateGuests && name.length <= 40 ? NEW_GUEST : '';
      }));
      setSelected(Object.fromEntries(parsed.expenses.map((row) => [row.key, !row.error && !existingKeys.has(row.sourceKey) && !repeated.has(row.sourceKey)])));
      setEntries({});
      setCategories({});
      setConfirmed({});
      setAllowDuplicate({});
      setScreenshotPerson('');
      setSuggested({});
      setAutoReady({});
      setScanConflicts({});
      setScanStatus('');
      setScreenshotMatchedKeys({});
      screenshotTexts.current = [];
      setData({ ...parsed, sheetName });
      setStep(1);
      setReviewFilter('matched');
    } catch (error) {
      toast(`Could not read Splitwise file: ${error.message}`, 'err');
    } finally { setBusy(false); }
  };

  const setAmount = (rowKey, memberIndex, field, value) => {
    haptic(5);
    setEntries((current) => ({
      ...current,
      [rowKey]: {
        ...current[rowKey],
        [memberIndex]: { ...current[rowKey]?.[memberIndex], [field]: value }
      }
    }));
    setSuggested((current) => ({ ...current, [rowKey]: false }));
    setAutoReady((current) => ({ ...current, [rowKey]: false }));
    setConfirmed((current) => ({ ...current, [rowKey]: false }));
  };

  const readScreenshots = async (event) => {
    haptic(5);
    const files = Array.from(event.target.files);
    event.target.value = '';
    if (!files.length) return;
    if (screenshotPerson === '') return toast('Choose who “you” refers to in the screenshots.', 'err');
    if (files.length > 10 || files.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)) {
      return toast('Choose up to 10 JPEG, PNG or WebP screenshots, each under 10 MB.', 'err');
    }
    let worker;
    setBusy(true);
    onImportingChange(true);
    setScanStatus('Preparing screenshot reader…');
    try {
      for (const file of files) {
        const image = await createImageBitmap(file);
        const pixels = image.width * image.height;
        image.close();
        if (pixels > 20000000) throw new Error('Each screenshot must be at most 20 megapixels.');
      }
      const texts = [];
      for (let i = 0; i < files.length; i++) {
        setScanStatus(`Reading screenshot ${i + 1} of ${files.length}…`);
        if (!worker) worker = await createLocalOcrWorker();
        const result = await worker.recognize(files[i]);
        texts.push(result.data.text);
      }
      const allTexts = [...screenshotTexts.current, ...texts];
      const { matches, conflicts } = screenshotSuggestions(allTexts, data, Number(screenshotPerson));
      screenshotTexts.current = allTexts;
      const applicable = Object.fromEntries(Object.entries(matches).filter(([key]) =>
        !Object.values(entries[key] || {}).some((amounts) => Object.values(amounts).some((value) => value !== ''))));
      const keys = Object.keys(applicable);
      if (keys.length) {
        setEntries((current) => ({ ...current, ...Object.fromEntries(keys.map((key) => [key, applicable[key].entries])) }));
        setSuggested((current) => ({ ...current, ...Object.fromEntries(keys.map((key) => [key, true])) }));
      }
      const eligible = Object.entries(matches).filter(([key]) => applicable[key] || suggested[key]);
      setAutoReady((current) => ({
        ...current,
        ...Object.fromEntries(eligible.map(([key]) => [key, true])),
        ...Object.fromEntries(conflicts.map((key) => [key, false]))
      }));
      setConfirmed((current) => ({
        ...current,
        ...Object.fromEntries([...keys, ...conflicts].map((key) => [key, false]))
      }));
      setScanConflicts(Object.fromEntries(conflicts.map((key) => [key, true])));
      const matchedKeys = Object.fromEntries([
        ...Object.keys(matches).map((key) => [key, true]),
        ...conflicts.map((key) => [key, false])
      ]);
      setScreenshotMatchedKeys(matchedKeys);
      setSelected((current) => Object.fromEntries(data.expenses.map((row) => [
        row.key,
        !row.error && !possibleDuplicate(row) && Boolean(matchedKeys[row.key])
      ])));
      const matchCount = eligible.length;
      if (conflicts.length) {
        setScanStatus(`${matchCount} matched · ${conflicts.length} need review`);
        haptic([10, 40, 10]);
      } else if (matchCount) {
        setScanStatus(`${matchCount} expenses matched · amounts ready`);
        haptic(20);
      } else {
        setScanStatus('No expenses matched · check the screenshots and export');
        haptic([20, 40, 20]);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setScanStatus(`Could not read screenshots: ${message}`);
      toast(`Could not read screenshots: ${message}`, 'err');
    } finally {
      try {
        if (worker) await worker.terminate();
      } catch (error) {
        toast(`Could not close the screenshot reader: ${error instanceof Error ? error.message : String(error)}`, 'err');
      } finally {
        setBusy(false);
        onImportingChange(false);
      }
    }
  };

  const importExpenses = async () => {
    if (importLock.current) return;
    const chosen = data.expenses.filter((row) => selected[row.key]);
    if (!chosen.length) return toast('Select at least one expense to import.', 'err');
    let resolved;
    try { resolved = resolveSplitwiseMembers(data.members, mapping, trip, uid, uid8); }
    catch (error) { return toast(error.message, 'err'); }
    const list = [];
    for (const row of chosen) {
      if (possibleDuplicate(row) && !allowDuplicate[row.key]) return toast(`Confirm the possible duplicate: ${row.title}`, 'err');
      if (!confirmed[row.key] && !autoReady[row.key]) return toast(`Review and confirm: ${row.title}`, 'err');
      try {
        list.push(buildSplitwiseExpense(row, data.members, resolved.mapping, entries[row.key] || {}, categories[row.key] || 'other', uid));
      } catch (error) { return toast(`${row.title}: ${error.message}`, 'err'); }
    }
    importLock.current = true;
    setBusy(true);
    onImportingChange(true);
    try {
      await addExpensesBulk(trip.id, list, resolved.guests, { splitwiseDateRange: data.dateRange });
      haptic(20);
      toast(`Imported ${list.length} Splitwise expenses`);
      onClose('saved');
    } catch (error) {
      toast(`Import failed: ${error.message}`, 'err');
    } finally { importLock.current = false; setBusy(false); onImportingChange(false); }
  };

  const updateDatesOnly = async () => {
    if (importLock.current) return;
    importLock.current = true;
    setBusy(true);
    onImportingChange(true);
    try {
      await addExpensesBulk(trip.id, [], [], { splitwiseDateRange: data.dateRange });
      toast('Trip dates updated from Splitwise');
      onClose('saved');
    } catch (error) {
      toast(`Could not update trip dates: ${error.message}`, 'err');
    } finally { importLock.current = false; setBusy(false); onImportingChange(false); }
  };

  if (!data) return (
    <div className="stack">
      <p className="muted small">Choose a Splitwise group export. Your file is read on this device. Firebase imports require an internet connection.</p>
      <label className="dropzone" aria-disabled={busy}>
        <FileUp size={34} />
        <strong>{busy ? 'Reading file…' : 'Choose Splitwise file'}</strong>
        <small>CSV or Excel .xlsx · up to 5 MB</small>
        <input type="file" className="visually-hidden" disabled={busy} accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={readFile} />
      </label>
    </div>
  );

  const chosen = data.expenses.filter((row) => selected[row.key]);
  const count = chosen.length;
  const memberErrors = data.members.map((name, index) => {
    const id = mapping[index];
    if (!id) return 'Choose a trip member.';
    if (id === NEW_GUEST) {
      if (!canCreateGuests) return 'Only owners and admins can add guests.';
      return name.length > 40 ? 'Guest names must be at most 40 characters.' : '';
    }
    if (!members.some((member) => member.id === id)) return 'Choose an active trip member.';
    return mapping.filter((memberId) => memberId === id).length > 1 ? 'Each Splitwise member must map to a different trip member.' : '';
  });
  const validationMapping = data.members.map((_, index) => `member-${index}`);
  const rowRequirements = Object.fromEntries(chosen.map((row) => {
    let amountError = '';
    try {
      buildSplitwiseExpense(row, data.members, validationMapping, entries[row.key] || {}, categories[row.key] || 'other', uid);
    } catch (error) {
      amountError = error.message;
    }
    return [row.key, {
      amountError,
      review: !amountError && !confirmed[row.key] && !autoReady[row.key],
      duplicate: possibleDuplicate(row) && !allowDuplicate[row.key]
    }];
  }));
  const pendingCount = Object.values(rowRequirements).filter((row) => row.amountError || row.review || row.duplicate).length;
  let dateUpdates = {};
  let dateError = '';
  try { dateUpdates = splitwiseDateUpdates(trip, data.dateRange, uid); }
  catch (error) { dateError = error.message; }
  const datesChange = Object.keys(dateUpdates).length > 0;
  const outsideCount = data.dateRange ? expenses.filter((expense) => expense.date
    && (expense.date < data.dateRange.startDate || expense.date > data.dateRange.endDate)).length : 0;
  const hasScreenshotMatches = Object.keys(screenshotMatchedKeys).length > 0;
  const matchedRows = data.expenses.filter((row) => !row.error
    && (!hasScreenshotMatches ? selected[row.key] : screenshotMatchedKeys[row.key] && selected[row.key]));
  const skippedRows = data.expenses.filter((row) => !row.error
    && (hasScreenshotMatches ? !screenshotMatchedKeys[row.key] : false));
  const importAmount = matchedRows.reduce((sum, row) => sum + (selected[row.key] ? row.amount : 0), 0);
  const stepItems = [
    ['Export', 0],
    ['People', 1],
    ['Screenshots', 2],
    ['Review', 3]
  ];
  return (
    <div className="stack">
      <div className="splitwise-stepper" aria-label="Splitwise import progress">
        {stepItems.map(([label, index]) => (
          <button type="button" key={label}
            className={step === index || (index === 0 && step >= 1) ? 'on' : ''}
            aria-current={step === index ? 'step' : undefined}
            disabled={index === 0 || index > step + 1}
            onClick={() => index > 0 && setStep(index)}>
            <span>{index === 0 ? '✓' : index}</span><small>{label}</small>
          </button>
        ))}
      </div>
      {data.dateRange && <p className="muted small">Export range: {data.dateRange.startDate} – {data.dateRange.endDate}</p>}
      {dateError && <p className="error">{dateError}</p>}
      {outsideCount > 0 && <p className="muted small">{outsideCount} existing expense(s) are outside this range and will not be deleted.</p>}
      {datesChange && !dateError && (
        <button type="button" className="btn ghost" disabled={busy} onClick={updateDatesOnly}>Update trip dates only</button>
      )}
      {data.sheetName && <p className="muted small">Workbook sheet: {data.sheetName}</p>}
      {data.paymentsSkipped > 0 && <p className="muted small">{data.paymentsSkipped} payment(s) skipped.</p>}
      {!count && <p className="muted small">Select one or more expenses to continue.</p>}
      {step === 1 && count > 0 && (memberErrors.some(Boolean) || dateError || pendingCount > 0) && (
        <div className="card glass splitwise-status" aria-live="polite">
          <span>{memberErrors.some(Boolean) ? 'Match all Splitwise members' : pendingCount > 0 ? 'Review highlighted expense amounts' : dateError}</span>
          {pendingCount > 0 && <small>{pendingCount} expense(s)</small>}
        </div>
      )}
      {step === 2 && <details className="splitwise-screenshot-tools" open>
        <summary>Optional: fill from screenshots</summary>
        <div className="stack">
        <label className="field">
          <span>Who is “you” in the screenshots?</span>
          <div className="member-pick splitwise-person-pick" role="radiogroup" aria-label="Who is you in the screenshots">
            {data.members.map((name, index) => (
              <button type="button" role="radio" aria-checked={screenshotPerson === String(index)} key={name}
                className={screenshotPerson === String(index) ? 'on' : ''} disabled={busy}
                onClick={() => {
            haptic(5);
            setEntries((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !suggested[key])));
            setSuggested({});
            setAutoReady({});
            setScanConflicts({});
            setScanStatus('');
            setScreenshotMatchedKeys({});
            screenshotTexts.current = [];
            setScreenshotPerson(String(index));
            setConfirmed({});
            setSelected(Object.fromEntries(data.expenses.map((row) => [
              row.key,
              !row.error && !possibleDuplicate(row)
            ])));
                }}>
                <span className="splitwise-person-avatar">{name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span>
                <small>{name}</small>
              </button>
            ))}
          </div>
        </label>
        <label className="btn ghost" aria-disabled={busy || screenshotPerson === ''}>
          <FileUp size={18} /> Add screenshots
          <input type="file" className="visually-hidden" multiple accept="image/jpeg,image/png,image/webp"
            disabled={busy || screenshotPerson === ''} onChange={readScreenshots} />
        </label>
        {scanStatus && <p className="muted small" role="status">{scanStatus}</p>}
        </div>
      </details>}
      {step === 1 && <details className="splitwise-member-tools" open>
        <summary>Match Splitwise members</summary>
        <div className="stack">
        {data.members.map((name, i) => (
          <div className="field" key={name}>
            <span>{name}</span>
            <div className="splitwise-map-options" role="radiogroup" aria-label={`Match ${name}`}>
              {members.map((member) => (
                <button type="button" role="radio" aria-checked={mapping[i] === member.id}
                  className={`splitwise-map-option ${mapping[i] === member.id ? 'on' : ''}`} key={member.id}
                  disabled={busy} onClick={() => {
                    haptic(5);
                    setMapping((current) => current.map((id, index) => index === i ? member.id : id));
                    setConfirmed({});
                  }}>
                  {mapping[i] === member.id && <Check size={14} />}
                  <span>{member.name}</span>
                </button>
              ))}
              {canCreateGuests && name.length <= 40 && (
                <button type="button" role="radio" aria-checked={mapping[i] === NEW_GUEST}
                  className={`splitwise-map-option ${mapping[i] === NEW_GUEST ? 'on' : ''}`}
                  disabled={busy} onClick={() => {
                    haptic(5);
                    setMapping((current) => current.map((id, index) => index === i ? NEW_GUEST : id));
                    setConfirmed({});
                  }}>
                  {mapping[i] === NEW_GUEST && <Check size={14} />}
                  <span>Create guest: {name}</span>
                </button>
              )}
            </div>
            {memberErrors[i] && <small className="error">Required: {memberErrors[i]}</small>}
            {name.length > 40 && <small className="muted">Guest names must be at most 40 characters; match an existing member.</small>}
          </div>
        ))}
        </div>
      </details>}
      {step === 3 && <div className="splitwise-rows">
        <div className="splitwise-review-summary" role="status" aria-live="polite">
          <div><small>Matched</small><strong>{matchedRows.length}</strong></div>
          <div><small>Skipped</small><strong>{skippedRows.length}</strong></div>
          <div><small>Import total</small><strong>{money(importAmount / 100, trip.currency)}</strong></div>
        </div>
        {skippedRows.length > 0 && (
          <div className="splitwise-review-filter" role="group" aria-label="Review filter">
            <button type="button" className={reviewFilter === 'matched' ? 'on' : ''} onClick={() => setReviewFilter('matched')}>Matched</button>
            <button type="button" className={reviewFilter === 'skipped' ? 'on' : ''} onClick={() => setReviewFilter('skipped')}>Skipped</button>
          </div>
        )}
        {reviewFilter === 'matched' && matchedRows.map((row) => (
          <div className="card glass splitwise-row" key={row.key}>
            <label className="splitwise-select">
              <input type="checkbox" checked={Boolean(selected[row.key])} disabled={Boolean(row.error) || busy}
                onChange={(event) => {
                  haptic(5);
                  setSelected((current) => ({ ...current, [row.key]: event.target.checked }));
                }} />
              <span><b>{row.title || 'Invalid expense'}</b><br /><small className="muted">{row.date || 'Invalid date'} · {row.amount > 0 ? money(row.amount / 100, trip.currency) : 'Invalid amount'}</small></span>
            </label>
            {row.error && <p className="error">{row.error}</p>}
            {!row.error && possibleDuplicate(row) && <p className="error">Possible duplicate: an identical row is in this file or was previously imported.</p>}
            {!row.error && Object.keys(screenshotMatchedKeys).length > 0 && !screenshotMatchedKeys[row.key] && (
              <p className="muted small">Not matched in the screenshots — skipped.</p>
            )}
            {!row.error && Object.keys(screenshotMatchedKeys).length > 0 && screenshotMatchedKeys[row.key] && (
              <p className="ok small">Matched in screenshots.</p>
            )}
            {!row.error && scanConflicts[row.key] && <p className="muted small">Screenshot details are unclear. Confirm or correct them below.</p>}
            {rowRequirements[row.key]?.amountError && <p className="error">{rowRequirements[row.key].amountError}</p>}
            {rowRequirements[row.key]?.review && !rowRequirements[row.key]?.amountError && <p className="muted small">Confirm that the screenshot amounts are correct.</p>}
            {rowRequirements[row.key]?.duplicate && <p className="muted small">Check the duplicate confirmation before importing.</p>}
            {!row.error && selected[row.key] && (
              <details>
                <summary>{autoReady[row.key] ? 'Amounts matched from screenshot' : confirmed[row.key] ? 'Amounts reviewed ✓' : 'Review payer and split amounts'}</summary>
                <div className="stack">
                  {autoReady[row.key] && <p className="muted small">Matched to the screenshot and exported balance.</p>}
                  {!autoReady[row.key] && <p className="muted small">Enter paid and share amounts for each person. Use 0 where needed.</p>}
                  {data.members.map((name, i) => (
                    <div className="splitwise-member compact" key={name}>
                      <div className="splitwise-member-head">
                        <b>{name}</b>
                        <small className="muted">{money(row.net[i] / 100, trip.currency)} balance change</small>
                      </div>
                      <div className="grid2">
                        <label className="field"><span>Paid (required)</span><input className="input" type="number" min="0" step="0.01" aria-required="true" disabled={busy}
                          aria-label={`${row.title}: ${name} paid`} value={entries[row.key]?.[i]?.paid ?? ''}
                          onChange={(event) => setAmount(row.key, i, 'paid', event.target.value)} /></label>
                        <label className="field"><span>Share (required)</span><input className="input" type="number" min="0" step="0.01" aria-required="true" disabled={busy}
                          aria-label={`${row.title}: ${name} share`} value={entries[row.key]?.[i]?.owed ?? ''}
                          onChange={(event) => setAmount(row.key, i, 'owed', event.target.value)} /></label>
                      </div>
                    </div>
                  ))}
                  <label className="field"><span>Category (original: {row.sourceCategory || 'not specified'})</span>
                    <select className="input" disabled={busy} value={categories[row.key] || 'other'} onChange={(event) => {
                      setCategories((current) => ({ ...current, [row.key]: event.target.value }));
                      setConfirmed((current) => ({ ...current, [row.key]: false }));
                    }}>
                      {Object.entries(CATEGORIES).map(([id, category]) => <option key={id} value={id}>{category.label}</option>)}
                    </select>
                  </label>
                  {possibleDuplicate(row) && <label className="splitwise-select"><input type="checkbox" disabled={busy} checked={Boolean(allowDuplicate[row.key])}
                    onChange={(event) => setAllowDuplicate((current) => ({ ...current, [row.key]: event.target.checked }))} /> Import despite the possible duplicate</label>}
                  {autoReady[row.key]
                    ? <p className="ok small">Verified automatically; no extra confirmation is needed.</p>
                    : <label className="splitwise-select"><input type="checkbox" disabled={busy || Boolean(rowRequirements[row.key]?.amountError)}
                      checked={Boolean(confirmed[row.key])}
                      onChange={(event) => setConfirmed((current) => ({ ...current, [row.key]: event.target.checked }))} /> I checked the original payer and split amounts</label>}
                </div>
              </details>
            )}
          </div>
        ))}
        {reviewFilter === 'skipped' && <div className="splitwise-skipped-list">
          {skippedRows.map((row) => (
            <div key={row.key} className="splitwise-skipped-row">
              <span>{row.title}</span>
              <small>{row.date} · {money(row.amount / 100, trip.currency)}</small>
            </div>
          ))}
          {!skippedRows.length && <p className="muted small">No skipped transactions.</p>}
        </div>}
      </div>}
      <div className="sticky-cta">
        <button type="button" className="btn ghost" disabled={busy} onClick={() => step === 1 ? setData(null) : setStep(step - 1)}>
          {step === 1 ? 'Back' : 'Previous'}
        </button>
        {step < 3 ? (
          <button type="button" className="btn primary block" disabled={busy || (step === 1 && memberErrors.some(Boolean)) || Boolean(dateError)}
            onClick={() => setStep(step + 1)}>{step === 1 ? 'Continue to screenshots' : 'Review matched transactions'}</button>
        ) : (
          <button type="button" className="btn primary block" disabled={busy || !count || Boolean(dateError)} onClick={importExpenses}>{busy ? 'Importing…' : `Import ${count} expenses`}</button>
        )}
      </div>
    </div>
  );
}
