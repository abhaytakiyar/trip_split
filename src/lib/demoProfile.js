export const DEMO_UID = 'demo-user';

export function initialDemoProfile(state, user) {
  if (state.demoProfile) return state.demoProfile;
  const members = Object.values(state.trips)
    .filter((trip) => !trip.deleted && trip.memberUids?.includes(user.uid))
    .flatMap((trip) => trip.members.filter((member) => member.uid === user.uid));
  const member = members.find((entry) => entry.name === user.displayName) || members[0];
  return { name: user.displayName || member?.name || 'Demo user', upi: member?.upi || '', photo: member?.photo || user.photoURL || null };
}

export function updateDemoProfile(state, uid, profile) {
  if (uid !== DEMO_UID) throw new Error('Only the demo user can edit this profile');
  if (!profile || typeof profile.name !== 'string' || typeof profile.upi !== 'string') throw new Error('Invalid profile details');
  const name = profile.name.trim();
  const upi = profile.upi.trim();
  if (!name || name.length > 40) throw new Error('Enter a name of up to 40 characters');
  if (upi && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upi)) throw new Error('UPI ID looks invalid');
  if (profile.photo !== null && typeof profile.photo !== 'string') throw new Error('Invalid profile photo');
  const demoProfile = { name, upi, photo: profile.photo };
  const trips = Object.fromEntries(Object.entries(state.trips).map(([id, trip]) => [
    id,
    trip.deleted || !trip.memberUids?.includes(uid) ? trip : {
      ...trip,
      members: trip.members.map((member) => member.uid === uid ? {
        ...member,
        name: demoProfile.name,
        upi: demoProfile.upi,
        photo: member.profileImageOverride || demoProfile.photo
      } : member)
    }
  ]));
  return {
    ...state,
    demoProfile,
    trips
  };
}
