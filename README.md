<h1><img src="icon.svg" width="34" alt=""> Savey</h1>

**Your bank ghosted you on ₹2,340. Savey found it.**

Savey compares your bank statement with your spending log and finds the small UPI payments you forgot. You say what each one was, and it works out what you can safely spend today.

**[Open the app](https://savey-tawny.vercel.app)**. It starts with sample data, so there is nothing to sign up for or upload. Built for the Save More Money track of the Sarvam year-end hackathon.

<p>
  <img src="docs/missing.png" width="24%" alt="Missing screen: 23 small payments shown as chat bubbles, 9 of them named, with a question about a ₹60 auto ride">
  <img src="docs/today.png" width="24%" alt="Today screen: ₹566 safe to spend today, with weekly and monthly limits">
  <img src="docs/spends.png" width="24%" alt="Spends screen: ₹8,604 logged against ₹11,693 really spent, with the gap shaded orange">
  <img src="docs/goal.png" width="24%" alt="Goal screen: ₹4,000 of ₹24,000 saved for a Goa trip, with a slider showing how much sooner you could finish">
</p>

## Why now

From 1 January 2027, SMS alerts are optional for payments of ₹500 or less, and [HDFC, ICICI and Axis are among the banks stopping them](https://www.facebook.com/ndtv/videos/from-january-2027-several-major-banks-will-stop-sending-sms-alerts-for-upi-trans/3556238661203758/).

For many people, that text was the only record of a ₹20 chai or a ₹60 auto. One payment is easy to forget. In our sample month, 23 of them add up to ₹2,340.

## Try it in a minute

1. Open **[savey-tawny.vercel.app](https://savey-tawny.vercel.app)** and tap **Missing**. Each dashed bubble is a text the bank never sent.
2. Tap **Chai**. All five payments to that tea stall are named at once.
3. Tap the mic button and type `chai bees, auto saath`. You get two spends: chai ₹20 and auto ₹60.
4. Open **Goal** and drag the slider to see how much sooner spending less gets you there.

## How it works

1. **Log.** Say or type a spend, in English, Hindi or a mix.
2. **Find.** Add a bank statement. Savey lists every payment that isn't in your log.
3. **Explain.** Answer once for every payment to the same shop, or mark one you don't recognise so you can check it with your bank.
4. **Act.** See what is safe to spend today, where the money went, and what the gaps cost your goal.

```mermaid
flowchart TD
  V[Voice clip] --> D["/api/log"] --> S[Sarvam Dictate] --> G4[Gemma 4: add, edit, delete, undo]
  G4 --> L[Your log]
  T[Typed spend] --> L
  C[Bank statement CSV] --> M[Matching in the browser]
  L --> M
  M --> G[Missing payments]
  G --> A[Safe to spend, chart, goal]
```

**No AI does the maths.** Matching and totals are ordinary code in [`core.js`](core.js). A statement row matches a log entry with the same amount on the same day, then within one day either side, and each entry can match only once. Bills and money coming in are left out. The ₹2,340 was also added up by hand, and a test checks it.

## Sarvam products

| Product | Job in Savey | Status |
|---|---|---|
| **Dictate** | Turns speech into text | In the code: [`lib/savey.js`](lib/savey.js) |
| **Gemma 4** | Reads the text as spends to add, change or delete, with dates, corrections, a category and the app used | In the code: [`lib/prompt`](lib/prompt/index.js) |
| **Document AI** | Reads PDF statements | Next. The app accepts CSV for now |
| **Bulbul** | Reads the daily summary aloud | Next. The app uses the device's own voice for now |
| **Mayura** | Translates the summary | Next. English and ten Indian languages use fixed sentences for now |

## Privacy

- Your log and CSV statements stay in your browser. There is no account and no database.
- Voice clips go to Sarvam through a server function, so the server's API key never reaches the browser. Visitors using that shared key are limited to about 20 clips every 10 minutes.
- A visitor can add their own Sarvam key in Settings. It stays in their browser, goes with each voice clip, and is never stored or logged by the server.
- The sample statement and everyone in it are made up.
- The share picture never shows shop names, and hides amounts unless you turn them on.

## Run it yourself

You need Node 18 or later. There is nothing to install or build.

```bash
git clone https://github.com/subitshekhar/savey.git
cd savey
npm start   # http://localhost:4173
npm test
```

For voice, put `SARVAM_API_KEY=your-key` in a `.env` file (Git ignores it) before `npm start`. On Vercel, add it as an environment variable to give every visitor voice, or leave it out and let people add their own key in Settings.

<details>
<summary>Files and server functions</summary>

| File | Job |
|---|---|
| `core.js` | Statement parsing, matching, totals, safe to spend, goal dates |
| `app.js`, `style.css`, `index.html` | The screens |
| `api/log.js`, `lib/` | Voice server: speech to text, then add, edit, delete or undo |
| `dev.js` | Runs the app and voice server on your computer |
| `categories.js` | The categories, subcategories and shopping apps, and the keywords for typed spends |
| `changes.js` | Finds and changes the spends you describe |
| `guess.js` | Guesses a payment from its time and place |
| `languages.js` | The summary sentence in 11 languages |
| `share.js` | Draws the share picture |
| `sw.js`, `manifest.webmanifest` | Install and offline use |
| `sample.js`, `sample-statement.csv` | Made-up sample data |

The app already calls two functions that are not written yet, and falls back when they are missing:

| Call | Send | Return |
|---|---|---|
| `POST /api/extract` | PDF | `{ rows: [{ date, time, payee, debit, credit }] }` |
| `POST /api/speak` | `{ text, language }` | audio |

</details>

---

An independent hackathon project. The colours are inspired by [sarvam.ai](https://www.sarvam.ai); no Sarvam logos, artwork or fonts are used.
