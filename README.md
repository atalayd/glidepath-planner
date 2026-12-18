# Glidepath

Glidepath helps a household answer two questions. Will the checking account cover the next round of bills? Will each credit card be paid off before its 0% offer ends?

![Sample checking balance over 60 days, a suggested transfer and upcoming payments](docs/dashboard.png)

## Try the demo

Use Node.js 22 or 24 and pnpm 10.33.2. From a fresh checkout, run these commands in the project folder.

```sh
pnpm install --frozen-lockfile
```

Create a file named `.env.local` next to `package.json` with this one line.

```dotenv
NEXT_PUBLIC_DEMO=true
```

Run `pnpm dev` and open [localhost:3000](http://localhost:3000). The demo starts with a fictional household. Changes last until you reload the tab. Bank sync, Google sign-in and the assistant are off.

1. On Dashboard, switch between 30, 60 and 90 days. Filter upcoming payments by account to see which one needs cash.
2. Open Debts and find the card projected to miss its deadline. Change its payment or move it up the payoff order.
3. In Forecast, raise the monthly payment with the slider. Compare the payoff date and missed deadlines, then reset or save the plan. The Table view exports a CSV.
4. In Plan, switch a future payment on and off. In Net Worth, edit an account balance to see how it affects today's total.

| Debts | Forecast | Net worth |
| --- | --- | --- |
| ![Card balances and promo deadlines](docs/debts.png) | ![Card payoff projection and scenario controls](docs/forecast.png) | ![Assets, liabilities and daily snapshots](docs/net-worth.png) |

## How it works

```mermaid
flowchart TD
  Demo["Sample household in memory"] --> Inputs["Balances, bills, income and plans"]
  Bank["Optional Plaid sync"] --> Functions["Cloud Functions"]
  Functions --> Data[("Household in Firestore")]
  Data --> Inputs
  Inputs --> Daily["Daily cash schedule"]
  Inputs --> Monthly["Monthly card forecast"]
  Daily --> Dashboard["Dashboard"]
  Monthly --> Dashboard
  Monthly --> Plan["Scenarios and payoff table"]
  Inputs --> Worth["Net worth history"]
```

The TypeScript engine in [src/engine](src/engine) works in integer cents. The daily schedule follows money in and out of each account. The monthly forecast applies scheduled card payments, then directs spare cash to the next promotional balance due. It checks the order again as each balance clears. You can also set your own priority.

## Bring your own data

For a household that persists, use a Firebase project with a registered web app, Google sign-in and a Firestore database. Allow `localhost` in Authentication's authorized domains. Apply the included [database rules](firestore.rules) to that project before entering data. They restrict household records to members.

Replace the demo file with a copy of [.env.example](.env.example), keep `NEXT_PUBLIC_DEMO=false` and fill in the six Firebase web configuration fields. Restart the development server, sign in and add accounts, debts, income and expenses.

- Settings → Import from Excel shows the required first-sheet columns and a preview. Import appends rows, so a second import creates duplicates.
- Check-ins accepts a monthly JSON report. Try [sample-checkin.json](docs/sample-checkin.json) in the demo. Confirming an import replaces the report for that month.
- Optional bank sync and AI require separately deployed Firebase Cloud Functions on the Blaze plan. Use Node 22 for the functions and set `PLAID_CLIENT_ID`, `PLAID_SECRET` and `OPENROUTER_API_KEY` as server secrets. Plaid defaults to sandbox. Keep these values out of browser configuration.

## Checks

Stop the development server before building. The production build exports static files to `out/` for a host that supports clean URLs. The included Firebase Hosting configuration does this.

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

To check the optional functions, run `npm --prefix functions ci` and `npm --prefix functions run build` from the project root.

## Good to know

- The payoff date covers cards. Loan payments affect cash flow, and the card projection excludes interest. Check actual promo terms and minimum payments on each statement.
- Net worth uses active assets and liabilities. Avoid entering a manual debt again as a separate liability account. Opening Net Worth records the day's snapshot.
- Plaid refreshes balances. Spending reports come from the JSON you import. Bank access tokens stay on the server.
- Asking a question sends recent chat history, household notes and a financial summary, including names and balances, through OpenRouter. Free models can fall back to another free model. Paid models can incur charges. Review the figures before acting on an answer.
