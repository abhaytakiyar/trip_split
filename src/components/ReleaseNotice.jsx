import { useEffect, useState } from 'react';
import { RELEASE_NOTES, SEEN_RELEASE_KEY, unseenReleases, unseenReleasesForUser } from '../lib/releaseNotes';
import { ReleaseHistory, Sheet, useToast } from './ui';
import FeedbackForm from './FeedbackForm';

function readNotice(uid) {
  try {
    return { releases: unseenReleasesForUser(localStorage, uid, __APP_VERSION__), storageError: false };
  } catch (error) {
    console.error('Could not read the seen release on this device:', error);
    return { releases: unseenReleases(RELEASE_NOTES, __APP_VERSION__, null), storageError: true };
  }
}

export default function ReleaseNotice({ uid }) {
  const key = `${SEEN_RELEASE_KEY}:${uid}`;
  const [notice, setNotice] = useState(() => readNotice(uid));
  const toast = useToast();

  useEffect(() => {
    const changed = (event) => {
      if (event.key === key || event.key === SEEN_RELEASE_KEY) setNotice(readNotice(uid));
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [key, uid]);

  const close = () => {
    try {
      localStorage.setItem(key, __APP_VERSION__);
    } catch (error) {
      console.error('Could not remember the seen release on this device:', error);
      toast('Could not remember this update on your device. It may appear again.', 'err');
    }
    setNotice({ releases: [], storageError: false });
  };

  return (
    <Sheet open={notice.releases.length > 0} onClose={close} title="What's new" autoFocusClose>
      <div className="stack release-notes">
        <p className="muted small">New features and fixes in the version on this device.</p>
        {notice.storageError && <p className="error">This device could not read its update history. The notice may appear again.</p>}
        <ReleaseHistory releases={notice.releases} />
        <FeedbackForm />
        <button type="button" className="btn primary block" onClick={close}>Got it</button>
      </div>
    </Sheet>
  );
}
