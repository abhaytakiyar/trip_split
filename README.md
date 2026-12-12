# TripSplit ✈️

Travel expense splitter: one installable app (PWA) for iPhone and Android. It syncs in real time and keeps working offline.
It runs **100% free** on the Firebase Spark plan, so you don't need a credit card or a server to maintain.

## Features
- Unlimited users and trips. Invite friends with a 6-letter code or a link. Add friends by name before they join, and they claim that name when they join.
- Add expenses manually and split them **equally**, by **exact** amounts, or by **shares**. Expenses can also be marked as personal.
- **Statement import** supports PDF (including password-protected PDFs), CSV, or pasted bank SMSes. Files are parsed **on the phone**, and nothing is uploaded.
  - Keeps only the transactions within the trip dates.
  - Classifies each one automatically (food, stay, transport, fuel, drinks, and so on).
  - Flags expenses that **look personal**, such as subscriptions, EMIs, investments, rent and bills, online shopping, health, self transfers, out-of-trip dates, unusually large amounts, and round transfers to people. It also flags duplicates.
  - Lets you mark each transaction as Skip, Split, or Personal before importing.
- A day-by-day trip timeline with search and filters.
- Balances with **minimum-transfer settle-up**, **1-tap UPI payment** links, and confetti when everyone is settled.
- Insights: category donut chart, daily spend, paid vs. consumed, biggest expenses, and a budget bar.
- CSV export.

## One-time setup (about 10 minutes)
1. Go to https://console.firebase.google.com and choose **Add project**. You can turn off Analytics.
2. **Build > Authentication > Get started**. Enable **Google** and **Email/Password**.
3. **Build > Firestore Database > Create database**. Choose production mode and pick a region near you (for example `asia-south1`).
4. **Project settings (gear icon) > Your apps > Web (</>)**. Register the app, then copy the config values.
5. In this folder, copy `.env.example` to `.env` and paste in the values.
6. Run locally: `npm install` and then `npm run dev`. To test on your phone, open the shown `Network` URL while on the same Wi‑Fi.

## Deploy (free, always on)
```powershell
npm install -g firebase-tools
firebase login
firebase use --add          # pick your project
npm run deploy              # builds + deploys hosting and Firestore rules
```
Your app will be live at `https://<project-id>.web.app`.

## Install on phones
- **iPhone (Safari):** Share > **Add to Home Screen**.
- **Android (Chrome):** ⋮ menu > **Install app** / **Add to Home screen**.

## Free-tier limits (Spark plan)
50K document reads, 20K writes, and 1 GB of storage per day, plus 10 GB/month of hosting. A large friend group won't get near these limits.
