import { useState, useSyncExternalStore } from 'react';
import { applyUpdate, isUpdateAvailable, subscribeToUpdates } from '../lib/appUpdates';

export default function UpdateBanner() {
  const available = useSyncExternalStore(subscribeToUpdates, isUpdateAvailable, () => false);
  const [expanded, setExpanded] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!available) return null;

  const update = async () => {
    setBusy(true);
    setError('');
    try { await applyUpdate(); }
    catch (err) {
      console.error('Could not apply app update:', err);
      setError('Could not apply the update. Please try again.');
      setBusy(false);
    }
  };

  return (
    <aside className="update-banner" aria-label="App update available">
      {expanded ? <>
        <strong>A new version is ready</strong>
        <p>Save your work before updating. This may also reload other open TripSplit tabs.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row gap">
          <button type="button" className="btn primary" disabled={busy} onClick={update}>{busy ? 'Updating…' : 'Update & reload'}</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => setExpanded(false)}>Later</button>
        </div>
      </> : <button type="button" className="btn ghost" onClick={() => setExpanded(true)}>Update available</button>}
    </aside>
  );
}
