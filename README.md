# TRUSTMED — Making affordable medicines understandable and trustworthy

CUREX Hackathon 2026 · Problem Statement 25 "The Untrusted Medicine" · Team GIT PUSH AND PRAY (SSIT Tumakuru)

**v2: fully software, web application, no hardware.** Upload a photo of any medicine pack (or type its name) and get everything in one report:
what it is, whether the pack looks safe (expiry, batch alert, maker licence, price), the evidence behind every claim, a cheaper equivalent with the savings,
a plain-language explanation in English, Kannada or Hindi, and a one-click way to ask a doctor to review before any substitution.

> AI explains, never decides. No source, no claim. Clinician review is required before any substitution.
> All medicines, makers, prices, test reports and batch alerts in this repository are **illustrative demo data**.

## Run it (Windows, macOS, Linux)

Requirements: Node.js 20.19 or newer.

```bash
npm install
npm run dev         # starts the API (port 4000) and the web app: open http://localhost:5173
```

On Windows you can also just double-click `start.bat` (installs the first time, then opens the app).

`npm run demo` builds the web app and serves everything from one port (http://localhost:4000), handy for presenting.
`npm test` runs the 31 automated tests (including real photo reading on sample packs and foil strips).
Copy `.env.example` to `.env` to change settings. Every value is optional.

**Demo logins** (one click on the sign-in page, password `demo123`): patient Lakshmi Devi (Kannada) and Ravi Kumar, doctors Dr. Ananya Rao / Imran Shaikh / Kavya Hegde, Jan Aushadhi pharmacy, admin.

## What is inside

| Dashboard | What the person does there |
|---|---|
| **Patient** | Scan a photo or type a name, read the report, ask a doctor, follow dose reminders, request refills |
| **Doctor** | Review queue with pack, evidence and comparison side by side; approve / not recommended / need more information; earn credits |
| **Pharmacy** | Refill board (accepted → ready → dispensed), price list |
| **Admin** | Live pipeline, project targets, event feed, evidence desk, trigger test reminders and alerts |

An in-app **Guide** (button on every screen) explains each dashboard in three short steps. Patients get it in English, Kannada and Hindi.

## How a photo becomes a report

Photo → offline OCR (PaddleOCR, runs on the server, no internet needed, good on shiny foil strips; it also re-reads the photo turned sideways if needed; Tesseract is the backup)
→ pack parser (name, strength, batch, expiry, maker, price) → identify (exact product in the database, or the medicine by name/brand: 58 common medicines with Indian brand names)
→ checks → evidence, manufacturer, comparison, savings → explanation → doctor review → dose plan and reminders.

If a brand is not in the curated database, the report still shows general medicine information (uses, how to take, side effects, cautions) and **makes no claim about that brand's quality**.
With a `GEMINI_API_KEY` the photo is read by Gemini vision and explanations are written by Gemini; without one everything works offline.

## Real-time everywhere

Socket.IO connects all four dashboards: a doctor request appears on the doctor's screen instantly, a decision pops up on the patient's, credits and the leaderboard update live,
dose reminders ring in the browser, low stock creates a refill that appears on the pharmacy board, and the admin sees every event.
The clock on every screen is the server's live date and time.

## Repository map

```
client/   React 19 + Vite + Tailwind web app (light, colourful theme)
server/   Node + Express + SQLite (sql.js) + Socket.IO; OCR, identify, comparison, dose engine, credits
shared/   Rules shared by both sides
dataset/  Demo data (41 products, 58 medicine summaries, evidence, batch alerts)
docs/     ARCHITECTURE, API, PHASES, DEMO-SCRIPT
tools/    Helpers used to build the dataset and sample pack images
```

## Honest limits

- Demo data only; nothing here is medical advice. Always follow the doctor and the label.
- Kannada and Hindi text are prototype translations: have a native speaker review them. Staff screens and the PDF are English only.
- Photo reading is tested on real photos you shared, sample packs, 30 blurred/tilted/dim copies and 18 foil-strip test photos, not on a large real-world set.
- Gemini vision/explanations are implemented but could not be tested without a key.
