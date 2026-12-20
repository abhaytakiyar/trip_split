export async function shareTripInvite(trip) {
  const link = `${location.origin}/join/${trip.joinCode}`;
  const text = `Join "${trip.name}" on TripSplit ✈️\nCode: ${trip.shortCode || trip.joinCode}\n${link}`;
  if (navigator.share) {
    await navigator.share({ title: trip.name, text, url: link });
    return 'shared';
  }
  if (!navigator.clipboard?.writeText) throw new Error('Sharing is unavailable on this device');
  await navigator.clipboard.writeText(text);
  return 'copied';
}

export function inviteCodeFromQrPayload(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  const match = url.pathname.match(/^\/join\/([^/]+)\/?$/);
  if (!match) return null;
  const code = match[1].toUpperCase();
  return /^[A-F0-9]{32}$/.test(code) || /^[A-Z0-9]{6}$/.test(code) ? code : null;
}

export function cameraQrErrorMessage(error) {
  const name = error?.name || '';
  const message = error?.message || '';
  if (name === 'NotAllowedError' || /permission|denied|blocked/i.test(message)) {
    return 'Camera permission was denied or blocked. Allow camera access for this site in browser settings, then retry.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera was found on this device. Enter the invite code manually.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'The camera is busy or unavailable. Close other apps using it, then retry.';
  }
  if (name === 'SecurityError' || /secure context|https/i.test(message)) {
    return 'Camera access is blocked by browser security settings. Open TripSplit at a secure address, or enter the invite code manually.';
  }
  return message || 'Could not start the camera.';
}
