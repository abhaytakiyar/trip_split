import { useMemo, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { addExpensesBulk, uid8 } from '../lib/db';
import { CATEGORIES } from '../lib/classifier';
import { money } from '../lib/format';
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
      screenshotTexts.current = [];
      setData({ ...parsed, sheetName });
    } catch (error) {
      toast(`Could not read Splitwise file: ${error.message}`, 'err');
    } finally { setBusy(false); }
  };

  const setAmount = (rowKey, memberIndex, field, value) => {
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
      worker = await createLocalOcrWorker();
      const texts = [];
      for (let i = 0; i < files.length; i++) {
        setScanStatus(`Reading screenshot ${i + 1} of ${files.length}…`);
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
        ...Object.fromEntries(eligible.map(([key, match]) => [key, match.clear])),
        ...Object.fromEntries(conflicts.map((key) => [key, false]))
      }));
      setConfirmed((current) => ({
        ...current,
        ...Object.fromEntries([...keys, ...conflicts].map((key) => [key, false]))
      }));
      setScanConflicts(Object.fromEntries(conflicts.map((key) => [key, true])));
      const readyCount = eligible.filter(([, match]) => match.clear).length;
      setScanStatus(`${keys.length} expense(s) filled; ${readyCount} automatically matched. ${conflicts.length} conflicting expense(s) require review. OCR can make mistakes.`);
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
      review: !confirmed[row.key] && !autoReady[row.key],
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
  return (
    <div className="stack">
      <p className="muted small">Splitwise exports balance changes, not original payments or shares. Enter the original amounts or use screenshot matching. OCR can make mistakes.</p>
      {data.dateRange && <p className="muted small">Splitwise transaction dates (including payments): {data.dateRange.startDate} – {data.dateRange.endDate}.
        {datesChange && ' Importing will set the trip dates to this range, even if it shortens them.'}</p>}
      {dateError && <p className="error">{dateError}</p>}
      {outsideCount > 0 && <p className="error">{outsideCount} existing transaction(s) fall outside the Splitwise date range; they will not be deleted.</p>}
      {datesChange && !dateError && (
        <button type="button" className="btn ghost" disabled={busy} onClick={updateDatesOnly}>Update trip dates only</button>
      )}
      {data.sheetName && <p className="muted small">Workbook sheet: {data.sheetName}</p>}
      {data.paymentsSkipped > 0 && <p className="error">{data.paymentsSkipped} payment(s) skipped. They will not be included in balances.</p>}
      <p className="muted small">Possible duplicates are unselected. Review existing expenses and include them only if appropriate.</p>
      <div className="card glass stack" aria-live="polite">
        <strong>Required before import</strong>
        {!count && <span>Select at least one expense.</span>}
        {memberErrors.some(Boolean) && <span>Match each Splitwise member to a different active trip member or an eligible new guest.</span>}
        {dateError && <span>{dateError}</span>}
        {pendingCount > 0 && <span>{pendingCount} selected expense(s) need amounts, review, or duplicate confirmation. See the requirements on each expense below.</span>}
        {count > 0 && !memberErrors.some(Boolean) && !dateError && !pendingCount && <span>All requirements are met for the selected expenses.</span>}
      </div>
      <div className="stack">
        <strong>Fill from Splitwise screenshots</strong>
        <p className="muted small">Choose screenshots showing who paid the full cost. Clear matches are ready automatically; unclear or multiple-payer expenses need review. OCR can make mistakes. Images stay on this device. Changing who “you” is clears unedited suggestions.</p>
        <p className="muted small">For automatic matching, use the English Splitwise expense list and show the full expense name, date and year, payer, amount, and your lent or borrowed amount. Add up to 10 JPEG, PNG or WebP images at a time; each must be at most 10 MB and 20 megapixels.</p>
        <label className="field">
          <span>Who is “you” in the screenshots?</span>
          <small className="muted">Required only when adding screenshots.</small>
          <select className="input" value={screenshotPerson} disabled={busy} onChange={(event) => {
            setEntries((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !suggested[key])));
            setSuggested({});
            setAutoReady({});
            setScanConflicts({});
            setScanStatus('');
            screenshotTexts.current = [];
            setScreenshotPerson(event.target.value);
            setConfirmed({});
          }}>
            <option value="">Select a Splitwise member</option>
            {data.members.map((name, index) => <option key={name} value={index}>{name}</option>)}
          </select>
        </label>
        <label className="btn ghost" aria-disabled={busy || screenshotPerson === ''}>
          <FileUp size={18} /> Add screenshots
          <input type="file" className="visually-hidden" multiple accept="image/jpeg,image/png,image/webp"
            disabled={busy || screenshotPerson === ''} onChange={readScreenshots} />
        </label>
        {scanStatus && <p className="muted small" role="status">{scanStatus}</p>}
      </div>
      <div className="stack">
        <strong>Match Splitwise members (required)</strong>
        <p className="muted small">{canCreateGuests
          ? 'Missing members can be added as guests when you import. Match yourself to your existing profile if the names differ.'
          : 'Only owners and admins can add guests. Match existing members or ask an owner or admin to add missing people.'} Each person must match a different trip member.</p>
        {data.members.map((name, i) => (
          <label className="field" key={name}>
            <span>{name}</span>
            <select className="input" aria-required="true" aria-invalid={Boolean(memberErrors[i])} disabled={busy} value={mapping[i] || ''} onChange={(event) => {
              setMapping((current) => current.map((id, index) => index === i ? event.target.value : id));
              setConfirmed({});
            }}>
              <option value="">Select trip member</option>
              {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
              {canCreateGuests && name.length <= 40 && <option value={NEW_GUEST}>Create guest: {name}</option>}
            </select>
            {memberErrors[i] && <small className="error">Required: {memberErrors[i]}</small>}
            {name.length > 40 && <small className="muted">Guest names must be at most 40 characters; match an existing member.</small>}
          </label>
        ))}
      </div>
      <div className="splitwise-rows">
        {data.expenses.map((row) => (
          <div className="card glass splitwise-row" key={row.key}>
            <label className="splitwise-select">
              <input type="checkbox" checked={Boolean(selected[row.key])} disabled={Boolean(row.error) || busy}
                onChange={(event) => setSelected((current) => ({ ...current, [row.key]: event.target.checked }))} />
              <span><b>{row.title || 'Invalid expense'}</b><br /><small className="muted">{row.date || 'Invalid date'} · {row.amount > 0 ? money(row.amount / 100, trip.currency) : 'Invalid amount'}</small></span>
            </label>
            {row.error && <p className="error">{row.error}</p>}
            {!row.error && possibleDuplicate(row) && <p className="error">Possible duplicate: an identical row is in this file or was previously imported.</p>}
            {!row.error && scanConflicts[row.key] && <p className="error">Conflicting screenshot details; {confirmed[row.key] ? 'manually reviewed.' : 'review this expense.'}</p>}
            {rowRequirements[row.key]?.amountError && <p className="error">Required: {rowRequirements[row.key].amountError}</p>}
            {rowRequirements[row.key]?.review && <p className="error">Required: Review payer and split details, then confirm below.</p>}
            {rowRequirements[row.key]?.duplicate && <p className="error">Required: Confirm the possible duplicate below.</p>}
            {!row.error && selected[row.key] && (
              <details>
                <summary>Review payer and split details{autoReady[row.key] ? ' · automatically matched' : confirmed[row.key] ? ' ✓' : suggested[row.key] ? ' · screenshot suggestion' : ''}</summary>
                <div className="stack">
                  {autoReady[row.key] && <p className="muted small">Ready from screenshot matching. OCR can make mistakes.</p>}
                  <p className="muted small">Enter both amounts for every person, including 0. Paid minus share must equal the exported change.</p>
                  {data.members.map((name, i) => (
                    <div className="splitwise-member" key={name}>
                      <b>{name}</b>
                      <small className="muted">Exported change: {money(row.net[i] / 100, trip.currency)}</small>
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
                  <label className="splitwise-select"><input type="checkbox" disabled={busy} checked={Boolean(confirmed[row.key])}
                    onChange={(event) => setConfirmed((current) => ({ ...current, [row.key]: event.target.checked }))} /> I checked the original payer and split amounts</label>
                </div>
              </details>
            )}
          </div>
        ))}
      </div>
      <div className="sticky-cta">
        <button type="button" className="btn ghost" disabled={busy} onClick={() => setData(null)}>Back</button>
        <button type="button" className="btn primary block" disabled={busy || !count || Boolean(dateError)} onClick={importExpenses}>{busy ? 'Importing…' : `Import ${count} expenses`}</button>
      </div>
    </div>
  );
}
