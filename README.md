# Savey web app

Finds the small UPI spends your bank no longer has to text you about. An installable web app in plain HTML, CSS and JavaScript, with no build step. Screens: `#today`, `#missing`, `#spends`, `#goal`, `#settings`.

- `npm start` serves it at http://localhost:4173
- `npm test` checks the money logic, including the hand-checked ₹2,340 sample gap

Live at https://savey-tawny.vercel.app. Every push to `main` deploys there. Voice needs `SARVAM_API_KEY` set in the Vercel project.

## Files

| File | Job |
|---|---|
| `core.js` | Statement parsing, matching, totals, safe to spend, goal dates. No network. |
| `app.js` | The page |
| `sw.js`, `manifest.webmanifest`, `icon-*.png` | Install and offline use |
| `api/dictate.js` | Unchanged from the live app: voice to Sarvam Dictate. Needs `SARVAM_API_KEY` in Vercel |
| `guess.js` | Unchanged from the live app: guesses a payment from time and place |
| `languages.js` | Fixed summary line in English and ten Indian languages |
| `share.js` | Draws the share picture |
| `sample.js`, `sample-statement.csv` | Made-up demo data |

## Server functions the page calls

| Call | Send | Return | Sarvam product | If missing |
|---|---|---|---|---|
| `POST /api/dictate` | audio | `{ heard, amount, item }` or `{ heard, items: [{ item, amount, category }] }` | Dictate, Saaras | Asks the user to type |
| `POST /api/extract` | PDF | `{ rows: [{ date, time, payee, debit, credit }] }` | Document AI | Asks for a CSV |
| `POST /api/speak` | `{ text, language }` | audio | Bulbul | Uses the device's voice |

Send errors as `{ error: "text for the user" }`. `/api/dictate` is in this repo; the other two need writing.
Categories are guessed from keywords in `core.js` (Prism's job) and summaries use fixed sentences (Mayura's job).

Colours were read from sarvam.ai on 25 December 2026. Savey uses none of Sarvam's logos, artwork or fonts.
