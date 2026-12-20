# TripSplit UI Screen Catalog

Use this catalogue when requesting UI changes. Refer to a screen ID or screenshot filename so edits remain targeted.

## Captured screens

| ID | Screen | Route or state | Main source | Screenshot |
|---|---|---|---|---|
| 01 | Trip timeline | `/trip/:id` | [Trip.jsx](../src/pages/Trip.jsx) | [timeline](screenshots/01-trip-timeline.png) |
| 02 | Trip balances | `/trip/:id` → Balances | [Trip.jsx](../src/pages/Trip.jsx) | [balances](screenshots/02-trip-balances.png) |
| 03 | Trip insights | `/trip/:id` → Insights | [Trip.jsx](../src/pages/Trip.jsx) | [insights](screenshots/03-trip-insights.png) |
| 04 | Trip crew | `/trip/:id` → Crew | [Trip.jsx](../src/pages/Trip.jsx) | [crew](screenshots/04-trip-crew.png) |
| 05 | Your profile | Profile sheet | [ProfileSheet.jsx](../src/components/ProfileSheet.jsx) | [profile](screenshots/05-profile.png) |
| 06 | Add/edit expense | Expense sheet | [ExpenseSheet.jsx](../src/components/ExpenseSheet.jsx) | [expense](screenshots/06-add-expense.png) |
| 07 | Import expenses | Import sheet → Bank statement | [ImportSheet.jsx](../src/components/ImportSheet.jsx) | [bank import](screenshots/07-import-expenses.png) |
| 08 | Splitwise import | Import sheet → Splitwise | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) | [Splitwise](screenshots/08-import-splitwise.png) |
| 09 | Home dashboard — mobile | `/` | [Home.jsx](../src/pages/Home.jsx) | [mobile home](screenshots/09-home.png) |
| 10 | Notifications | Home → notification bell | [Home.jsx](../src/pages/Home.jsx), [tripActivity.js](../src/lib/tripActivity.js) | [notifications](screenshots/10-notifications.png) |
| 11 | New trip | Home → New trip | [TripForm.jsx](../src/components/TripForm.jsx) | [new trip](screenshots/11-new-trip.png) |
| 12 | Join trip | Home → Join trip | [Home.jsx](../src/pages/Home.jsx), [Join.jsx](../src/pages/Join.jsx) | [join](screenshots/12-join-trip.png) |
| 13 | Sign-out confirmation | Home → Sign out | [Home.jsx](../src/pages/Home.jsx) | [sign out](screenshots/13-signout-confirm.png) |
| 14 | Edit trip | Trip or home trip actions | [TripForm.jsx](../src/components/TripForm.jsx) | [edit trip](screenshots/14-edit-trip.png) |
| 15 | Trip settings | Trip → settings | [Trip.jsx](../src/pages/Trip.jsx) | [settings](screenshots/15-trip-settings.png) |
| 16 | Reassign guest | Crew → reassign guest | [Trip.jsx](../src/pages/Trip.jsx) | [reassign](screenshots/16-reassign-guest.png) |
| 17 | Date picker | Expense, import or trip form | [DatePicker.jsx](../src/components/DatePicker.jsx) | [date](screenshots/17-date-picker.png) |
| 18 | Time picker | Expense or settlement form | [TimePicker.jsx](../src/components/TimePicker.jsx) | [time](screenshots/18-time-picker.png) |
| 19 | Individual expense settlement | Expense → Settle this expense | [ExpenseSettlementSheet.jsx](../src/components/ExpenseSettlementSheet.jsx) | [individual settlement](screenshots/19-individual-settlement.png) |
| 20 | Login | `/login` | [Login.jsx](../src/pages/Login.jsx) | [login](screenshots/20-login.png) |
| 21 | Email login | `/login` → Use email | [Login.jsx](../src/pages/Login.jsx) | [email login](screenshots/21-login-email.png) |
| 22 | Invalid join fallback | `/join/:code` | [Join.jsx](../src/pages/Join.jsx) | [join fallback](screenshots/22-join-invalid.png) |
| 23 | Splitwise member mapping | Import → Splitwise → People | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) | [member mapping](screenshots/23-splitwise-members.png) |
| 24 | Splitwise screenshot matching | Import → Splitwise → Screenshots | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) | [screenshot matching](screenshots/24-splitwise-screenshots.png) |
| 25 | Splitwise matched review | Import → Splitwise → Review | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) | [review](screenshots/25-splitwise-review.png) |
| 26 | Edit trip with cover | Trip → Edit trip | [TripForm.jsx](../src/components/TripForm.jsx) | [edit cover](screenshots/26-edit-trip-cover.png) |
| 27 | Member removal blocked | Crew → Remove a member with existing expenses | [Trip.jsx](../src/pages/Trip.jsx) | [blocked removal](screenshots/27-remove-member-blocked.png) |
| 28 | Trip settings | Trip → Trip settings | [Trip.jsx](../src/pages/Trip.jsx) | [settings](screenshots/28-trip-settings.png) |
| 29 | Bank statement import | Import → Bank statement | [ImportSheet.jsx](../src/components/ImportSheet.jsx) | [bank import](screenshots/29-bank-import.png) |
| 30 | Profile view | Home → View profile | [ProfileSheet.jsx](../src/components/ProfileSheet.jsx) | [profile view](screenshots/30-profile-view.png) |
| 31 | Profile edit | Profile → Edit profile | [ProfileSheet.jsx](../src/components/ProfileSheet.jsx) | [profile edit](screenshots/31-profile-edit.png) |
| 32 | Release notes | Header → version/release notes | [ui.jsx](../src/components/ui.jsx), [ReleaseNotice.jsx](../src/components/ReleaseNotice.jsx) | [release notes](screenshots/32-release-notes.png) |
| 33 | Add expense — Details | Expense sheet step 1 | [ExpenseSheet.jsx](../src/components/ExpenseSheet.jsx) | [expense details](screenshots/33-add-expense-details-filled.png) |
| 34 | Add expense — Payer & Split | Expense sheet step 2 | [ExpenseSheet.jsx](../src/components/ExpenseSheet.jsx) | [payer and split](screenshots/34-add-expense-payer-split.png) |
| 35 | Notifications — grouped | Header → Notifications | [Home.jsx](../src/pages/Home.jsx) | [grouped notifications](screenshots/35-notifications-grouped.png) |
| 36 | Crew — member actions | Trip → Crew | [Trip.jsx](../src/pages/Trip.jsx) | [crew actions](screenshots/36-crew-actions-search.png) |
| 37 | Home dashboard — desktop | `/` | [Home.jsx](../src/pages/Home.jsx) | [desktop home](screenshots/37-home-desktop.png) |

| 38 | Welcome — returning user | Returning demo user | [Welcome.jsx](../src/components/Welcome.jsx) | [welcome](screenshots/38-welcome-returning.png) |
| 39 | Release notice | Home → release notice | [ReleaseNotice.jsx](../src/components/ReleaseNotice.jsx) | [release notice](screenshots/39-release-notice.png) |
| 47 | Delete expense confirmation | Expense → Delete | [ExpenseSheet.jsx](../src/components/ExpenseSheet.jsx) | [delete expense](screenshots/47-delete-expense.png) |
| 48 | Delete trip confirmation | Trip settings → Delete trip | [Trip.jsx](../src/pages/Trip.jsx) | [delete trip](screenshots/48-delete-trip.png) |
| 50 | Manage member | Crew → Manage member | [Trip.jsx](../src/pages/Trip.jsx) | [member actions](screenshots/50-member-actions.png) |
| 51 | Transfer ownership confirmation | Crew → Manage member → Transfer ownership | [Trip.jsx](../src/pages/Trip.jsx) | [transfer ownership](screenshots/51-transfer-ownership-confirm.png) |
| 52 | Remove member confirmation | Crew → Manage member → Remove member | [Trip.jsx](../src/pages/Trip.jsx) | [remove confirmation](screenshots/52-remove-member-confirm.png) |
| 53 | Reassign transactions confirmation | Crew → Reassign → Confirm | [Trip.jsx](../src/pages/Trip.jsx) | [reassign confirmation](screenshots/53-reassign-confirmation.png) |
| 54 | Trip action menu | Home → trip card actions | [Home.jsx](../src/pages/Home.jsx) | [trip actions](screenshots/54-trip-action-menu.png) |
| 55 | Home — no trips | `/` with an empty trip list | [Home.jsx](../src/pages/Home.jsx) | [empty home](screenshots/55-home-empty.png) |
| 56 | Leave trip blocked by balance | Trip settings → Leave trip with unsettled balance | [Trip.jsx](../src/pages/Trip.jsx) | [leave blocked](screenshots/56-leave-trip-blocked.png) |
| 57 | Feedback unavailable | Release notes → feedback in demo mode | [FeedbackForm.jsx](../src/components/FeedbackForm.jsx) | [feedback unavailable](screenshots/57-feedback-unavailable.png) |
| 59 | Splitwise review — skipped rows | Splitwise → Review skipped rows | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) | [skipped review](screenshots/59-splitwise-review-skipped.png) |
| 60 | Trip unavailable | `/trip/:id` for an unavailable trip | [Trip.jsx](../src/pages/Trip.jsx) | [unavailable trip](screenshots/60-trip-unavailable.png) |

IDs 40–46, 49 and 58 are intentionally unused; they are not missing image files.

## Capture limitations

The catalogue includes 51 screenshots of implemented screens and meaningful UI states, captured with local demo data. This is broad UI coverage, not one image for every possible data combination or backend response.

| State not captured | Why |
|---|---|
| PWA update-ready banner | Requires a service-worker update event; none was available in the local demo session. |
| Expense sync states | The flow is gated on Firebase configuration and cannot be reached in local demo mode. |
| Feedback compose/submitted | Feedback submission is unavailable in demo mode; the unavailable state is captured in screen 57. |
| Join requests and private-link approval states | These require the Firebase-backed invitation flow; the invalid invitation fallback is captured in screen 22. |
| Leave confirmation | The demo member has an unsettled balance, so the app correctly blocks leaving; that state is captured in screen 56. |
| First-time welcome and all cover-cropper variants | Only the returning-user welcome and a populated edit-cover state are included. |
| Record-payment and every role-change confirmation | The screenshots cover individual expense settlement and transfer ownership, but not every payment/role combination. |

Other central states are represented by screens 01–39, 47–57 and 59–60, including login, profile, expense editing, dates, notifications, imports, Splitwise matching/review, member management, trip settings, QR invitation, and mobile/desktop home layouts.

## Prompt format

Use a screen ID plus one focused request:

```text
Update UI screen 08 Splitwise import:
- Keep the stepper but reduce it to compact dots.
- Move the import summary above the list.
- Preserve all existing validation and mobile behavior.
```

For multi-screen changes:

```text
Update UI screens 09, 01 and 04:
- Add one consistent card radius.
- Keep existing spacing and data behavior unchanged.
```
