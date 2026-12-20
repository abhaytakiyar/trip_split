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
