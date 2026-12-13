export function normalizeProfile(profile) {
  if (!profile || typeof profile.name !== 'string' || typeof profile.upi !== 'string') throw new Error('Invalid profile details');
  const name = profile.name.trim();
  const upi = profile.upi.trim();
  if (!name || name.length > 40) throw new Error('Enter a name of up to 40 characters');
  if (upi && (upi.length > 100 || !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upi))) throw new Error('UPI ID looks invalid');
  if (profile.photo !== null && (typeof profile.photo !== 'string' || profile.photo.length > 100000
    || !/^(data:image\/jpeg;base64,|https:\/\/)/.test(profile.photo))) throw new Error('Invalid profile photo');
  return { name, upi, photo: profile.photo };
}
