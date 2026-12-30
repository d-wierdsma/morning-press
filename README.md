# The Morning Press

A self-hosted, phone-first daily curated newspaper PWA with in-app **Reader View**, optional **Gemini AI morning curation**, and day-one **Send-to-Kindle EPUB** export.

## Features

- **Phone-First Newspaper PWA:** Add to your iOS or Android Home Screen for a full-screen editorial reading experience with Paper Light & Night Ink modes and offline caching of today's edition.
- **6 Built-In Beats (Fully Customizable):** Top News, Tech & AI, Books & Reading, Sports, Science & Longreads, and Entertainment & Gaming — add, toggle, or remove any RSS/Atom feed right in Settings.
- **Hybrid Reading Experience:** Scannable morning brief, section overviews, concise story summaries, key takeaways, a daily **Deep Dive** spotlight, and a one-tap **Reader View** that extracts clean full-text articles without leaving the paper.
- **Optional Gemini Morning Editor:** Powered by `@google/genai` (`gemini-helium` by default) to rank stories to your personal interests, deduplicate headlines, and write your daily briefing — with automatic graceful fallback to RSS-only curation when no API key is set.
- **Day-One Kindle Support:**
  - **One-tap EPUB download** (`Morning-Press-YYYY-MM-DD.epub`) formatted for e-ink with cover, table of contents, chapter-per-section layout, and full extracted articles (works with iOS/Android *Share → Kindle* or `amazon.com/sendtokindle`).
  - **Direct Email to Kindle (SMTP):** One-tap or scheduled morning delivery straight to your `@kindle.com` address.
- **Daily Scheduler & Edition Archive:** Runs automatically every morning on your configured cron & timezone and archives past editions in persistent storage.

## Quick Start (Local)

```bash
cp .env.example .env
npm install
npm run build
npm start
```

Open `http://localhost:3000` (or access from your phone on your local network / reverse proxy and tap **Share → Add to Home Screen**).

## Quick Start (Docker)

```bash
cp .env.example .env
docker compose up -d --build
```

Data (config, daily edition archive, saved stories, and Reader View cache) persists in the `morning_press_data` volume mounted at `/app/data`.

## Setting Up Send-to-Kindle Email

1. Open **Settings → Kindle** in the app (or set the `KINDLE_*` / `SMTP_*` env vars).
2. Enter your `@kindle.com` email address (found in Amazon → *Manage Your Content and Devices → Preferences → Personal Document Settings*).
3. Add your SMTP sender address (e.g. your Gmail address using an App Password) to Amazon's **Approved Personal Document E-mail List**.
4. Click **Save & Test SMTP Connection** — then use the **Kindle** button in the top bar anytime, or toggle **Auto-Send Every Morning**.
