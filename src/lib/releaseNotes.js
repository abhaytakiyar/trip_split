// Add new releases at the beginning, keeping earlier releases unchanged.
export const RELEASE_NOTES = [
  {
    version: '1.6.0',
    changes: [
      'Explore your trips on a private map with search, filters, trip previews and map styles.',
      'Owners and admins can add a place and tag to trips they manage.',
      'Withdraw pending payment requests and see clearer settlement guidance.',
      'Improved mobile layouts, keyboard accessibility and trip actions.',
      'Updated Firestore rules must be deployed to save trip locations.'
    ]
  },
  {
    version: '1.5.0',
    changes: [
      'Trip end dates can now be left open and automatically follow the latest expense date.',
      'Personal and statement-imported expenses are included in Group spend and Insights.',
      'Unsynced expenses remain under their expense date and show a Pending sync label.',
      'Six-character invite codes and QR/private links now both allow direct joining.',
      'Fixed the Trip timeline crash and refreshed the trip-card overlay clipping.',
      'Settlements now correctly update expense-specific and overall balances after confirmation.'
    ]
  },
  {
    version: '1.4.0',
    changes: [
      'Split expense entry into Details and Payer & Split steps with a clearer equal-split summary.',
      'Grouped notifications into action-required, balance and recent-activity sections.',
      'Added Mark all read and compact grouped notification cards.',
      'Added crew search for larger trips and clearer Reassign, Remove and Manage actions.',
      'Expanded the UI catalogue with Splitwise and expense Payer & Split screen captures.'
    ]
  },
  {
    version: '1.3.0',
    changes: [
      'Splitwise imports now match screenshot transactions to export rows and skip unmatched transactions clearly.',
      'OCR title misreads can use a unique date, payer and amount fallback for manual review.',
      'Improved the Splitwise review screen with compact member controls and clearer duplicate and amount checks.',
      'Added a custom date and time picker with cleaner mobile dialogs.',
      'Added Android haptic feedback for long press, selections and successful actions.'
    ]
  },
  {
    version: '1.2.0',
    changes: [
      'See pending requests, payments, expense sync issues, flagged expenses and unsettled balances on the dashboard.',
      'View recent trip activity in the in-app notification bell. Older activity may be missing; this is not a trusted audit log or push notification service.',
      'Enjoy refreshed trip cards, cover photo previews, trip layouts and typography.',
      'Active members can edit expenses; deletion remains limited to the creator, owner or an admin.',
      'Confirm before signing out, with a reminder when expense changes need syncing or review.'
    ]
  },
  {
    version: '1.1.0',
    changes: [
      'Added owner, admin, and member controls. Access protection is not yet production-ready.',
      'Improved the crew screen and added trip settings, including owner-only trip deletion.',
      'Moved action confirmations into the app.',
      'Added a Feature Test Trip in local demo mode.',
      'Added support for importing SMS messages without dates by entering the transaction date.',
      'Added a release history accessible from the version button.',
      'Added recipient-confirmed payment requests and Firebase profile editing.',
      'Share suggestions and feedback from the release notes.',
      'Choose when to reload after an app update, then see what changed.'
    ]
  },
  {
    version: '1.0.0',
    changes: [
      'Split trip expenses equally, by exact amount, or by shares.',
      'Import bank statements and dated SMS messages.',
      'Review balances, spending insights, and export expenses to CSV.',
      'Invite friends to trips with a code or link.',
      'Browse and filter expenses in the trip timeline.'
    ]
  }
];

// Reset the notice history once for the consolidated v1.0 release.
export const SEEN_RELEASE_KEY = 'tripsplit-seen-release-consolidated';

function compareVersions(first, second) {
  const parse = (value) => /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(value || '');
  const a = parse(first);
  const b = parse(second);
  if (!a || !b) return null;
  for (let i = 1; i <= 3; i++) {
    const difference = Number(a[i]) - Number(b[i]);
    if (difference) return Math.sign(difference);
  }
  if (!a[4] || !b[4]) return a[4] === b[4] ? 0 : a[4] ? -1 : 1;
  const left = a[4].split('.');
  const right = b[4].split('.');
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (left[i] === undefined || right[i] === undefined) return left[i] === undefined ? -1 : 1;
    if (left[i] === right[i]) continue;
    const aNumber = /^\d+$/.test(left[i]);
    const bNumber = /^\d+$/.test(right[i]);
    if (aNumber && bNumber) return Math.sign(Number(left[i]) - Number(right[i]));
    if (aNumber !== bNumber) return aNumber ? -1 : 1;
    return left[i] < right[i] ? -1 : 1;
  }
  return 0;
}

export function unseenReleases(releases, currentVersion, seenVersion) {
  const current = releases.findIndex((release) => release.version === currentVersion);
  if (current < 0) return [];
  const seen = releases.findIndex((release) => release.version === seenVersion);
  if (seen >= 0 && seen <= current) return [];
  const comparison = compareVersions(seenVersion, currentVersion);
  if (seen < 0 && comparison !== null && comparison >= 0) return [];
  return seen < 0 ? [releases[current]] : releases.slice(current, seen);
}

export function unseenReleasesForUser(storage, uid, currentVersion) {
  const seen = storage.getItem(`${SEEN_RELEASE_KEY}:${uid}`) ?? storage.getItem(SEEN_RELEASE_KEY);
  return unseenReleases(RELEASE_NOTES, currentVersion, seen);
}
