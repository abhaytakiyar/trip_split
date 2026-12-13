import { useState } from 'react';
import { Camera, LockKeyhole } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { updateAccountProfile, updateDemoAccountProfile } from '../lib/db';
import { compressImage } from '../lib/image';
import { Avatar, Sheet, useToast } from './ui';

export default function ProfileSheet({ open, onClose }) {
  const { user, demo, demoProfile, accountProfile, profileError } = useAuth();
  const [editing, setEditing] = useState(false);
  const toast = useToast();
  const close = () => { setEditing(false); onClose(); };
  const profile = demo ? demoProfile : accountProfile === undefined ? null
    : accountProfile || { name: user.displayName || user.email?.split('@')[0] || 'Traveller', photo: user.photoURL || null, upi: '' };

  return (
    <Sheet open={open} onClose={close} title={editing ? 'Edit profile' : 'Your profile'} autoFocusClose>
      {open && (profileError ? <p className="error">Could not load your profile: {profileError}</p> : profile ? editing ? (
        <ProfileForm profile={profile} user={user} toast={toast} demo={demo} onSave={async (changes) => {
          if (demo) await updateDemoAccountProfile(user.uid, changes);
          else await updateAccountProfile(user.uid, changes);
          close();
          toast('Profile saved ✅');
        }} />
      ) : (
        <div className="stack">
          <div className="profile-summary">
            <Avatar member={{ id: user.uid, name: profile.name, photo: profile.photo }} size={72} />
            <strong>{profile.name}</strong>
            {demo && <small className="muted">Demo account · stored on this device</small>}
          </div>
          <EmailField email={user.email} />
          <label className="field"><span>UPI ID</span><input className="input" value={profile.upi || 'Not set'} readOnly /></label>
          <button type="button" className="btn primary block" onClick={() => setEditing(true)}>Edit profile</button>
        </div>
      ) : <p className="muted">Loading profile…</p>)}
    </Sheet>
  );
}

function EmailField({ email }) {
  return (
    <label className="field">
      <span>Email (cannot be changed)</span>
      <div className="input-icon">
        <LockKeyhole size={16} aria-hidden="true" />
        <input className="input profile-email" value={email || 'Not available'} readOnly />
      </div>
    </label>
  );
}

function ProfileForm({ profile: initial, user, onSave, toast, demo }) {
  const [profile, setProfile] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const pickPhoto = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setProcessingPhoto(true);
    try {
      const photo = await compressImage(file, { width: 160, height: 160, square: true, quality: 0.8 });
      setProfile((current) => ({ ...current, photo }));
    } catch (err) { toast(err.message, 'err'); }
    finally { setProcessingPhoto(false); }
  };
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try { await onSave(profile); }
    catch (err) { toast(err.message, 'err'); }
    finally { setBusy(false); }
  };
  return (
    <form className="stack" onSubmit={save}>
      <p className="muted small">{demo ? 'Saving replaces your name, photo and UPI ID in all active demo trips on this device.' : 'Saving updates your profile and your member details in active trips. Trip members can see these details.'}</p>
      <div className="avatar-edit">
        <Avatar member={{ id: user.uid, ...profile }} size={110} />
        <label className="avatar-cam" aria-label="Change photo">
          <Camera size={18} />
          <input type="file" accept="image/*" className="visually-hidden" disabled={busy || processingPhoto} onChange={pickPhoto} />
        </label>
      </div>
      {profile.photo && <button type="button" className="link small center-text" disabled={busy || processingPhoto} onClick={() => setProfile((current) => ({ ...current, photo: null }))}>Remove photo</button>}
      <label className="field"><span>Name</span><input className="input" value={profile.name} onChange={(e) => setProfile((current) => ({ ...current, name: e.target.value }))} maxLength={40} required autoFocus /></label>
      <EmailField email={user.email} />
      <label className="field"><span>UPI ID</span><input className="input" placeholder="name@okicici" value={profile.upi} maxLength={100} onChange={(e) => setProfile((current) => ({ ...current, upi: e.target.value }))} autoCapitalize="none" autoCorrect="off" /></label>
      <button className="btn primary block" disabled={busy || processingPhoto}>{processingPhoto ? 'Processing photo…' : busy ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
