// Proves the Plaid credentials and product access work end-to-end against the
// SANDBOX environment, without deploying anything. Prints no secret values.
// Usage: node scripts/plaid-sandbox-check.mjs   (from the repo root)
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(new URL("../functions/package.json", import.meta.url));
const { Configuration, PlaidApi, PlaidEnvironments, Products, CountryCode, SandboxItemFireWebhookRequestWebhookCodeEnum } =
  require("plaid");

const env = Object.fromEntries(
  readFileSync(new URL("../.env", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => line.includes("=") && !line.startsWith("#"))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
    }),
);

const clientId = env.PLAID_CLIENT_ID;
const secret = env.PLAID_SECRET_SANDBOX;
if (!clientId || !secret) {
  console.error("PLAID_CLIENT_ID / PLAID_SECRET_SANDBOX missing from .env");
  process.exit(1);
}

const plaid = new PlaidApi(
  new Configuration({
    basePath: PlaidEnvironments["sandbox"],
    baseOptions: {
      headers: { "PLAID-CLIENT-ID": clientId, "PLAID-SECRET": secret },
    },
  }),
);

const trunc = (s) => `${s.slice(0, 14)}…`;

// Never let an AxiosError escape — its dump would include the auth headers.
const call = async (label, fn) => {
  try {
    return await fn();
  } catch (err) {
    const plaidError = err?.response?.data ?? { message: err?.message ?? "unknown" };
    console.error(`${label} FAILED:`, JSON.stringify(plaidError, null, 2));
    process.exit(1);
  }
};

const link = await call("linkTokenCreate", () =>
  plaid.linkTokenCreate({
    user: { client_user_id: "sandbox-check" },
    client_name: "Glidepath",
    products: [Products.Liabilities, Products.Transactions],
    country_codes: [CountryCode.Us],
    language: "en",
  }),
);
console.log("linkTokenCreate      OK", trunc(link.data.link_token));

const publicToken = await call("sandboxPublicTokenCreate", () =>
  plaid.sandboxPublicTokenCreate({
    institution_id: "ins_109508", // First Platypus Bank (sandbox)
    initial_products: [Products.Liabilities, Products.Transactions],
  }),
);
console.log("sandbox publicToken  OK", trunc(publicToken.data.public_token));

const exchange = await call("itemPublicTokenExchange", () =>
  plaid.itemPublicTokenExchange({ public_token: publicToken.data.public_token }),
);
console.log("token exchange       OK item", trunc(exchange.data.item_id));

const balances = await call("accountsBalanceGet", () =>
  plaid.accountsBalanceGet({ access_token: exchange.data.access_token }),
);
console.log(`accountsBalanceGet   OK ${balances.data.accounts.length} accounts:`);
for (const a of balances.data.accounts) {
  console.log(`  - ${a.name} (${a.type}/${a.subtype ?? "?"})`);
}
void SandboxItemFireWebhookRequestWebhookCodeEnum;
console.log("\nPlaid sandbox check passed — credentials and product access verified.");
