import { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';

export default function FeedbackForm() {
  const { user, demo } = useAuth();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    const feedback = text.trim();
    if (!feedback) { setError('Please enter your feedback.'); return; }
    if (!navigator.onLine) { setError('Connect to the internet to send feedback.'); return; }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await addDoc(collection(db, 'feedback'), {
        uid: user.uid, message: feedback, version: __APP_VERSION__, createdAt: serverTimestamp()
      });
      setText('');
      setMessage('Thanks! Your feedback was sent.');
    } catch (err) {
      console.error('Could not submit feedback:', err);
      setError('Could not send feedback. Please try again.');
    } finally { setBusy(false); }
  };

  return (
    <section className="feedback-form">
      <h3>Share feedback</h3>
      <p className="muted small">Send suggestions or report a problem to the app team. Don’t include sensitive information.</p>
      {demo ? <p className="muted small">Feedback is unavailable in demo mode.</p> :
        <form className="stack" onSubmit={submit}>
          <textarea className="input" aria-label="Your feedback" placeholder="Tell us what you think…" rows={3}
            maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} disabled={busy} required />
          {error && <p className="error" role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
          <button className="btn ghost block" disabled={busy}>{busy ? 'Sending…' : 'Send feedback'}</button>
        </form>}
    </section>
  );
}
