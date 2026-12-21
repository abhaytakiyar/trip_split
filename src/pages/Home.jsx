import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Plus, Ticket, Calendar, MoreHorizontal, Share2, Pencil, Trash2, Bell, Users, Check, Camera, Map, Search, Info } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { createTrip, deleteTrip, ensureInvite, updateTrip, watchMyTrips, watchExpenses, watchPayments, watchTripActivity } from '../lib/db';
import { tripBg, prettyDate, daysBetween, todayISO, haptic, money, TRIP_CARD_HEIGHT } from '../lib/format';
import { canManageTrip, canEditTrip, tripIsReadOnly, tripRole } from '../lib/permissions';
import { balanceNoticeKey, loadViewedBalances, saveViewedBalance, tripAttention } from '../lib/tripAttention';
import { ACTIVITY_LABELS, loadActivityReadStatus, saveActivityReadStatus, unreadActivity } from '../lib/tripActivity';
import { cameraQrErrorMessage, inviteCodeFromQrPayload, shareTripInvite } from '../lib/shareTrip';
import { ActionConfirmation, Sheet, Empty, useToast, Avatar, ThemeToggle, VersionTag, ReleaseNotesSheet, APP_VERSION, AppFooter } from '../components/ui';
import { useExpenseDrafts } from '../components/ExpenseSync';
import { effectiveEndDate } from '../lib/tripDates';

const TripForm = lazy(() => import('../components/TripForm'));
const ProfileSheet = lazy(() => import('../components/ProfileSheet'));

function DialogFallback() {
  return <div className="sheet-loading" role="status" aria-label="Loading">Loading…</div>;
}

function tripStatus(t) {
  const today = todayISO();
  const endDate = effectiveEndDate(t);
  if (today < t.startDate) {
    const d = daysBetween(today, t.startDate);
    return { label: d === 1 ? 'Tomorrow!' : `In ${d} days`, cls: 'soon' };
  }
  if (today > endDate) return { label: 'Completed', cls: 'done' };
  return { label: `Day ${daysBetween(t.startDate, today) + 1} · Live`, cls: 'live' };
}

function loadSeen(uid) {
  try {
    return { ids: loadActivityReadStatus(localStorage, uid), error: '' };
  } catch (error) {
    return { ids: [], error: `Could not load read status: ${error.message}` };
  }
}

function loadSeenBalances(uid) {
  try {
    return { trips: loadViewedBalances(localStorage, uid), error: '' };
  } catch (error) {
    return { trips: {}, error: `Could not load balance read status: ${error.message}` };
  }
}

function activityTime(item) {
  const ms = item.createdAt?.toMillis?.() ?? item.createdAt;
  return typeof ms === 'number' && Number.isFinite(ms) ? ms : 0;
}

function TripCard({ trip, index, onActions, onSummary, viewedBalances, hidden }) {
  const { user, demo } = useAuth();
  const drafts = useExpenseDrafts();
  const cardRef = useRef(null);
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined');
  const [expenses, setExpenses] = useState({ items: null, error: '' });
  const [payments, setPayments] = useState({ items: null, error: '' });
  const [activity, setActivity] = useState({ items: null, error: '' });
  const timer = useRef(null);
  const press = useRef(null);
  const suppressClick = useRef(false);
  const actionButton = useRef(null);
  const status = tripStatus(trip);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined; }
    const element = cardRef.current;
    if (!element) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '200px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    setExpenses({ items: null, error: '' });
    setPayments({ items: null, error: '' });
    const stopExpenses = watchExpenses(trip.id,
      (items) => setExpenses({ items, error: '' }),
      (error) => setExpenses({ items: null, error: error.message || String(error) }));
    const stopPayments = watchPayments(trip.id,
      (items) => setPayments({ items, error: '' }),
      (error) => setPayments({ items: null, error: error.message || String(error) }));
    const stopActivity = watchTripActivity(trip.id,
      (items) => setActivity({ items, error: '' }),
      (error) => setActivity({ items: null, error: error.message || String(error) }));
    return () => { stopExpenses(); stopPayments(); stopActivity(); };
  }, [trip.id, visible]);
  const attention = tripAttention({
    trip, uid: user.uid, expenses: expenses.items, payments: payments.items,
    requests: null, drafts
  });
  const balanceKey = balanceNoticeKey(trip.currency, attention.net);
  const badges = [
    attention.payments > 0 && `${attention.payments} ${attention.payments === 1 ? 'payment' : 'payments'} to confirm`,
    attention.sync > 0 && `${attention.sync} ${attention.sync === 1 ? 'change' : 'changes'} to sync`,
    attention.syncReview > 0 && `${attention.syncReview} sync ${attention.syncReview === 1 ? 'issue' : 'issues'}`,
    attention.flagged > 0 && `${attention.flagged} flagged`
  ].filter(Boolean).map((label) => ({ label }));
  if (attention.net !== null && (!balanceKey || viewedBalances[trip.id] !== balanceKey)) {
    badges.push({
      label: `${attention.net < 0 ? 'You owe' : 'You get back'} ${money(Math.abs(attention.net), trip.currency)}`,
      balanceKey
    });
  }
  const errors = [
    expenses.error && { label: 'Expenses unavailable', detail: expenses.error },
    payments.error && { label: 'Payments unavailable', detail: payments.error },
    activity.error && { label: 'Activity unavailable', detail: activity.error }
  ].filter(Boolean);
  const loading = (!expenses.items && !expenses.error) || (!payments.items && !payments.error)
    || (!activity.items && !activity.error);

  useEffect(() => {
    onSummary(trip.id, { badges, errors, loading, activity: activity.items || [], activityReady: !!activity.items && !activity.error });
  }, [trip, expenses, payments, activity, drafts, onSummary, viewedBalances]);

  const cancelPress = () => {
    clearTimeout(timer.current);
    timer.current = null;
    press.current = null;
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const startPress = (event) => {
    if (event.button !== 0 || event.isPrimary === false) return;
    cancelPress();
    suppressClick.current = false;
    press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, type: event.pointerType };
    event.currentTarget.setPointerCapture(event.pointerId);
    timer.current = setTimeout(() => {
      if (!press.current) return;
      suppressClick.current = true;
      haptic([12, 35, 12]);
      onActions(trip.id, actionButton.current, press.current.type === 'touch');
    }, 600);
  };
  const movePress = (event) => {
    if (press.current?.id === event.pointerId &&
      Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 10) {
      suppressClick.current = true;
      cancelPress();
    }
  };
  const endPress = (event) => {
    if (press.current?.id === event.pointerId) cancelPress();
  };
  const avatars = <div className="avatar-stack" role="group" aria-label={`${trip.members.length} trip ${trip.members.length === 1 ? 'member' : 'members'}`}>
    {trip.members.slice(0, 5).map((m) => <Avatar key={m.id} member={m} size={28} />)}
    {trip.members.length > 5 && <span className="avatar more">+{trip.members.length - 5}</span>}
  </div>;
  const indicator = (badges.length > 0 || errors.length > 0 || loading) && <div className="trip-attention">
    <span>{errors.length ? 'Updates unavailable' : loading ? 'Checking updates…' : `${badges.length} ${badges.length === 1 ? 'area' : 'areas'} to review`}</span>
  </div>;

  return (
    <div ref={cardRef} hidden={hidden} className={`trip-card ${trip.cover ? 'has-cover' : ''}`} style={{ height: TRIP_CARD_HEIGHT, background: tripBg(trip, { lightCoverOverlay: true }), backgroundClip: 'padding-box', animationDelay: `${index * 60}ms` }}>
      <Link to={`/trip/${trip.id}`} className="trip-card-link"
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={startPress} onPointerMove={movePress} onPointerUp={endPress} onPointerCancel={endPress}
        onClick={(event) => {
          if (suppressClick.current && event.detail !== 0) {
            event.preventDefault();
            suppressClick.current = false;
          }
        }}>
        <div className="trip-card-top">
          <span className="trip-emoji">{trip.emoji}</span>
          <span className={`status ${status.cls}`}>{status.cls === 'done' && <Check size={14} aria-hidden="true" />}{status.label}</span>
        </div>
        <div className="trip-card-summary">
          <h3>{trip.name}</h3>
          <div className="trip-meta">
            <span><Calendar size={14} /> {prettyDate(trip.startDate)} – {prettyDate(effectiveEndDate(trip))}</span>
            <span><Users size={14} /> {trip.members.length} {trip.members.length === 1 ? 'member' : 'members'}</span>
          </div>
        </div>
        <div className="trip-card-footer">
          {indicator}
          {avatars}
        </div>
      </Link>
      <button ref={actionButton} type="button" className="icon-btn light trip-card-actions"
        aria-label={`Actions for ${trip.name}`} aria-haspopup="dialog" onClick={() => onActions(trip.id, actionButton.current)}>
        <MoreHorizontal size={20} />
      </button>
    </div>
  );
}

export default function Home() {
  const { user, logout, demo } = useAuth();
  const drafts = useExpenseDrafts();
  const nav = useNavigate();
  const toast = useToast();
  const [trips, setTrips] = useState(null);
  const [tripSearch, setTripSearch] = useState('');
  const [sheet, setSheet] = useState(null);
  const [code, setCode] = useState('');
  const [qrScanning, setQrScanning] = useState(false);
  const [qrError, setQrError] = useState('');
  const scannerRef = useRef(null);
  const scannerHandledRef = useRef(false);
  const [selectedTripId, setSelectedTripId] = useState(null);
  const [busyAction, setBusyAction] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const [summaries, setSummaries] = useState({});
  const [readStatus, setReadStatus] = useState(() => loadSeen(user.uid));
  const { ids: seen, error: seenError } = readStatus;
  const [balanceReadStatus, setBalanceReadStatus] = useState(() => loadSeenBalances(user.uid));
  const { trips: viewedBalances, error: balanceReadError } = balanceReadStatus;
  const actionTrigger = useRef(null);
  const profileTrigger = useRef(null);
  const bellTrigger = useRef(null);
  const moreTrigger = useRef(null);
  const signOutTrigger = useRef(null);
  const headerRef = useRef(null);
  const nameRef = useRef(null);
  const controlsRef = useRef(null);
  const controlWidths = useRef([]);
  const [compactHeader, setCompactHeader] = useState(false);
  const openingTouch = useRef(false);
  const restartQrScanner = () => {
    setQrError('');
    setQrScanning(false);
    window.setTimeout(() => setQrScanning(true), 0);
  };

  const onSummary = useCallback((id, summary) => setSummaries((current) => ({ ...current, [id]: summary })), []);
  useEffect(() => {
    if (!qrScanning) return undefined;
    let active = true;
    scannerHandledRef.current = false;
    let scanner;
    const start = async () => {
      try {
        if (!window.isSecureContext) {
          throw new Error('Camera scanning is unavailable at this address. Open TripSplit at a secure address, or enter the invite code manually.');
        }
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera scanning is not available in this browser. Enter the invite code manually or open TripSplit in a supported browser.');
        }
        const permissionStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
        permissionStream.getTracks().forEach((track) => track.stop());
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!active) return;
        scanner = new Html5Qrcode('join-qr-reader');
        scannerRef.current = scanner;
        let cameraConfig = { facingMode: { ideal: 'environment' } };
        try {
          const cameras = await Html5Qrcode.getCameras();
          if (cameras.length) cameraConfig = { deviceId: { exact: cameras[cameras.length - 1].id } };
        } catch {
          cameraConfig = { facingMode: { ideal: 'environment' } };
        }
        await scanner.start(
          cameraConfig,
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (payload) => {
            if (scannerHandledRef.current) return;
            const inviteCode = inviteCodeFromQrPayload(payload);
            if (!inviteCode) {
              setQrError('That QR code is not a valid TripSplit invitation.');
              return;
            }
            scannerHandledRef.current = true;
            setQrScanning(false);
            setSheet(null);
            nav(`/join/${inviteCode}`);
          }
        );
        if (!active && scanner.isScanning) {
          await scanner.stop();
          scanner.clear();
        }
      } catch (error) {
        if (active) {
          setQrError(cameraQrErrorMessage(error));
          setQrScanning(false);
        }
      }
    };
    start();
    return () => {
      active = false;
      scannerHandledRef.current = false;
      if (scannerRef.current === scanner) scannerRef.current = null;
      if (scanner) {
        const stop = scanner.isScanning ? scanner.stop() : Promise.resolve();
        stop.then(() => scanner.clear()).catch((error) => {
          console.error('Could not stop the invite QR scanner:', error);
        });
      }
    };
  }, [qrScanning, nav]);
  useEffect(() => watchMyTrips(user.uid, setTrips), [user.uid]);
  useEffect(() => {
    if (sheet !== 'tripActions') return;
    const newPress = () => { openingTouch.current = false; };
    document.addEventListener('pointerdown', newPress, true);
    return () => document.removeEventListener('pointerdown', newPress, true);
  }, [sheet]);
  const selectedTrip = trips?.find((t) => t.id === selectedTripId);
  const role = tripIsReadOnly(selectedTrip) ? null : tripRole(selectedTrip, user.uid);
  const canManage = canManageTrip(role);
  const canEdit = canEditTrip(user, selectedTrip);
  const openActions = (id, trigger, fromTouch = false) => {
    actionTrigger.current = trigger;
    openingTouch.current = fromTouch;
    setSelectedTripId(id);
    setSheet('tripActions');
  };
  const closeActions = (event) => {
    // The opening touch can synthesize a click on the newly displayed backdrop.
    if (openingTouch.current && event?.currentTarget?.classList.contains('sheet-backdrop')) {
      openingTouch.current = false;
      return;
    }
    if (busyAction) return;
    openingTouch.current = false;
    setSheet(null);
    setSelectedTripId(null);
    actionTrigger.current?.focus();
  };
  const share = async () => {
    if (busyAction) return;
    if (!selectedTrip?.memberUids?.includes(user.uid)) return toast('Your trip access has changed', 'err');
    setBusyAction(true);
    try {
      const result = await shareTripInvite(await ensureInvite(selectedTrip));
      if (result === 'copied') toast('Invite copied 📋');
      setSheet(null);
      setSelectedTripId(null);
      actionTrigger.current?.focus();
    } catch (err) {
      if (err.name !== 'AbortError') toast(err.message, 'err');
    } finally { setBusyAction(false); }
  };
  const removeTrip = async () => {
    if (busyAction) return;
    if (role !== 'owner') {
      setSheet(null);
      return toast('Your trip permissions have changed', 'err');
    }
    setBusyAction(true);
    try {
      await deleteTrip(selectedTrip.id);
      setSheet(null);
      setSelectedTripId(null);
      toast('Trip deleted');
    } catch (err) {
      toast(err.message, 'err');
    } finally { setBusyAction(false); }
  };
  const closeSignOut = () => {
    if (signingOut) return;
    setSheet(null);
    setSignOutError('');
    signOutTrigger.current?.focus();
  };
  const confirmSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');
    try { await logout(); }
    catch (error) { setSignOutError(error.message || 'Could not sign out. Please try again.'); }
    finally { setSigningOut(false); }
  };

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const name = user.displayName?.trim() || user.email?.split('@')[0] || 'Traveller';
  const firstName = name.split(/\s+/, 1)[0];
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return undefined;
    const measure = () => {
      const controls = [...controlsRef.current.children].filter((control) => !control.classList.contains('header-more'));
      controls.forEach((control, index) => {
        const width = control.getBoundingClientRect().width;
        if (width) controlWidths.current[index] = width;
      });
      const controlsWidth = controlWidths.current.reduce((sum, width) => sum + width, 0) + 4 * (controls.length - 1);
      const range = document.createRange();
      range.selectNodeContents(nameRef.current);
      // Hide secondary controls only when the full toolbar cannot sit beside the first name.
      setCompactHeader(range.getBoundingClientRect().width + 6 + controlsWidth > header.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [firstName]);
  const activeTrips = trips || [];
  const tripQuery = tripSearch.trim().toLowerCase();
  const matchingTripIds = tripQuery
    ? new Set(activeTrips.filter((trip) => trip.name.toLowerCase().includes(tripQuery)).map((trip) => trip.id))
    : null;
  const activities = activeTrips.flatMap((trip) => (summaries[trip.id]?.activity || []).map((item) => ({ ...item, trip })))
    .sort((a, b) => activityTime(b) - activityTime(a));
  const unread = unreadActivity(activities, seen);
  const pendingCount = activeTrips.reduce((sum, trip) => sum + (summaries[trip.id]?.badges.length || 0), 0);
  const markRead = (items) => {
    try {
      setReadStatus({ ids: saveActivityReadStatus(localStorage, user.uid, seen, items), error: '' });
      return true;
    } catch (error) {
      setReadStatus((current) => ({ ...current, error: `Could not save read status: ${error.message}` }));
      return false;
    }
  };
  const markBalanceRead = (tripId, key) => {
    try {
      setBalanceReadStatus({ trips: saveViewedBalance(localStorage, user.uid, viewedBalances, tripId, key), error: '' });
      return true;
    } catch (error) {
      setBalanceReadStatus((current) => ({ ...current, error: `Could not save balance read status: ${error.message}` }));
      return false;
    }
  };
  const actionBadges = activeTrips.flatMap((trip) => (summaries[trip.id]?.badges || [])
    .filter((badge) => !badge.balanceKey)
    .map((badge) => ({ trip, badge })));
  const balanceBadges = activeTrips.flatMap((trip) => (summaries[trip.id]?.badges || [])
    .filter((badge) => badge.balanceKey)
    .map((badge) => ({ trip, badge })));
  const markAllNotifications = () => {
    markRead(unread);
    activeTrips.forEach((trip) => {
      const badge = balanceBadges.find((item) => item.trip.id === trip.id)?.badge;
      if (badge?.balanceKey) markBalanceRead(trip.id, badge.balanceKey);
    });
    haptic(10);
  };

  return (
    <div className="page home">
      <header ref={headerRef} className={`home-header${compactHeader ? ' compact' : ''}`}>
        <div className="home-header-greeting">
          <p className="muted small">{greet},</p>
          <h1 ref={nameRef} className="hello">
            {firstName}{' '}<span className="hello-wave" aria-hidden="true">👋</span>
          </h1>
        </div>
        <div ref={controlsRef} className="home-header-controls">
          <VersionTag />
          <ThemeToggle />
          <button ref={bellTrigger} className="icon-btn notification-bell" type="button" aria-label={`Notifications, ${pendingCount} pending categories, ${unread.length} unread activity`} aria-haspopup="dialog" onClick={() => setSheet('notifications')}>
            <Bell size={20} />{(pendingCount > 0 || unread.length > 0) && <span className="notification-dot" />}
          </button>
          <button ref={moreTrigger} type="button" className="icon-btn notification-bell header-more" aria-label={`More options${pendingCount > 0 || unread.length > 0 ? ', notifications need attention' : ''}`} aria-haspopup="dialog" aria-expanded={sheet === 'more'} onClick={() => setSheet('more')}>
            <MoreHorizontal size={20} />{(pendingCount > 0 || unread.length > 0) && <span className="notification-dot" />}
          </button>
          <button ref={signOutTrigger} type="button" className="icon-btn" onClick={() => setSheet('signOut')} aria-label="Sign out" aria-haspopup="dialog" aria-expanded={sheet === 'signOut'}><LogOut size={20} /></button>
        </div>
        <button ref={profileTrigger} type="button" className="link small profile-link" onClick={() => setSheet('profile')}>
          <Avatar member={{ id: user.uid, name, photo: user.photoURL }} size={28} />
          <span>View profile</span>
        </button>
      </header>

      <div className="quick-row">
        <button className="quick" onClick={() => { haptic(); setSheet('new'); }}>
          <span className="quick-icon"><Plus size={26} /></span>
          <span className="quick-copy"><strong>New trip</strong><small>Plan a new adventure</small></span>
        </button>
        <button className="quick alt" onClick={() => { haptic(); setSheet('join'); }}>
          <span className="quick-icon"><Ticket size={26} /></span>
          <span className="quick-copy"><strong>Join trip</strong><small>Be a part of group</small></span>
        </button>
      </div>

      <Link className="btn ghost block explore-entry" to="/explore"><Map size={17} /> Explore map</Link>
      <div className="section-heading">
        <h2 className="section-title">Your trips</h2>
        <span role="status">{matchingTripIds ? `${matchingTripIds.size} of ${activeTrips.length} trips` : `${activeTrips.length} ${activeTrips.length === 1 ? 'trip' : 'trips'}`}</span>
      </div>
      {activeTrips.length > 0 && (
        <div className="input-icon trip-search">
          <Search size={17} aria-hidden="true" />
          <input className="input" type="search" aria-label="Search trips by name" placeholder="Search trips"
            value={tripSearch} onChange={(event) => setTripSearch(event.target.value)} />
        </div>
      )}
      {trips === null && <div className="skeleton-list" role="status" aria-label="Loading trips"><div /><div /></div>}
      {trips?.length === 0 && (
        <Empty emoji="🧳" title="No trips yet" text="Create a trip and invite your crew, or join one with a code."
          action={<button className="btn primary" onClick={() => setSheet('new')}><Plus size={18} /> Start a trip</button>} />
      )}
      {activeTrips.length > 0 && matchingTripIds?.size === 0 && (
        <Empty emoji="🔍" title="No matching trips" text="Try a different trip name or clear your search." />
      )}
      <div className="trip-list">
        {activeTrips.map((trip, i) => <TripCard key={trip.id} trip={trip} index={i} onActions={openActions} onSummary={onSummary} viewedBalances={viewedBalances} hidden={matchingTripIds !== null && !matchingTripIds.has(trip.id)} />)}
      </div>

      <AppFooter />

      <Suspense fallback={<DialogFallback />}>
        <ProfileSheet open={sheet === 'profile'} onClose={() => { setSheet(null); profileTrigger.current?.focus(); }} />
      </Suspense>

      <Sheet open={sheet === 'signOut'} onClose={closeSignOut} title="Sign out" closeDisabled={signingOut}>
        {signOutError && <p className="error" role="alert">{signOutError}</p>}
        <ActionConfirmation message="Are you sure you want to sign out?"
          detail={drafts.length ? 'Some expense changes still need to sync or be reviewed. They stay on this device; sign in with the same account to continue.' : undefined}
          confirmLabel="Sign out" busy={signingOut} onConfirm={confirmSignOut} onCancel={closeSignOut} destructive={false} />
      </Sheet>

      <Sheet open={sheet === 'more'} onClose={() => { setSheet(null); moreTrigger.current?.focus(); }} title="More" autoFocusClose>
        <div className="stack">
          <button type="button" className="btn ghost block header-menu-item" onClick={() => setSheet('notifications')}>
            <Bell size={18} /> Notifications{(pendingCount > 0 || unread.length > 0) && <><span className="visually-hidden">, needs attention</span><span className="header-more-dot" aria-hidden="true" /></>}
          </button>
          <button type="button" className="btn ghost block header-menu-item" onClick={() => setSheet('releaseNotes')}>
            <Info size={18} /> Release notes ({APP_VERSION})
          </button>
        </div>
      </Sheet>
      <ReleaseNotesSheet open={sheet === 'releaseNotes'} onClose={() => { setSheet(null); moreTrigger.current?.focus(); }} />

      <Sheet open={sheet === 'notifications'} onClose={() => { setSheet(null); (compactHeader ? moreTrigger : bellTrigger).current?.focus(); }} title="Notifications" tall autoFocusClose>
        <div className="notifications">
          <div className="notification-heading">
            <h4>Action required</h4>
            {(unread.length > 0 || balanceBadges.length > 0) && (
              <button className="link small" onClick={markAllNotifications}>Mark all read</button>
            )}
          </div>
          {balanceReadError && <p className="notification-error" role="alert">{balanceReadError}</p>}
          {trips === null && <p className="muted small">Loading trips…</p>}
          {trips !== null && activeTrips.every((trip) => summaries[trip.id] && !summaries[trip.id].badges.length && !summaries[trip.id].errors.length && !summaries[trip.id].loading) && <p className="muted small">Nothing to review right now.</p>}
          {actionBadges.map(({ trip, badge }) => (
            <Link className="notification-item" key={`${trip.id}:${badge.label}`} to={`/trip/${trip.id}`}>
              <strong>{badge.label}</strong><span>{trip.name}</span>
            </Link>
          ))}
          {trips !== null && balanceBadges.length > 0 && (
            <>
              <h4>Balance updates</h4>
              {balanceBadges.map(({ trip, badge }) => (
                <Link className="notification-item" key={`${trip.id}:${badge.label}`} to={`/trip/${trip.id}`}
                  onClick={(event) => { if (!markBalanceRead(trip.id, badge.balanceKey)) event.preventDefault(); }}>
                  <strong>{badge.label}</strong><span>{trip.name}</span>
                </Link>
              ))}
            </>
          )}
          {activeTrips.map((trip) => {
            const summary = summaries[trip.id];
            return <div key={trip.id}>
              {!summary && <p className="muted small">Checking {trip.name}…</p>}
              {summary?.loading && <p className="muted small">Checking {trip.name}…</p>}
              {summary?.errors.map((error) => <p className="notification-error" key={error.label}>{trip.name}: {error.label} — {error.detail}</p>)}
            </div>;
          })}
          <div className="notification-heading"><h4>Recent activity</h4>{unread.length > 0 && <button className="link small" onClick={() => markRead(unread)}>Mark all read</button>}</div>
          {seenError && <p className="notification-error">{seenError}</p>}
          {!unread.length && trips !== null && activeTrips.every((trip) => summaries[trip.id]?.activityReady) && <p className="muted small">No unread activity.</p>}
          {unread.map((item) => <Link className="notification-item" key={`${item.trip.id}:${item.id}`} to={`/trip/${item.trip.id}`}
            onClick={(event) => { if (!markRead([item])) event.preventDefault(); }}>
            <strong><span className="activity-unread" />{ACTIVITY_LABELS[item.type]}</strong>
            <span>{item.trip.name} · {item.trip.members.find((member) => member.uid === item.actorUid)?.name || 'Trip member'}{activityTime(item) ? ` · ${new Date(activityTime(item)).toLocaleString()}` : ''}</span>
          </Link>)}
        </div>
      </Sheet>

      <Sheet open={sheet === 'new'} onClose={() => setSheet(null)} title="New trip" tall>
        <Suspense fallback={<DialogFallback />}>
          <TripForm withFriends onSubmit={async (data, friends) => {
            const id = await createTrip(user, data, friends);
            toast('Trip created');
            nav(`/trip/${id}`);
          }} />
        </Suspense>
      </Sheet>

      <Sheet open={sheet === 'join'} onClose={() => { setQrScanning(false); setSheet(null); }} title="Join a trip 🎟️">
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (code.trim()) nav(`/join/${code.trim().toUpperCase()}`); }}>
          <p className="muted">{demo ? 'Enter a local demo invite code.' : 'Enter a valid six-character invite code or scan a QR invitation.'}</p>
          <input className="input code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} minLength={6} maxLength={6} required placeholder="Invite code" autoCapitalize="characters" />
          <button className="btn primary block">Find trip</button>
        </form>
        <button type="button" className="btn ghost block" disabled={qrScanning} onClick={() => { setQrError(''); setQrScanning(true); }}>
          <Camera size={18} /> {qrScanning ? 'Starting camera…' : 'Scan invitation QR'}
        </button>
        {qrScanning && <div id="join-qr-reader" className="join-qr-reader" aria-label="Camera QR scanner" />}
        {qrError && (
          <div className="stack">
            <p className="error" role="alert">{qrError}</p>
            <button type="button" className="btn ghost block" onClick={restartQrScanner}>Retry camera permission</button>
          </div>
        )}
      </Sheet>

      <Sheet open={sheet === 'tripActions' && Boolean(selectedTrip)} onClose={closeActions} title={selectedTrip?.name || 'Trip actions'} autoFocusClose>
        <div className="stack">
          {tripIsReadOnly(selectedTrip) ? <p className="muted">This trip is read-only until its participants are reviewed.</p>
            : <button type="button" className="btn ghost block" disabled={busyAction} onClick={share}><Share2 size={18} /> Share trip</button>}
          {canEdit && <button type="button" className="btn ghost block" disabled={busyAction} onClick={() => setSheet('editTrip')}><Pencil size={18} /> Edit trip</button>}
          {role === 'owner' && <button type="button" className="btn danger block" disabled={busyAction} onClick={() => setSheet('deleteTrip')}><Trash2 size={18} /> Delete trip</button>}
        </div>
      </Sheet>

      <Sheet open={sheet === 'editTrip' && Boolean(selectedTrip) && canEdit} onClose={closeActions} title="Edit trip ✏️">
        {selectedTrip && canEdit && <Suspense fallback={<DialogFallback />}><TripForm
          initial={{ name: selectedTrip.name, emoji: selectedTrip.emoji, theme: selectedTrip.theme || 0, cover: selectedTrip.cover || '', currency: selectedTrip.currency, startDate: selectedTrip.startDate, endDate: selectedTrip.endDateAuto ? '' : selectedTrip.endDate, endDateAuto: selectedTrip.endDateAuto, budget: selectedTrip.budget || '', ...(canManage ? Object.fromEntries(['lat', 'lng', 'placeName', 'tag', 'locations'].filter((key) => key in selectedTrip).map((key) => [key, selectedTrip[key]])) : {}) }}
          canEditLocation={canManage}
          submitLabel="Save changes" onSubmit={async (data) => {
            if (!canEditTrip(user, selectedTrip)) return toast('Your trip permissions have changed', 'err');
            setBusyAction(true);
            try {
              await updateTrip(selectedTrip.id, data);
              setSheet(null);
              setSelectedTripId(null);
              actionTrigger.current?.focus();
              toast('Trip updated ✅');
            } catch (err) { toast(err.message, 'err'); }
            finally { setBusyAction(false); }
          }} /></Suspense>}
      </Sheet>

      <Sheet open={sheet === 'deleteTrip' && Boolean(selectedTrip) && role === 'owner'} onClose={closeActions} title="Delete trip">
        {selectedTrip && role === 'owner' && <ActionConfirmation
          message={<>Delete <b>{selectedTrip.name}</b> for everyone?</>}
          detail="It will disappear from the app. Financial records will be retained, but you cannot restore it here."
          confirmLabel="Delete trip" busy={busyAction} onConfirm={removeTrip} onCancel={() => setSheet('tripActions')} />}
      </Sheet>
    </div>
  );
}
