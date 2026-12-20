import { createContext, useContext, useEffect, useState } from 'react';
import { firebaseBackendEnabled } from '../firebase';
import { syncExpenseDraft } from '../lib/firestoreDb';
import { deleteExpenseDraft, listExpenseDrafts, replaceExpenseDraft, showExpenseSyncBanner, subscribeExpenseDrafts } from '../lib/offlineExpenses';
import { useAuth } from '../context/AuthContext';
import { Sheet, useToast } from './ui';

const ExpenseSyncContext = createContext([]);
export const useExpenseDrafts = () => useContext(ExpenseSyncContext);
const ExpenseSyncStateContext = createContext({ status: 'idle', retry: () => {} });
export const useExpenseSyncState = () => useContext(ExpenseSyncStateContext);

function isTransient(error) {
  return ['unavailable', 'deadline-exceeded', 'cancelled', 'aborted', 'resource-exhausted'].includes(error?.code);
}

export default function ExpenseSync({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const uid = firebaseBackendEnabled ? user?.uid : null;
  const [draftState, setDraftState] = useState({ uid: null, operations: [] });
  const operations = draftState.uid === uid ? draftState.operations : [];
  const [online, setOnline] = useState(navigator.onLine);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncStatus, setSyncStatus] = useState({ kind: 'idle', text: '' });
  const retrySync = () => window.dispatchEvent(new Event('tripsplit-expense-sync-now'));

  useEffect(() => {
    if (!uid) { setDraftState({ uid: null, operations: [] }); setError(''); setRetrying(false); return undefined; }
    let active = true;
    let running = false;
    let refreshVersion = 0;
    let timer;
    setError('');
    setRetrying(false);
    setSyncStatus({ kind: 'idle', text: '' });
    const refresh = async () => {
      const version = ++refreshVersion;
      try {
        const drafts = await listExpenseDrafts(uid);
        if (active && version === refreshVersion) setDraftState({ uid, operations: drafts });
      } catch (e) {
        if (active && version === refreshVersion) setError(`Expense drafts are unavailable: ${e.message}`);
      }
    };
    const flush = async () => {
      if (!active || running || !navigator.onLine) return;
      if (!navigator.locks) {
        setError('This browser cannot safely sync expense drafts across tabs. Use a supported browser.');
        return;
      }
      running = true;
      setSyncStatus({ kind: 'syncing', text: 'Syncing expense drafts…' });
      try {
        await navigator.locks.request(`tripsplit-expense-sync-${uid}`, { ifAvailable: true }, async (lock) => {
          if (!lock || !active) return;
          const drafts = await listExpenseDrafts(uid);
          const blocked = new Set();
          let transientFailure = false;
          for (const draft of drafts) {
            if (!active || !navigator.onLine) break;
            const key = `${draft.tripId}/${draft.expenseId}`;
            if (draft.status !== 'pending') { blocked.add(key); continue; }
            if (blocked.has(key)) continue;
            try {
              const result = await syncExpenseDraft(draft);
              if (!active) break;
              if (result.status === 'conflict') {
                await replaceExpenseDraft({ ...draft, status: 'conflict', current: result.current });
                blocked.add(key);
              } else await deleteExpenseDraft(draft.sequence);
            } catch (e) {
              if (!active) break;
              if (isTransient(e)) { transientFailure = true; break; }
              await replaceExpenseDraft({ ...draft, status: 'failed', error: e.message });
              blocked.add(key);
            }
          }
          if (active) setRetrying(transientFailure);
        });
      } catch (e) {
        if (active) setError(`Expense sync could not run: ${e.message}`);
      } finally {
        running = false;
        if (active) setSyncStatus({ kind: 'idle', text: '' });
        if (active) await refresh();
      }
    };
    const changed = () => {
      refresh();
      clearTimeout(timer);
      timer = setTimeout(flush, 300);
    };
    const connectivity = () => { setOnline(navigator.onLine); changed(); };
    const retryNow = () => changed();
    const unsubscribe = subscribeExpenseDrafts(changed);
    window.addEventListener('online', connectivity);
    window.addEventListener('offline', connectivity);
    window.addEventListener('tripsplit-expense-sync-now', retryNow);
    const interval = setInterval(changed, 15000);
    changed();
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(interval);
      unsubscribe();
      window.removeEventListener('online', connectivity);
      window.removeEventListener('offline', connectivity);
      window.removeEventListener('tripsplit-expense-sync-now', retryNow);
    };
  }, [uid]);

  const resolve = async (draft, choice) => {
    if (busy) return;
    setBusy(true);
    try {
      if (!navigator.locks) throw new Error('This browser cannot safely resolve drafts across tabs.');
      await navigator.locks.request(`tripsplit-expense-sync-${uid}`, async () => {
        const latest = (await listExpenseDrafts(uid)).find((item) => item.sequence === draft.sequence);
        if (!latest || latest.status === 'pending') throw new Error('This draft has already changed. Review the latest status.');
        if (choice === 'discard') await deleteExpenseDraft(latest.sequence);
        else if (choice === 'retry') await replaceExpenseDraft({ ...latest, status: 'pending', error: '' });
        else if (choice === 'mine' && latest.action !== 'create' && latest.current && !latest.current.deleted) {
          await replaceExpenseDraft({ ...latest, status: 'pending', base: latest.current, current: null });
        } else throw new Error('This draft cannot overwrite a deleted or missing expense.');
      });
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const problems = operations.filter((op) => op.status !== 'pending');
  const syncError = error || (retrying ? 'Expense sync is temporarily unavailable. Drafts remain on this device and will retry automatically.' : '');
  return (
    <ExpenseSyncStateContext.Provider value={{ ...syncStatus, retry: retrySync }}>
      <ExpenseSyncContext.Provider value={operations}>
      {uid && <>
        {showExpenseSyncBanner(online, operations, syncError) && <button type="button" className={`sync-banner ${problems.length || syncError ? 'sync-warning' : ''}`} onClick={() => setOpen(true)}>
          {!online ? 'Offline · ' : ''}{syncError ? 'Expense sync needs attention' : syncStatus.kind === 'syncing' ? 'Syncing expense drafts…' : operations.length
            ? `Expense sync · ${operations.length} saved locally${problems.length ? ` · ${problems.length} need review` : ''}`
            : 'Expense drafts · none'}
        </button>}
        <Sheet open={open} onClose={() => setOpen(false)} title="Expense sync" tall>
          <div className="stack">
            <p className="muted small">Expense drafts stay on this device until saved to Firebase. Keep the app open when back online to sync. Clearing browser data can delete unsynced drafts. Trip settings and membership changes require a connection.</p>
            {!online && <p className="error">Offline: expense drafts will sync when a connection is available.</p>}
            {syncError && <p className="error">{syncError}</p>}
            {syncStatus.kind === 'syncing' && <p className="muted small">Syncing expense drafts…</p>}
            {online && operations.length > 0 && <button type="button" className="btn ghost" disabled={busy} onClick={retrySync}>Retry sync now</button>}
            {!operations.length && <p>No expense drafts are waiting on this device.</p>}
            {operations.map((draft) => (
              <div className="card glass stack" key={draft.sequence}>
                <strong>{draft.action === 'delete' ? 'Delete' : draft.action === 'create' ? 'New expense' : 'Expense edit'}: {draft.data?.title || draft.base?.title || 'Expense'}</strong>
                <small className="muted">Trip: {draft.tripId}</small>
                {draft.status === 'pending' && <p className="muted small">Saved locally · waiting to sync</p>}
                {draft.status === 'failed' && <p className="error">Could not sync: {draft.error}. Your draft remains on this device.</p>}
                {draft.status === 'conflict' && <>
                  <p className="error">This expense changed elsewhere. Compare both versions before choosing.</p>
                  <label className="field"><span>Your saved draft</span><textarea className="input" rows={5} readOnly value={JSON.stringify(draft.action === 'delete' ? draft.base : { ...draft.base, ...draft.data }, null, 2)} /></label>
                  <label className="field"><span>Current server version</span><textarea className="input" rows={5} readOnly value={draft.current ? JSON.stringify(draft.current, null, 2) : 'Expense no longer exists.'} /></label>
                  {(!draft.current || draft.current.deleted) && <p className="error">The server expense is missing or deleted. Your draft is retained here; it cannot overwrite the deleted record.</p>}
                </>}
                {draft.status !== 'pending' && <>
                  {draft.status === 'failed' && <button type="button" className="btn ghost" disabled={busy} onClick={() => resolve(draft, 'retry')}>Retry sync</button>}
                  {draft.status === 'conflict' && draft.action !== 'create' && draft.current && !draft.current.deleted &&
                    <button type="button" className="btn primary" disabled={busy} onClick={() => resolve(draft, 'mine')}>{draft.action === 'delete' ? 'Delete current expense' : 'Keep my changes'}</button>}
                  <button type="button" className="btn ghost" disabled={busy} onClick={() => resolve(draft, 'discard')}>Discard my draft</button>
                </>}
              </div>
            ))}
          </div>
        </Sheet>
      </>}
      {children}
      </ExpenseSyncContext.Provider>
    </ExpenseSyncStateContext.Provider>
  );
}
