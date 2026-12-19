# Glidepath

Glidepath is a budget planner for a household paying down credit cards on 0% offers. It forecasts the checking balance day by day and every card month by month, so you see a bill that would overdraw checking, or a card that would miss its 0% deadline, months ahead.

![Dashboard with the checking balance over the next 60 days, a suggested transfer and upcoming payments](docs/dashboard.png)

## What you can do

- See the checking balance for the next 30, 60 or 90 days, with each bill and paycheck on the day it lands and a suggested transfer when an account runs short.
- Track each card's 0% end date and the monthly payment that clears it in time.
- Move the extra payment slider or reorder the cards and watch the payoff date change.
- Try a purchase, a new card or a loan on the Plan page before you commit to it.
- Go through a month of spending in Check-ins, sorted into needed, one-off and could cut.
- Follow net worth over time.
- Import cards and expenses from an Excel sheet. [sample-budget.xlsx](public/sample-budget.xlsx) shows the layout it reads.
- Ask the assistant about the plan. It answers with figures and small charts.

## Try it in two minutes

You need Node.js 22 or 24 and pnpm 10.

```sh
git clone https://github.com/atalayd/glidepath-planner.git
cd glidepath-planner
pnpm install
pnpm dev
```

Open [localhost:3000](http://localhost:3000). Without Firebase settings the app opens a made-up "Sample household" and every page works on it. Your edits last until you reload the tab.

Things to try:

1. On Forecast, drag "Extra toward debt" to the right. The payoff date counts down to its new month and the chart redraws. Save it as the plan or reset it.
2. On Debts, the Moving card is in red because its payment leaves a balance when the 0% rate ends. Open it, change the payment to $450 and save. The warning turns into "on track".
3. Open Ask Glidepath and pick a question. The demo has no AI key, so it answers four set questions with arithmetic on the sample forecast.
4. On Check-ins, tap a slice of the donut to filter last month's purchases.
5. In Settings, give an owner a different color, then scroll down the Dashboard to the glidepath chart.

Bank sync and Google sign-in are off in the demo. The Connect bank button on Net Worth explains what bank sync needs.

| Debts | Forecast | Net worth |
| --- | --- | --- |
| ![Payoff order and each card's 0% end date](docs/debts.png) | ![Payoff date, card balances chart and scenario controls](docs/forecast.png) | ![Assets, liabilities and net worth over time](docs/net-worth.png) |

## How it works

```mermaid
flowchart LR
  Data["Household data<br/>Firestore, or in memory for the demo"] --> Engine["Engine<br/>src/engine"]
  Engine --> Daily["Daily cash schedule"]
  Engine --> Monthly["Monthly card forecast"]
  Daily --> Pages["Next.js pages"]
  Monthly --> Pages
  Plaid["Plaid"] --> Functions["Cloud Functions"]
  Functions --> Data
  Pages -- "questions" --> Functions
```

The engine is plain TypeScript and counts in integer cents. The daily schedule follows money in and out of each account. The monthly forecast makes each card's scheduled payment, then sends spare cash to the card whose 0% rate ends first and checks the order again each time a card is paid off. You can set your own order instead. `pnpm build` writes static files to `out/`. The host needs clean URLs (`/debts` serving `debts.html`), which the included Firebase Hosting config turns on.

## Connect real services (optional)

To keep a household between visits:

1. Create a Firebase project with a web app, Google sign-in and a Firestore database. Add `localhost` to the authorized domains under Authentication.
2. Deploy [firestore.rules](firestore.rules). A signed-in user can only read and write households they belong to.
3. Copy [.env.example](.env.example) to `.env.local`, fill in the six `NEXT_PUBLIC_FIREBASE_*` values and restart `pnpm dev`. Set `NEXT_PUBLIC_DEMO=true` if you want the sample household even with Firebase configured.

Bank sync and the assistant run as Cloud Functions in [functions](functions), which need Node 22 and the Blaze plan. Store `PLAID_CLIENT_ID`, `PLAID_SECRET` and `OPENROUTER_API_KEY` with `firebase functions:secrets:set`, which puts them in Cloud Secret Manager for the functions to read. Plaid runs against its sandbox unless you set `PLAID_ENV`, and the assistant uses a free OpenRouter model unless you set `AI_MODEL`.

To run the checks:

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
npm --prefix functions ci
npm --prefix functions run build
```

On Node 24 the functions install warns that it expects Node 22, the version Cloud Functions runs. The install and the build still finish. It also prints two deprecation notices and 7 moderate audit findings, all from packages that firebase-admin 13 pulls in (uuid 9 and node-domexception). npm's fix for the audit findings is firebase-admin 14, a major upgrade this repo hasn't made yet.

## Good to know

- The payoff date covers cards only. Loan payments count in cash flow, and the card forecast charges no interest, so check the real promo terms on each statement.
- Net worth counts your accounts plus the debts already in your plan, so don't enter a card a second time as a liability account. Opening Net Worth saves that day's snapshot.
- Spending reviews come from a JSON file you import, in the format of [sample-checkin.json](docs/sample-checkin.json). Plaid only refreshes balances.
- The Excel import adds rows, so importing the same sheet twice creates duplicates.
- A question to the assistant sends recent chat, household notes and a summary with names and balances to OpenRouter. Free models can hand off to another free model, and paid models cost money.

## Licence

MIT. See [LICENSE](LICENSE).
