export function applyJoinRequestMember(members, uid, request, guestId) {
  const updated = [...members];
  let index = updated.findIndex((member) => member.uid === uid);
  let added = false;

  if (index < 0 && guestId) {
    index = updated.findIndex((member) => member.id === guestId && !member.uid);
    if (index < 0) throw new Error('That guest was already claimed.');
    updated[index] = {
      ...updated[index],
      uid,
      photo: updated[index].photo || request.photo || null
    };
  } else if (index < 0) {
    index = updated.length;
    updated.push({
      id: uid,
      name: request.name,
      uid,
      photo: request.photo || null,
      upi: ''
    });
    added = true;
  }

  return { members: updated, index, added };
}
