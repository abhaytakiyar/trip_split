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
| 09 | Home trip list | `/` | [Home.jsx](../src/pages/Home.jsx) | [home](screenshots/09-home.png) |
| 10 | Notifications | Home → notification bell | [Home.jsx](../src/pages/Home.jsx), [tripActivity.js](../src/lib/tripActivity.js) | [notifications](screenshots/10-notifications.png) |
| 11 | New trip | Home → New trip | [TripForm.jsx](../src/components/TripForm.jsx) | [new trip](screenshots/11-new-trip.png) |
| 12 | Join trip | Home → Join trip | [Home.jsx](../src/pages/Home.jsx), [Join.jsx](../src/pages/Join.jsx) | [join](screenshots/12-join-trip.png) |
| 13 | Sign-out confirmation | Home → Sign out | [Home.jsx](../src/pages/Home.jsx) | [sign out](screenshots/13-signout-confirm.png) |
| 14 | Edit trip | Trip or home trip actions | [TripForm.jsx](../src/components/TripForm.jsx) | [edit trip](screenshots/14-edit-trip.png) |
| 15 | Trip settings | Trip → settings | [Trip.jsx](../src/pages/Trip.jsx) | [settings](screenshots/15-trip-settings.png) |
| 16 | Reassign guest | Crew → reassign guest | [Trip.jsx](../src/pages/Trip.jsx) | [reassign](screenshots/16-reassign-guest.png) |
| 17 | Date picker | Expense, import or trip form | [DatePicker.jsx](../src/components/DatePicker.jsx) | [date](screenshots/17-date-picker.png) |
| 18 | Time picker | Expense or settlement form | [TimePicker.jsx](../src/components/TimePicker.jsx) | [time](screenshots/18-time-picker.png) |
| 20 | Login | `/login` | [Login.jsx](../src/pages/Login.jsx) | [login](screenshots/20-login.png) |
| 21 | Email login | `/login` → Use email | [Login.jsx](../src/pages/Login.jsx) | [email login](screenshots/21-login-email.png) |
| 22 | Invalid join fallback | `/join/:code` | [Join.jsx](../src/pages/Join.jsx) | [join fallback](screenshots/22-join-invalid.png) |
| 23 | Splitwise member mapping | Import → Splitwise → People | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) | [member mapping](screenshots/23-splitwise-members.png) |
| 24 | Splitwise screenshot matching | Import → Splitwise → Screenshots | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) | [screenshot matching](screenshots/24-splitwise-screenshots.png) |
| 25 | Splitwise matched review | Import → Splitwise → Review | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) | [review](screenshots/25-splitwise-review.png) |
| 26 | Edit trip with cover | Trip → Edit trip | [TripForm.jsx](../src/components/TripForm.jsx) | [edit cover](screenshots/26-edit-trip-cover.png) |
| 27 | Remove member confirmation | Crew → Remove member | [Trip.jsx](../src/pages/Trip.jsx) | [remove member](screenshots/27-remove-member-confirm.png) |
| 28 | Trip settings | Trip → Trip settings | [Trip.jsx](../src/pages/Trip.jsx) | [settings](screenshots/28-trip-settings.png) |
| 29 | Bank statement import | Import → Bank statement | [ImportSheet.jsx](../src/components/ImportSheet.jsx) | [bank import](screenshots/29-bank-import.png) |
| 30 | Profile view | Home → View profile | [ProfileSheet.jsx](../src/components/ProfileSheet.jsx) | [profile view](screenshots/30-profile-view.png) |
| 31 | Profile edit | Profile → Edit profile | [ProfileSheet.jsx](../src/components/ProfileSheet.jsx) | [profile edit](screenshots/31-profile-edit.png) |
| 32 | Release notes | Header → version/release notes | [ui.jsx](../src/components/ui.jsx), [ReleaseNotice.jsx](../src/components/ReleaseNotice.jsx) | [release notes](screenshots/32-release-notes.png) |
| 33 | Add expense — Details | Expense sheet step 1 | [ExpenseSheet.jsx](../src/components/ExpenseSheet.jsx) | [expense details](screenshots/33-add-expense-details-filled.png) |
| 34 | Add expense — Payer & Split | Expense sheet step 2 | [ExpenseSheet.jsx](../src/components/ExpenseSheet.jsx) | [payer and split](screenshots/34-add-expense-payer-split.png) |
| 35 | Notifications — grouped | Header → Notifications | [Home.jsx](../src/pages/Home.jsx) | [grouped notifications](screenshots/35-notifications-grouped.png) |
| 36 | Crew — member actions | Trip → Crew | [Trip.jsx](../src/pages/Trip.jsx) | [crew actions](screenshots/36-crew-actions-search.png) |

## Other implemented states

| Screen | Route or state | Main source |
|---|---|---|
| Welcome | First login or new device | [Welcome.jsx](../src/components/Welcome.jsx) |
| Release notice | Release update notice | [ReleaseNotice.jsx](../src/components/ReleaseNotice.jsx) |
| Update banner | PWA update available | [UpdateBanner.jsx](../src/components/UpdateBanner.jsx) |
| Expense sync | Offline draft review and sync | [ExpenseSync.jsx](../src/components/ExpenseSync.jsx) |
| Profile edit | Profile sheet edit state | [ProfileSheet.jsx](../src/components/ProfileSheet.jsx) |
| Record payment | Trip balances → Record payment | [PaySheet.jsx](../src/components/PaySheet.jsx) |
| Cover cropper | New/edit trip cover photo | [CoverCropper.jsx](../src/components/CoverCropper.jsx), [TripForm.jsx](../src/components/TripForm.jsx) |
| Delete expense | Expense sheet confirmation | [ExpenseSheet.jsx](../src/components/ExpenseSheet.jsx) |
| Delete trip | Trip settings | [Trip.jsx](../src/pages/Trip.jsx) |
| Leave trip | Trip settings | [Trip.jsx](../src/pages/Trip.jsx) |
| Member actions | Crew → manage member | [Trip.jsx](../src/pages/Trip.jsx) |
| Promote/demote/transfer member | Crew confirmations | [Trip.jsx](../src/pages/Trip.jsx) |
| Reassign confirmation | Crew → confirm reassignment | [Trip.jsx](../src/pages/Trip.jsx) |
| Splitwise matched/skipped review | Splitwise step 4 | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) |
| Member mapping | Splitwise step 2 | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) |
| Screenshot matching | Splitwise step 3 | [SplitwiseImporter.jsx](../src/components/SplitwiseImporter.jsx) |
| Trip action menu | Home trip-card long press or menu | [Home.jsx](../src/pages/Home.jsx) |
| Empty/no-trip and unavailable-trip states | Home and trip routes | [Home.jsx](../src/pages/Home.jsx), [Trip.jsx](../src/pages/Trip.jsx) |
| Feedback form | Release notes sheet | [FeedbackForm.jsx](../src/components/FeedbackForm.jsx) |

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
