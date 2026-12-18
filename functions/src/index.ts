import { setGlobalOptions } from "firebase-functions";
import * as logger from "firebase-functions/logger";
import { defineSecret, defineString } from "firebase-functions/params";
import { onCall, onRequest } from "firebase-functions/https";
import { Configuration, CountryCode, PlaidApi, PlaidEnvironments, Products } from "plaid";
import { assertMember, db, requireAuth, requireString } from "./common";
import { syncPlaidItem, type PlaidItem } from "./sync";

setGlobalOptions({ region: "us-central1" });

export { askGlidepath } from "./ai";

const PLAID_CLIENT_ID = defineSecret("PLAID_CLIENT_ID");
const PLAID_SECRET = defineSecret("PLAID_SECRET");
const PLAID_ENV = defineString("PLAID_ENV", { default: "sandbox" });

const plaidSecrets = [PLAID_CLIENT_ID, PLAID_SECRET];

function plaidClient(): PlaidApi {
  // PlaidEnvironments is an index-signature type, so noUncheckedIndexedAccess
  // makes lookups optional; the sandbox URL fallback never actually fires.
  const basePath =
    (PLAID_ENV.value() === "production"
      ? PlaidEnvironments["production"]
      : PlaidEnvironments["sandbox"]) ?? "https://sandbox.plaid.com";
  return new PlaidApi(
    new Configuration({
      basePath,
      baseOptions: {
        headers: {
          "PLAID-CLIENT-ID": PLAID_CLIENT_ID.value(),
          "PLAID-SECRET": PLAID_SECRET.value(),
        },
      },
    }),
  );
}

type CreateLinkTokenData = { householdId?: string };

export const createLinkToken = onCall<CreateLinkTokenData>(
  { secrets: plaidSecrets },
  async (request) => {
    const uid = requireAuth(request);
    const householdId = requireString(request.data?.householdId, "householdId");
    await assertMember(uid, householdId);

    const res = await plaidClient().linkTokenCreate({
      user: { client_user_id: uid },
      client_name: "Glidepath",
      products: [Products.Liabilities, Products.Transactions],
      country_codes: [CountryCode.Us],
      language: "en",
      transactions: { days_requested: 90 },
    });
    return { linkToken: res.data.link_token };
  },
);

type ExchangePublicTokenData = {
  householdId?: string;
  publicToken?: string;
  /** Plaid Link onSuccess metadata, forwarded by the client. */
  metadata?: { institution?: { name?: string | null } | null } | null;
};

export const exchangePublicToken = onCall<ExchangePublicTokenData>(
  { secrets: plaidSecrets },
  async (request) => {
    const uid = requireAuth(request);
    const householdId = requireString(request.data?.householdId, "householdId");
    const publicToken = requireString(request.data?.publicToken, "publicToken");
    await assertMember(uid, householdId);

    const plaid = plaidClient();
    const exchange = await plaid.itemPublicTokenExchange({ public_token: publicToken });
    const item: PlaidItem = {
      accessToken: exchange.data.access_token,
      itemId: exchange.data.item_id,
      householdId,
    };

    // Top-level collection: household security rules never match it, so the
    // access token is unreadable from any client; only the Admin SDK sees it.
    await db.doc(`plaidItems/${item.itemId}`).set({
      ...item,
      institutionName: request.data?.metadata?.institution?.name ?? null,
      createdAt: Date.now(),
    });

    const counts = await syncPlaidItem(db, plaid, item);
    return { itemId: item.itemId, accounts: counts.accounts };
  },
);

type SyncItemData = { householdId?: string };

export const syncItem = onCall<SyncItemData>({ secrets: plaidSecrets }, async (request) => {
  const uid = requireAuth(request);
  const householdId = requireString(request.data?.householdId, "householdId");
  await assertMember(uid, householdId);

  const items = await db.collection("plaidItems").where("householdId", "==", householdId).get();
  const plaid = plaidClient();
  let accounts = 0;
  let debtsUpdated = 0;
  for (const doc of items.docs) {
    const counts = await syncPlaidItem(db, plaid, doc.data() as PlaidItem);
    accounts += counts.accounts;
    debtsUpdated += counts.debtsUpdated;
  }
  return { items: items.size, accounts, debtsUpdated };
});

/** Phase C will route TRANSACTIONS webhooks into a sync; for now just ack. */
export const plaidWebhook = onRequest((req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  logger.info("plaid webhook", {
    webhookType: body["webhook_type"],
    webhookCode: body["webhook_code"],
    itemId: body["item_id"],
  });
  res.status(200).send("ok");
});
