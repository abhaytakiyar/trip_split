# TripSplit ✈️

Travel expense splitter: one installable app (PWA) for iPhone and Android. Expense changes can be saved offline and synced later.
It runs **100% free** on the Firebase Spark plan, so you don't need a credit card or a server to maintain.

## Features
- Up to 10 participants per trip, including guests. Existing trips with more than 10 participants are read-only pending review; their records are retained. Firebase trips use private invite links. Anyone with the link can join and claim an unclaimed guest, so share it only with trusted people.
- Owners and admins can reassign up to 450 active guest expenses and historical settlement expenses to an existing active member in Crew. The guest remains; overlapping contributions and shares are combined. Deleted transactions are not moved. Records needing review or payment documents referring to the guest stop the operation without applying a partial reassignment.
- Add expenses manually and split them **equally**, by **exact** amounts, or by **shares**. Expenses can also be marked as personal.
- Expense amounts, payer contributions and exact splits show digit grouping as you type: Indian grouping for INR and NPR, and three-digit grouping for other supported currencies.
- A manual expense can have multiple payers; their contributions must add up to the total. For personal expenses, each payer's contribution remains their own.
- **Statement import** supports text and scanned PDFs (including password-protected PDFs), CSV, text files, JPEG/PNG/WebP images, and pasted bank SMSes. Files are parsed **on the device**, and nothing is uploaded. English OCR can misread or miss transactions: compare the results with the original document before importing. Files are limited to 15 MB, PDFs to 30 pages, and scanned images/pages to 20 megapixels.
  - The OCR pipeline keeps Tesseract.js as the default engine. Digital PDF text is extracted directly with pdf.js and scanned pages use Tesseract with optional OpenCV preprocessing.
  - PaddleOCR is included as an optional alternate engine and is loaded only when enabled or requested for uncertain documents. Engine outputs are normalized to page, text, bounding-box and confidence metadata; benchmark results do not replace Tesseract unless they demonstrate a measured improvement.
  - For SMS messages without dates, enter the transaction date before analyzing. Import messages with different missing dates separately.
  - Keeps only the transactions within the trip dates.
  - Classifies each one automatically (food, stay, transport, fuel, drinks, and so on).
  - Flags expenses that **look personal**, such as subscriptions, EMIs, investments, rent and bills, online shopping, health, self transfers, out-of-trip dates, unusually large amounts, and round transfers to people. It also flags duplicates.
  - Lets you correct transaction details and mark each debit as Skip, Split, or Personal before importing; credits are shown but not imported as expenses.
  - Possible duplicates within the current import or existing expenses are skipped by default and require explicit confirmation to import. Matching dates and amounts alone cannot prove two transactions are the same.
- Import a Splitwise group export (`.csv` or `.xlsx`) from **Import → Splitwise** into an existing trip. Match members, then enter and confirm the original paid amounts and exact shares for each selected expense. Owners and admins can create missing members as guests during import; guests are added only when the expenses are saved. Splitwise's net balance columns cannot reconstruct those details; the importer checks the entered amounts against the exported changes without guessing.
  - Trip dates are set to the first and last transaction dates in the entire export, including skipped settlement payments. This can shorten the previous range; existing expenses outside it are not deleted. Re-select an export and choose **Update trip dates only** to correct a previously imported trip without adding expenses again. Only owners and admins can change trip dates. All transaction dates must be valid; Firebase imports require a connection so dates, guests and expenses can be saved together.
  - Optionally add up to 10 Splitwise expense-list screenshots at a time (JPEG, PNG or WebP; 10 MB and 20 megapixels each). On-device OCR using Tesseract.js (Apache-2.0) suggests entries when one person paid the full cost. A full title and date, uniquely matched payer and cost, and matching visible personal balance change make an entry ready automatically. OCR can make mistakes; check the results as needed. Unclear, conflicting, edited or multiple-payer entries require manual review. Screenshots are not uploaded.
  - The import screen lists missing member mappings, required paid/share amounts, review confirmations and duplicate confirmations before saving.
  - Payments are skipped and are not reflected in imported balances. Review the warnings and reconcile them separately.
  - Only positive expenses in the trip currency are supported. Refunds, invalid or ambiguous dates, and unbalanced rows are blocked rather than guessed. Excel workbooks must contain exactly one sheet with Splitwise export columns. Files are limited to 5 MB and 450 expense rows.
  - Possible duplicates are unselected and require explicit confirmation. Everyone must update the app before using the new Firebase expense format.
- A day-by-day trip timeline with search and filters. The trip header identifies the current owner; the creator is the initial owner.
- Trip, expense and statement-review dates use a themed calendar; use arrow keys to move between dates and Page Up/Down to change months.
- Balances with a suggested minimum-transfer settle-up and per-expense partial settlement. Record a payment from an expense's outstanding share; it appears as a pending request, and the recipient must confirm it before balances update. The payer can withdraw a pending request; this does not undo a money transfer. Confirmed expense payments can be reversed by a participant with a reason. These records track claims, not proof that money was transferred. Demo requests stay on this device and demo accounts cannot sign in as the other sample members; withdraw a request if you no longer want it pending. Firebase withdrawal requires the updated Firestore rules.
- Explore map shows only trips you belong to, with a separate pin for each saved place. Search your trips by name or place to open a preview and focus the map; this search stays on your device. Owners and admins can add up to 20 places and a trip tag in Edit trip; trip places are visible to trip members. Existing single-place trips remain supported. Place suggestions in Edit trip send the typed text to Geoapify after at least three characters, and viewing the map loads tiles from third-party providers, which can observe the map area and your IP address. Geoapify's free plan has usage limits and requires attribution. Offline, cached trip data remains accessible through the map's trip list; map tiles require a connection. Demo locations are local examples. Deploy the updated Firestore rules before deploying the app to save multiple places.
- Insights: per-person paid and share totals, category donut chart, biggest expenses, and a budget bar. Per-person totals include personal expenses but exclude settlements.
- CSV export prefixes formula-like text with an apostrophe to reduce spreadsheet formula injection. Check spreadsheet import settings when opening files.
- After sign-in, a What's new popup shows the current release once per account and version on each browser/device, after the welcome screen. Missed releases are included when the previous version is in the history. Dismissal is stored locally, so clearing site data may show it again. The popup also appears for a restored sign-in after the new app version loads. Version labels show major and minor numbers (for example, v1.1); the full version is used internally to detect updates. Tap the version on the home screen to see release history. The consolidated v1.0 release reset the previous notice history once.
- When a new app version is detected, signed-in users can choose when to update and reload. Save unfinished work first; updating can also reload other open tabs. The app checks when it becomes visible and every 30 minutes. The prior auto-update release may reload once when transitioning to this update behavior.
- Signed-in Firebase users can submit feedback from release notes. The app writes the message, account UID, app version and server timestamp to the `feedback` Firestore collection; Firebase project administrators can review it in the Firestore console. Other app users cannot read or change submissions. Feedback is unavailable in demo mode and requires connectivity; do not include sensitive information. Firestore rules do not provide robust spam rate limiting.
- For each release, update the version in `package.json` and the lockfile, and add an entry with that exact version at the top of `src/lib/releaseNotes.js` describing features and fixes; preserve earlier releases. The build checks that the latest entry matches the package version. A release may include a `date` in YYYY-MM-DD format. Notes are authored manually and ship with the app, not discovered from production automatically. The popup appears only after the updated app is loaded.
- Long-press a trip card or use its actions button to share an invite. Owners and admins can also edit; only owners can delete a trip.
- Trip cards summarize items needing attention; the notification bell lists join requests for owners and admins, payments awaiting your confirmation, local expense changes waiting to sync or needing review, flagged expenses, and your unsettled balance. Amounts include pending local drafts and confirmed payments. Offline data may be out of date.
- The in-app bell shows unread entries from up to 50 recent activity entries per trip for expenses, payments, membership and trip details. Opening an activity or choosing Mark all read removes it from the active list. Opening a "You get back" reminder hides it while the current amount and currency match the viewed value; other items needing action remain until resolved. Read status applies only to this browser and account; clearing site data resets it. There are no closed-app push notifications. Shared activity is written by clients, so it can be forged or omitted (including by older app versions); it is not a trusted or complete audit log and does not include events before this feature. Activity persists in Firestore without automatic deletion. Demo activity stays on this device.
- The dashboard listens to each trip's expenses, payments and activity (and join requests for managers), adding Firestore reads. New activity also adds writes and storage. Updated Firestore rules must be deployed with this version of the app; otherwise operations that create activity will fail.
- Browser context menus are suppressed outside editable fields where supported. On touch devices, text selection is also suppressed outside editable fields. Scrolling, zooming, and editing fields remain available.

## Offline expense drafts

When signed in with Firebase, manual expense additions, edits and deletions, and bank-statement expense imports can be saved on this device while offline. Open the app and sign in to the same account when connected to sync; the expense sync banner appears offline or when sync needs attention. The device needs a cached trip and app assets available to use them offline. Splitwise imports, trip changes, and membership or role changes require a connection. Demo mode stores its changes locally instead.

Expense drafts are stored in the browser's IndexedDB. Clearing site data, private browsing, storage eviction or losing the device can remove unsynced drafts. Sync needs IndexedDB and Web Locks support and does not run while the app is closed. Signing out requires confirmation; drafts remain on this device and need the same account to resume syncing. Review any rejected drafts or conflicting edits in the sync banner; a missing or deleted server expense cannot be overwritten by a draft.

Guest reassignment requires a connection and Web Locks. Everyone should sync first: drafts on other devices cannot be detected and may later refer to the guest again. Firebase temporarily blocks financial and trip changes during reassignment; an abandoned lock expires after three minutes.

Conflict checks compare the saved expense with the server inside a transaction. They do not prevent an older or other client from later overwriting changes. All participants should update. The updated Firestore rules are deployed but have not had an independent security review.

## Access control status

The current RBAC work is **not production-ready**. New trips have an owner and may have admins; active members can edit any expense, but only its creator, an owner or an admin can delete it. Expenses without `createdBy` can be deleted only by an owner or admin. Deleted expenses are retained and excluded from balances. Existing trips without an `ownerId` require manual ownership review before editing.

Local Vite development automatically opens in demo mode without requiring sign-in, even when `.env.local` contains Firebase credentials; demo data stays on this device. Production builds use Firebase when configured. Demo mode includes a local **Feature Test Trip** with sample members, roles, expense splits, imports, flags, and a historical payment. Open **View profile** on the home screen or your profile in a trip's Crew tab to view the account email and edit the demo user's name, photo, and UPI ID. Saving replaces those details across active demo trips on this device. Sample users and invite codes do not connect other devices. The sample is added once and is not recreated after deletion.

Firebase invitations have a six-character code and a separate random 128-bit private link. Anyone signed in with a valid code or QR/private link can join directly and may claim an unclaimed guest. Share invitations only with trusted people. Removing a member or leaving rotates the private link. For existing trips an owner or admin must generate a new code. Six-character codes are guessable, so only share them with the intended travellers. Demo invitations are local and do not require approval. The rules still need independent security review and trusted audit logs. Local demo data is not a security boundary.

New and edited Firebase expenses use an integer-cent schema. The local Firestore rules validate payer totals, participant IDs, exact split totals and split weights, including ten-person trips. They also reject invalid title, date and displayed flag-reason types on expense writes; legacy records with invalid values need correction before editing. Existing expenses remain readable; a valid legacy expense is converted when edited. Invalid legacy records require review. Older clients cannot interpret the new format, so all participants must update together; rules and app must be coordinated after backup, migration review and independent testing.

Firebase profiles are stored in a private account document, and name, photo and UPI ID are copied to active trip member records visible to trip members. Saving reports any trips that could not be updated; retry after resolving access or connectivity. Oversized read-only trips cannot be updated this way. Profile photos are compressed on-device and stored in Firestore.

Owners can delete a trip from Trip settings. This hides it in the app and retains its expenses and settlements; there is no in-app restore. The deployed Firestore rules deny normal expense access after deletion, but have not been independently reviewed.

The app and rules were deployed before an independent security review or full migration validation; production remains at risk. Before further rollout, independently review the join workflow and rules and validate the migration. Review every legacy trip using trustworthy evidence, including trips that already have an `ownerId`: old rules allowed members to change ownership-related fields. After backup and review, a privileged migration must assign the verified active owner's UID to `ownerId` and set `adminUids` to an empty list. Flag ambiguous cases for manual resolution. Preserve member and expense IDs and validate the results.

The rules can be checked with isolated Auth and Firestore emulators using `firebase emulators:exec --project demo-tripsplit-rules --only auth,firestore "node --test scripts/invitationRules.emulator.mjs scripts/participantLimit.emulator.mjs scripts/shortInviteRules.emulator.mjs scripts/financialRules.emulator.mjs scripts/paymentRules.emulator.mjs scripts/profileRules.emulator.mjs"`. These tests are not a security review; some denied requests reach the Firestore expression limit.

### Migration planning (no database writes)

First make and securely retain a complete, verified backup using an approved privileged process. Prepare a JSON snapshot shaped as `{ "trips": [{ "id": "trip-id", "data": { ... }, "expenses": [{ "id": "expense-id", "data": { ... } }] }] }` containing every trip and its expenses. Separately prepare a review file such as `{ "verifiedOwners": { "trip-id": { "uid": "verified-active-uid", "evidence": "manual review reference" } } }`. Verify ownership independently: old ownership fields cannot be trusted.

Run `node scripts/planMigration.js backup.json review.json new-plan.json`. The command does not contact Firebase, does not overwrite files, and writes hashes of the snapshot and review into the plan. It reports ambiguous ownership, invalid expenses and trips over ten participants for manual review; those trips are omitted. The plan retains document IDs and proposes owner assignment, removal of old admin grants and conversion of valid expenses. The original backup remains necessary for recovery. **This is a plan only**: it does not back up or migrate the live database, verify snapshot completeness, or provide an apply/rollback tool. The migration still needs independent review and a safe execution process with separate approval.

## One-time setup (about 10 minutes)
1. Go to https://console.firebase.google.com and choose **Add project**. You can turn off Analytics.
2. **Build > Authentication > Get started**. Enable **Google** and **Email/Password**.
3. **Build > Firestore Database > Create database**. Choose production mode and pick a region near you (for example `asia-south1`).
4. **Project settings (gear icon) > Your apps > Web (</>)**. Register the app, then copy the config values.
5. In this folder, copy `.env.example` to `.env` and paste in the values.
6. Create a free Geoapify project and add its browser API key as `VITE_GEOAPIFY_API_KEY` in `.env` or `.env.local`. Restrict it to your app's allowed origins in Geoapify; Vite includes it in the browser bundle, so do not use a secret key. Keep within the free plan limits.
7. Run locally: `npm install` and then `npm run dev`. To test on your phone, open the shown `Network` URL while on the same Wi‑Fi.

## Deploy (free, always on)
```powershell
npm install -g firebase-tools
firebase login
firebase use --add          # pick your project
npm run deploy              # builds + deploys hosting and Firestore rules
```
The deploy command checks for the Firebase API key, auth domain, project ID, app ID, and Geoapify API key in the production environment. This only checks that values exist; it does not verify the project, authentication providers, deployed rules, or production readiness. Direct Firebase CLI deployments bypass this check.
Your app will be live at `https://<project-id>.web.app`.

## Install on phones
- **iPhone (Safari):** Share > **Add to Home Screen**.
- **Android (Chrome):** ⋮ menu > **Install app** / **Add to Home screen**.
- The device generates the startup screen using the app icon and manifest colors; its layout and update timing vary by device.

## Free-tier limits (Spark plan)
50K document reads, 20K writes, and 1 GB of storage per day, plus 10 GB/month of hosting. A large friend group won't get near these limits.
