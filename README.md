# Glidepath

Glidepath is a personal finance planner for paying off 0% APR credit cards before their promo windows close.

I built it because my budgeting spreadsheet couldn't model one thing: when a card is paid off, its monthly payment is free to go to the next card. Glidepath simulates that month by month and shows which cards will miss their deadline, and the payment that would fix each one.

![Forecast page with sample data](docs/forecast.png)

*Sample data.*

## What it does

- Draws each card as a bar from today to its projected payoff, with the 0% deadline marked. A card that won't make it shows the monthly payment it needs.
- Forecasts every month in a table and tracks freed payments as they move between cards. The table exports to CSV.
- Compares payoff strategies and extra payments, and lets you add planned purchases, new cards and loans to see their effect.
- Lists upcoming bills and paydays per account, and suggests transfers when an account would run short.
- Tracks net worth, with optional balance sync through Plaid.
- Answers questions about your own numbers through an optional OpenRouter model.

## How it works

The forecast engine in `src/engine` is plain TypeScript with no React or Firebase imports. It stores money as integer cents, uses absolute months, and never reads the clock, so the same input always gives the same forecast. Most of the test suite covers the engine and the helpers around it.

The app is a static Next.js export. Firebase handles Google sign-in and Firestore stores the data. The rules in `firestore.rules` limit each household to its members. Plaid and OpenRouter calls run in Cloud Functions, so their keys and the bank access tokens never reach the browser.

| Path | Contents |
| --- | --- |
| `src/engine` | Payoff simulation and payment schedule |
| `src/lib` | Data schemas, mapping to the engine, transfer planning |
| `src/app`, `src/components` | Pages and UI |
| `functions` | Plaid sync and the AI endpoint |

## Run it

You need Node 20 or later, pnpm, and a Firebase project with Google sign-in and Firestore enabled.

```sh
pnpm install
cp .env.example .env.local   # fill in your Firebase web app config
pnpm dev                     # http://localhost:3000
```

```sh
pnpm typecheck
pnpm test
pnpm build                   # static export to out/
```

Plaid and the AI assistant need the functions deployed, which requires Firebase's Blaze plan and three secrets: `PLAID_CLIENT_ID`, `PLAID_SECRET` and `OPENROUTER_API_KEY`.

## Importing a workbook

The import page reads the first sheet of an `.xlsx` file in the browser. Row 1 is a header, and each table ends at a row that starts with "Total".

- Columns A to H: card, balance, 0% months left, limit, owner, paid from, due day, payment
- Columns J to M: bill, paid from, due day, amount

## Limitations

- Card interest is not simulated. The engine tells you whether a balance clears inside its 0% window and how much is left if it doesn't.
- Plaid doesn't report promo end dates, so you enter those yourself.

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Recharts, Firebase, Plaid, Vitest
