# TripSplit schema and architecture

This describes the application and Firestore schema implemented in the repository at v1.2. It is not a live database inventory: legacy documents may have different or missing fields, and Firestore does not enforce a single schema for every field. The authoritative access and validation rules are in [firestore.rules](firestore.rules).

## Application architecture

```mermaid
flowchart LR
  UI["React PWA<br/>Pages and components"]
  Auth["Firebase Authentication"]
  DB["Database adapter<br/>src/lib/db.js"]
  Firestore["Cloud Firestore<br/>security rules"]
  Demo["Demo data<br/>browser localStorage"]
  Drafts["Expense drafts<br/>browser IndexedDB"]
  Cache["Firestore persistent<br/>browser cache"]
  Import["Statement and Splitwise<br/>parsing / OCR on device"]
  Host["Firebase Hosting<br/>static app and service worker"]

  Host --> UI
  UI --> Auth
  UI --> DB
  UI --> Import
  DB -->|Firebase configured| Firestore
  DB -->|No Firebase configuration| Demo
  DB --> Drafts
  Firestore <--> Cache
  Drafts -->|Sync when signed in and online| Firestore
```

- The Vite/React application is served by Firebase Hosting as an installable PWA. Authentication uses Firebase email/password or Google sign-in when configured.
- The database adapter selects the Firestore or local demo implementation. Demo accounts and data are local to the browser and do not provide cross-device collaboration.
- Firestore listeners supply trips, expenses, payments, activity and join requests. Balances and attention indicators are calculated in the client; they are not stored as authoritative balance documents.
- Expense drafts are separately stored in IndexedDB. Statement parsing and OCR run on the device; selected imported expenses, rather than the original files, are saved.
- OCR engines emit page number, text, confidence, image dimensions and line bounding boxes. Digital PDF pages use native text extraction; scanned pages use Tesseract by default and may invoke optional PaddleOCR/OpenCV preprocessing for uncertain or low-quality pages.

## Firestore layout

```text
users/{uid}
feedback/{feedbackId}
joinCodes/{privateCode}
joinSessions/{uid}
shortCodes/{shortCode}
trips/{tripId}
  expenses/{expenseId}
  payments/{paymentId}
  joinRequests/{uid}
  activity/{activityId}
```

Paths are collections and documents, not SQL foreign keys. A document ID is shown in braces and is not necessarily a field in the document. References are strings; application logic and rules maintain relationships.

### Relationship overview

```mermaid
flowchart TD
  U["Firebase Auth user<br/>uid"] --> P["users / uid<br/>private profile"]
  U -->|memberUids / ownerId / adminUids| T["trips / tripId"]
  T -->|embedded array| M["members<br/>participant id and optional uid"]
  T --> E["expenses / expenseId"]
  T --> PAY["payments / paymentId"]
  T --> R["joinRequests / uid"]
  T --> A["activity / activityId"]
  JC["joinCodes / privateCode"] -->|tripId| T
  SC["shortCodes / shortCode"] -->|tripId| T
  JS["joinSessions / uid"] -->|tripId and private code| T
  U -->|uid| F["feedback / feedbackId"]
  E -. "paidBy and financialIds<br/>reference member.id" .-> M
  PAY -. "paidBy and to<br/>reference member.id" .-> M
```

`member.id` is a trip participant identifier, not necessarily a Firebase UID. A guest has `uid: null` and can later be claimed while retaining the participant ID. `memberUids` contains active Firebase UIDs; a member record can remain in `members` after access is removed so historical financial references are retained.

## Collection schemas

Types below describe normal application writes. `timestamp` means a Firestore timestamp, generally assigned by `serverTimestamp()`. Optional and legacy fields may be absent.

### `trips/{tripId}`

| Field | Type | Purpose |
|---|---|---|
| `name`, `emoji`, `currency` | string | Trip name, icon and currency. |
| `theme` | number | Theme selection index. |
| `cover` | string, optional | Cropped cover image data URL; stored in the trip document. |
| `startDate`, `endDate` | string | Calendar dates, normally `YYYY-MM-DD`. |
| `budget` | number | Optional budget in displayed currency units; zero means no budget. |
| `createdBy`, `ownerId` | string | Creator and current owner Firebase UIDs. |
| `adminUids`, `memberUids` | string arrays | Active admin UIDs and active member UIDs. Owner is an active member and is not in `adminUids`. |
| `members` | array of maps | Embedded participant records, including guests and retained historical participants. |
| `joinCode`, `shortCode` | string | Current private link code and six-character approval code. |
| `createdAt` | timestamp | Creation time. |
| `deleted`, `deletedAt`, `deletedBy` | boolean, timestamp, string; optional | Soft-deletion metadata. |
| `joinMemberIndex`, `approvedRequestUid`, `guestRemovalIndex`, `profileMemberIndex`, `profileUpdateId` | number or string; optional | Operation metadata used by membership/profile updates and rules. |
| `guestTransfer` | map, optional | Temporary manager-owned guest reassignment lock with IDs, member indexes and a server timestamp. It expires after three minutes. |

Each `members` entry normally contains `{ id, name, uid, photo, upi }`. `uid` and `photo` may be null; `upi` can be empty. Profile details are copied into active trip membership records and are visible to trip members. The app allows up to ten participants including guests; oversized existing trips are read-only pending review.

### `trips/{tripId}/expenses/{expenseId}`

New and edited Firebase expenses use financial format **3**. The application decodes it into a more convenient in-memory shape; `splits` and `payerAmounts` maps are not stored in version 3 documents.

| Field | Type | Purpose |
|---|---|---|
| `type` | string | New writes use `expense`; older data can contain historical `settlement` records. |
| `title`, `date`, `time`, `category`, `note` | strings | Expense details; date is normally `YYYY-MM-DD`. Some fields may be absent. |
| `amount` | number | Amount in displayed currency units. |
| `amountCents` | integer | Amount in hundredths of the displayed currency; equals `amount * 100`. |
| `financialVersion` | integer | `3` for the current format. |
| `financialIds` | 10-element string array | Participant IDs aligned with both numeric arrays; unused slots are empty strings. |
| `paidCents` | 10-element integer array | Contributions in hundredths, aligned by index with `financialIds`. |
| `splitValues` | 10-element integer array | Aligned split values: 0/1 for `equal`, weights for `shares`, or hundredths for `exact`. |
| `payerIndex`, `paidBy` | integer, string | Index and participant ID of the selected payer. Multiple participants may contribute. |
| `splitType`, `personal` | string, boolean | `equal`, `shares` or `exact`; personal expenses are tracked without a shared split. |
| `source`, `flagged`, `flagReasons`, `rawDescription` | string, boolean, string array, string; optional | Import/source and review information when present. |
| `createdBy`, `createdAt` | string, timestamp | Creator UID and creation time. |
| `clientDraftId`, `lastDraftId` | string, optional | Idempotency markers for offline create/update/delete operations. |
| `deleted`, `deletedAt`, `deletedBy` | boolean, timestamp, string; optional | Soft-deletion metadata; deleted expenses are excluded from normal balances. |

The rules validate the arrays, participant IDs, payer total, split values, amount and selected payer. `paidCents` must sum to `amountCents`; non-personal exact splits must also sum to it. Equal/share splits require positive total weight for non-personal expenses. Unused IDs have zero values. Some presentation and other fields have more limited validation: consult the rules rather than assuming every field is fully validated.

Legacy expenses without `financialVersion` remain readable in their older shape, including `splits` and possibly `payerAmounts`. Valid legacy expenses are converted on edit; invalid records require review. Older app versions cannot interpret format 3. Historical settlement expenses remain part of balance calculations; new payment requests use the separate collection below.

Guest reassignment updates up to 450 active expense and legacy settlement documents atomically and leaves the guest in `members`. Deleted documents are excluded. Existing payment documents that reference the guest require manual review and block reassignment. The lock prevents concurrent server financial and trip changes, but cannot detect offline drafts on other devices; those drafts may later reference the guest again.

### `trips/{tripId}/payments/{paymentId}`

| Field | Type | Purpose |
|---|---|---|
| `paidBy`, `to` | strings | Payer and recipient participant IDs. |
| `payerUid`, `recipientUid` | strings | Firebase UIDs of the active payer and recipient. |
| `fromIndex`, `toIndex` | integers | Positions in the trip's member array at creation, checked by rules. |
| `amount`, `amountCents` | number, integer | Displayed amount and matching integer hundredths. |
| `date`, `createdAt` | string, timestamp | Payment date and creation time. |
| `status` | string | `pending`, `confirmed` or `rejected`. |
| `reviewedBy`, `reviewedAt` | string, timestamp; optional | Recipient's review metadata. |

Only the recipient can confirm or reject a pending payment. Only confirmed payments affect balances. Confirmation is an acknowledgment, not proof of money transfer.

### `trips/{tripId}/joinRequests/{uid}`

The document ID is the requester's Firebase UID. Fields are `createdBy`, `name`, `claimName`, `code`, `status` and `createdAt`; a reviewed request also has `reviewedBy` and `reviewedAt`. Status is `pending`, `approved` or `rejected`. An owner or admin approves or rejects the request; approval updates the trip and request together and may associate the requester with an existing guest.

### `trips/{tripId}/activity/{activityId}`

Each entry contains `type` (string), `actorUid` (Firebase UID) and `createdAt` (timestamp). Types are `expense_added`, `expense_updated`, `expense_deleted`, `payment_recorded`, `payment_confirmed`, `member_joined`, `member_removed` and `trip_updated`. The app queries up to the latest 50 entries per trip.

Activity is client-written: it can be forged or omitted, including by older clients. It is not a trusted or complete audit log, has no automatic deletion, and does not provide closed-app push notifications. Opening an activity or marking it read removes it from the active list, but does not delete the shared entry. Read state is stored locally per account and browser.

### `users/{uid}`

An optional private profile document containing `name` (string), `upi` (string, possibly empty) and `photo` (null, HTTPS URL or JPEG data URL). Firebase Authentication owns the account identity; this document is separate and is readable and writable only by that UID under the rules. Saving the profile also attempts to propagate the three fields to active trip member records; propagation can partially fail and must be retried.

### Invitation lookup documents

| Path | Fields | Purpose |
|---|---|---|
| `joinCodes/{privateCode}` | `tripId`, `createdBy` | Lookup for a 32-character hexadecimal private link code. |
| `shortCodes/{shortCode}` | `tripId`, `createdBy` | Lookup for a six-character approval code. |
| `joinSessions/{uid}` | `tripId`, `code` | Per-user private-link session used for preview and joining. |

Private-link holders can join directly and may claim an unclaimed guest. Short-code users request approval. Removing a member or leaving rotates the private link; old lookup documents may remain, but the current trip code is checked. Short codes are guessable and the rules do not provide robust rate limiting.

### `feedback/{feedbackId}`

Contains `uid`, `message`, `version` and `createdAt`. Signed-in users can create feedback; normal app clients cannot read, update or delete it. Project administrators can review it through privileged Firebase access.

## Local storage and offline behavior

| Storage | Contents |
|---|---|
| Firestore persistent browser cache | Cached Firestore data for configured Firebase clients, shared across tabs through the SDK. It may be stale offline. |
| IndexedDB `tripsplit-expense-drafts-v1`, store `operations` | Expense create/update/delete drafts, keyed by auto-incrementing `sequence`. Records include `uid`, `tripId`, `expenseId`, `operationId`, `action`, `data`, `base` and `status`; conflicts and failures can include `current` or `error`. |
| Browser localStorage | Demo state and sign-in, activity read state, release-notice state and other device-local preferences. |
| PWA service-worker cache | App assets needed for installation and offline use; availability depends on the existing cache. |

Draft statuses include `pending`, `conflict` and `failed`. The app overlays pending drafts on displayed expenses and syncs them while open, signed in to the same account and connected. Updates compare the saved base against the server in a transaction; conflicts require review. Browser data clearing, eviction or device loss can remove unsynced work. Sync requires IndexedDB and Web Locks support.

## Access, queries and operational constraints

- Owners and admins manage trip details and guests; the owner manages roles, ownership transfer and trip deletion. Active members can edit expenses; only their creator, an owner or an admin can delete them. Rules also require an owner and participant limits for expense writes.
- Members read active trip expenses, payments and activity. Trip and expense deletion are soft deletes; normal client hard deletes are denied. A deleted trip's data remains stored but normal expense access is denied.
- Common queries are trips by `memberUids` array membership, expenses ordered by date, pending join requests by status, and recent activity ordered by creation time. [firestore.indexes.json](firestore.indexes.json) defines no additional composite indexes or field overrides.
- Deployment must coordinate the app and Firestore rules: activity writes accompany supported operations. Existing and older clients may behave differently, especially around the financial format.
- Production has been deployed without a completed independent security review or full migration validation. Existing owner assignments and legacy data require review; the offline migration planner is not a live migration or verified restore procedure. See [README.md](README.md) for current warnings and procedures.

## Source references

- [Firestore access and writes](src/lib/firestoreDb.js), [Firestore security rules](firestore.rules), [indexes](firestore.indexes.json)
- [Financial encoding and decoding](src/lib/financialProof.js), [balances](src/lib/balances.js), [payments](src/lib/payments.js)
- [Database adapter](src/lib/db.js), [demo storage](src/lib/demoDb.js), [offline drafts](src/lib/offlineExpenses.js)
- [Firebase initialization](src/firebase.js), [authentication](src/context/AuthContext.jsx), [activity](src/lib/tripActivity.js)
