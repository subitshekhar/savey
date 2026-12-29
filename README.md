<h1><img src="icon.svg" width="34" alt=""> Savey</h1>

**Your bank ghosted you on ₹2,340. Savey found it.**

Savey compares your bank statement with your spending log and finds the small UPI payments you forgot. You say what each one was, and it works out what you can safely spend today and how you are doing this month.

**[Open the app](https://savey-tawny.vercel.app)**. It starts with sample data, so there is nothing to sign up for or upload. Built for the Save More Money track of the Sarvam year-end hackathon.

**Demo video (1:24)**

https://github.com/user-attachments/assets/ca8e852a-ce9a-4cfa-9044-e8b9f5a20eb8



**[Watch someone new to Savey use it](https://drive.google.com/file/d/1zFRGTm5JfMwbLzwAPRf2iw_SAap4A3FG/view?usp=sharing)**


A closer look at Savey: missing payments, today's budget, spending insights and your savings goal.


<p>
  <img src="docs/missing.png" width="24%" alt="Missing screen: 23 small payments shown as chat bubbles, with a question about a ₹20 payment to a tea stall">
  <img src="docs/today.png" width="24%" alt="Today screen: ₹566 safe to spend today in green, with weekly and monthly limits">
  <img src="docs/spends.png" width="24%" alt="Spends screen: three score rings (within limit 64, tracked 74, goal safe 100) above a ring chart of categories">
  <img src="docs/goal.png" width="24%" alt="Goal screen: ₹4,000 of ₹24,000 saved for a Goa trip, with a slider showing how much sooner you could finish">
</p>

## Why now

From 1 January 2027, SMS alerts are optional for payments of ₹500 or less, and [HDFC, ICICI and Axis are among the banks stopping them](https://www.facebook.com/ndtv/videos/from-january-2027-several-major-banks-will-stop-sending-sms-alerts-for-upi-trans/3556238661203758/).

For many people, that text was the only record of a ₹20 chai or a ₹60 auto. One payment is easy to forget. In our sample month, 23 of them add up to ₹2,340.

## Features

| Where | What you can do |
|---|---|
| **Today** | See what is safe to spend today, what you have saved this month, and your week, month and goal limits |
| **Three rings** | Check days within limit, how much spending is tracked and whether the goal is on pace; tap a ring for detail |
| **Ask Savey** | Chat with your own numbers: month check-up, buy or skip, what-if and advice |
| **Add a spend** | Say or type it in English or any of the 22 Indian languages; add, change, delete or undo |
| **Missing** | Add a PDF, photo or CSV statement, find payments you didn't log, and name them shop by shop |
| **Spends** | See where the money goes, which weekdays cost most and which apps you pay |
| **Goal** | Set a saving goal, with or without a date, and see how spending less brings it closer |
| **Share** | Make a picture of your missing payments, without shop names |
| **Settings** | Change the limit, add your API key, try sample data, download or delete your data, install the app |

It works as an installable web app. In sample mode, **Pretend you just paid** shows how Savey guesses a payment from its time and place.

## Ask Savey

The card under your limits on Today opens a chat.

- **Four one-tap starts:** My month, Can I buy?, Cut spends and My goal.
- **My month:** how healthy it is, your chance of staying within the limit, what to cut and a button for the next step.
- **Can I buy?** Buy, wait or skip, with the odds.
- **What if:** ask "What if I spend 2,000 today?" and see today, the month and your goal before and after, and how many days later you would finish.
- **Follow-ups:** tap **Why?** or keep asking; the amount you were discussing is remembered.
- **Voice:** ask by mic, and have any answer read aloud.

The browser does the sums ([`facts.js`](facts.js)). The models judge and explain them, and can be wrong. This is not financial advice.

## Try it in a minute

1. Open **[savey-tawny.vercel.app](https://savey-tawny.vercel.app)** and tap **Missing**. It shows what left your bank, how much of it you logged, and who got the rest.
2. Tap **Chai**. All five payments to that tea stall are named at once.
3. Add your own [Sarvam API key](https://dashboard.sarvam.ai) when asked, then tap the mic button and type `chai bees, auto saath`. You get two spends: chai ₹20 and auto ₹60.
4. Open **Goal** and drag the slider to see how much sooner spending less gets you there.

## How it works

1. **Log.** Say or type a spend, in English or any of the 22 Indian languages.
2. **Find.** Add a bank statement. Savey lists every payment that isn't in your log.
3. **Explain.** Answer once for every payment to the same shop, or mark one you don't recognise so you can check it with your bank.
4. **Act.** See what is safe to spend today, where the money went, and what the gaps cost your goal. The number on Today is green while you have money left, and coral with a minus sign once you overspend.

## The three rings

The Today screen shows three scores out of 100 for the current month. A fuller ring is always better, and each says Good (75 and up), Watch (50 to 74) or Low. Tap one for the detail behind it.

| Ring | What it answers | Tap to see |
|---|---|---|
| **Within limit** | On how many days did you stay under your daily amount? | A calendar of the month, with what you bought on any day |
| **Tracked** | How much of your spending do you know the purpose of? | The biggest untracked payments, ready to name |
| **Goal** | Are you saving fast enough for your goal? | What you have saved and what to do next |

You set one number, a monthly spending limit. Its share for a day is the daily limit used on every screen. What a day leaves unspent counts as saved and fills your goal; overspending takes it back. Days with nothing logged count as fully saved. Under the rings, Today shows bars for the week, the month and your saving goal. A goal needs only an amount; a name and a date are optional. It can be bigger than a month’s limit, because savings carry over, and the app shows about how many days are left at your average pace of the last 30 days.

The Goal screen has one ring showing what you have saved of the goal, with the same colour as the goal ring on Today. Under it are the time left, the month you’ll finish and what you save a week, and a slider shows how spending less would change them. A goal with a date shows that date beside an estimate of when you’ll get there, and how much less to spend a day to make it.

The Spends screen has three pictures that show **where it goes** (by category), **when you spend** (by weekday) and **which apps** you buy on. Pick a category, or switch between the last 7 days and this month.

```mermaid
flowchart TD
  V[Voice clip] --> D["/api/log"] --> S[Sarvam Dictate] --> G4[Gemma 4: add, edit, delete, undo]
  G4 --> L[Your log]
  T[Typed spend] --> L
  L --> F[Sums in the browser] --> Q["/api/insight"] --> R[Sarvam Prism and 105B: Ask Savey]
  P[PDF or photo statement] --> E["/api/extract"] --> DA[Sarvam Document AI] --> M
  C[Bank statement CSV] --> M[Matching in the browser]
  L --> M
  M --> G[Missing payments]
  G --> A[Safe to spend, scores, goal]
```

**No AI does the maths.** Matching and totals are ordinary code in [`core.js`](core.js), and the scores are in [`insights.js`](insights.js). A statement row matches a log entry with the same amount on the same day, then within one day either side, and each entry can match only once. Bills and money coming in are left out. The ₹2,340 was also added up by hand, and a test checks it.

## Languages

English and all 22 scheduled Indian languages. Pick one in Ask Savey or Add a spend, or leave it on Auto.

| What | Languages | How |
|---|---|---|
| Speak a spend or a question | All | Sarvam Dictate |
| Type a spend | All | English by rules in the browser; other scripts by Gemma 4 |
| Ask Savey answers | All | Sarvam 105B answers in English, Sarvam Translate turns it into your language (Hindi typed in Hindi goes straight to 105B) |
| Read aloud | English, Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil, Telugu | Bulbul has no voice for the rest |

Screen labels, buttons and the verdict cards are in English. In Auto, a language can be mistaken for a close one (Dogri or Sindhi for Hindi), so pick it from the list.

## Sarvam products

| Product | Job in Savey | Status |
|---|---|---|
| **Dictate** | Turns speech into text | In the code: [`lib/savey.js`](lib/savey.js) |
| **Gemma 4** | Reads the text as spends to add, change or delete, with dates, corrections, a category and the app used | In the code: [`lib/prompt`](lib/prompt/index.js) |
| **Prism** | Makes the calls: month health, what to cut, what to do next, whether to buy | In the code: [`lib/insight.js`](lib/insight.js) |
| **Sarvam 105B** | Explains them and answers questions | In the code: [`lib/insight.js`](lib/insight.js) |
| **Bulbul** | Reads an answer aloud | In the code: [`lib/insight.js`](lib/insight.js) |
| **Document AI** | Reads PDF and photo statements (Extract) | In the code: [`lib/extract.js`](lib/extract.js). Tested on made-up statements only |

## Privacy

- Your log and CSV statements stay in your browser. There is no account and no database.
- When you use Ask Savey, your totals, goal, chat and a few payee names go to Sarvam.
- A spend typed in a non-Latin script goes to Sarvam to be read, if you have added a key.
- PDF and photo statements go to Sarvam through a server function. Sarvam keeps files for about 8 days. Password-protected PDFs need an unlocked copy.
- Voice clips go to Sarvam through a server function, so the server's API key never reaches the browser. Visitors using that shared key are limited to about 20 clips every 10 minutes.
- The app asks each visitor for their own Sarvam key on the first visit, and the mic needs it. They can also add it later in Settings. It stays in their browser, goes with each voice clip or statement, and is never stored or logged by the server.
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

For voice and Ask Savey, put `SARVAM_API_KEY=your-key` in a `.env` file (Git ignores it) before `npm start`. On Vercel, add it as an environment variable to give every visitor voice, or leave it out and let people add their own key in Settings.

<details>
<summary>Files and server functions</summary>

| File | Job |
|---|---|
| `core.js` | Statement parsing, matching, totals, safe to spend, goal dates |
| `app.js`, `style.css`, `index.html` | The screens |
| `api/log.js`, `lib/` | Voice server: speech to text, then add, edit, delete or undo |
| `dev.js` | Runs the app and voice server on your computer |
| `statement.js` | Cleans UPI narrations and checks each row against the running balance |
| `api/extract.js`, `lib/extract.js` | Sends a PDF or photo to Sarvam and collects the rows |
| `facts.js` | The numbers Ask Savey sends, including what a spend would change |
| `api/insight.js`, `lib/insight.js` | Ask Savey: decisions, chat and read-aloud |
| `lib/limit.js` | Per-visitor limits on the shared key |
| `languages.js` | The 22 languages and which of them can be read aloud |
| `categories.js` | The categories, subcategories and shopping apps, and the keywords for typed spends |
| `insights.js` | The sums behind the three rings on Today and the three pictures on Spends |
| `changes.js` | Finds and changes the spends you describe |
| `guess.js` | Guesses a payment from its time and place |
| `share.js` | Draws the share picture |
| `sw.js`, `manifest.webmanifest` | Install and offline use |
| `sample.js`, `sample-statement.csv` | Made-up sample data |

</details>

