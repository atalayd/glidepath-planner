# Glidepath

Glidepath is a personal finance app that keeps your cards, loans, bills and savings in one place and shows you when you'll be debt-free.

You sign in with Google and add what you owe, earn and spend. Glidepath forecasts the months ahead, warns you before a 0% APR offer runs out, and has an AI assistant that answers questions from your own numbers.

![Dashboard showing cash over the next 60 days and upcoming payments](docs/dashboard.png)

## What you can do

| | |
| --- | --- |
| Track debts | Credit cards, mortgage, car and personal loans, with balances, payments and due dates |
| Beat 0% APR deadlines | See which cards will be paid off in time, and the monthly payment that fixes the ones that won't |
| Plan cash flow | Income, bills and expenses on a calendar, with a warning before an account runs short |
| Follow net worth | Savings, investments and property minus everything you owe, charted over time |
| Try a scenario | Add an extra payment, a big purchase or a new loan and watch the debt-free date move |
| Ask the AI | "What should I pay off first?" or "Summarize my month", answered with your figures and charts |

Enter balances by hand, import a spreadsheet, or connect a bank through Plaid to update them.

| Debts | Forecast | Net worth |
| --- | --- | --- |
| ![Cards and loans](docs/debts.png) | ![Debt payoff forecast](docs/forecast.png) | ![Net worth over time](docs/net-worth.png) |

*All screenshots use made-up data.*

## How it works

```mermaid
flowchart LR
  You[Your balances, bills and income] --> DB[(Your private household)]
  Bank[Bank sync through Plaid, optional] --> DB
  DB --> Engine[Forecast engine]
  Engine --> App[Dashboard, deadlines and scenarios]
  Engine --> AI[AI assistant]
```

When a card is paid off, its monthly payment moves to the card with the next 0% deadline. The forecast engine repeats that month by month until every card is clear.

## Privacy

- Each account gets its own household. Database rules only let its members read or change it.
- Bank access tokens and API keys stay on the server and never reach the browser.
- When you ask the AI a question, a summary of your finances goes to the model you picked through OpenRouter. If you don't use the assistant, nothing is sent.

## Run it yourself

You need Node 20 or later, pnpm, and a Firebase project with Google sign-in and Firestore turned on.

```sh
pnpm install
cp .env.example .env.local   # add your Firebase web app config
pnpm dev                     # http://localhost:3000
```

Run the checks with `pnpm typecheck` and `pnpm test`.

Bank sync and the AI assistant run in Cloud Functions. Deploying them needs Firebase's Blaze plan and three secrets: `PLAID_CLIENT_ID`, `PLAID_SECRET` and `OPENROUTER_API_KEY`.

## Good to know

- Bank sync updates balances. It doesn't import transactions; monthly spending check-ins are loaded from a JSON file.
- The payoff forecast doesn't add card interest. It shows whether a balance clears inside its 0% window.

Built with Next.js, TypeScript, Tailwind CSS, Firebase, Plaid, Recharts and Vitest. The forecast engine is in `src/engine`.
