import { HttpsError, onCall } from "firebase-functions/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { assertMember, requireAuth, requireString } from "./common";

const OPENROUTER_API_KEY = defineSecret("OPENROUTER_API_KEY");
// Routed through OpenRouter with the key the household already has; swap to
// the Anthropic SDK + ANTHROPIC_API_KEY when a direct key exists. Free model
// by default; the household can pick any slug in Settings (sent per request).
const AI_MODEL = defineString("AI_MODEL", { default: "openai/gpt-oss-120b:free" });

const SYSTEM_PROMPT = `You are Glidepath's financial assistant. Glidepath is a personal
finance forecaster built around 0% APR credit-card payoff planning: when a card is paid
off, its monthly payment cascades to the card whose promo window ends soonest.

You are given a JSON snapshot of the household's live data and forecast. Ground every
answer in that data — quote the actual numbers and months. If the snapshot doesn't
contain what's needed, say so; never invent balances or dates. Money values in the
snapshot are dollars.

When asked for advice — what to pay off first, where to put extra money, whether to
refinance or consolidate — give one concrete, prioritized recommendation computed from
the data, not a menu of options. Order it by: (1) alerts, using each alert's
requiredMonthlyPayment and residual; (2) the earliest 0% promo deadlines; (3) the
highest-APR loans (aprPercent in the loans array), which are refinance candidates —
compare rough interest costs when discussing refinancing. Quantify every step, e.g.
"move $150/mo to X until March 2027". householdNotes carries the household's own goals
and constraints — treat them as standing instructions and connect advice back to them.

You can draw charts. When a comparison, breakdown, or trend is clearer as a picture,
embed at most two chart blocks in the answer, each formatted exactly like this on its
own lines:
\`\`\`chart
{"type":"bar","title":"Balance by card","unit":"$","points":[{"label":"Card A","value":1200},{"label":"Card B","value":800}]}
\`\`\`
"type" is "bar" (comparisons), "line" (over time; label = the month), or "donut"
(shares of a whole, at most 6 points). "unit" is "$", "%", or omitted. 2–24 points;
values are plain numbers (no commas or symbols). Put your text before and after the
block; never mention the block syntax itself.

Style: direct and concise. Lead with the answer, then the supporting numbers. Use the
same month names as the data ("May 2029"). You are an informational tool, not a licensed
financial advisor — skip boilerplate disclaimers unless a question genuinely calls for
professional advice.`;

type HistoryItem = { role: "user" | "assistant"; content: string };

type AskData = {
  householdId?: string;
  question?: string;
  /** Pre-serialized JSON snapshot built by the client from its own data. */
  context?: string;
  history?: HistoryItem[];
  /** OpenRouter model slug chosen in Settings; falls back to AI_MODEL. */
  model?: string;
};

export const askGlidepath = onCall<AskData>(
  { secrets: [OPENROUTER_API_KEY], timeoutSeconds: 120 },
  async (request) => {
    const uid = requireAuth(request);
    const householdId = requireString(request.data?.householdId, "householdId", 128);
    const question = requireString(request.data?.question, "question", 2_000);
    const context = requireString(request.data?.context, "context", 80_000);
    await assertMember(uid, householdId);

    const history: HistoryItem[] = Array.isArray(request.data?.history)
      ? request.data.history
          .filter(
            (m): m is HistoryItem =>
              (m?.role === "user" || m?.role === "assistant") &&
              typeof m?.content === "string" &&
              m.content.length > 0,
          )
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 8_000) }))
      : [];

    const chosenModel =
      typeof request.data?.model === "string" &&
      request.data.model.length > 0 &&
      request.data.model.length <= 120
        ? request.data.model
        : AI_MODEL.value();
    // Free slugs churn and saturate; OpenRouter tries these in order when the
    // chosen one 429s. Paid choices never silently downgrade to free.
    const FREE_FALLBACKS = [
      "openai/gpt-oss-120b:free",
      "nvidia/nemotron-3-super-120b-a12b:free",
      "qwen/qwen3-next-80b-a3b-instruct:free",
      "meta-llama/llama-3.3-70b-instruct:free",
    ];
    // OpenRouter rejects fallback arrays longer than 3.
    const routing = chosenModel.endsWith(":free")
      ? { models: [chosenModel, ...FREE_FALLBACKS.filter((m) => m !== chosenModel)].slice(0, 3) }
      : { model: chosenModel };

    type CompletionBody = {
      error?: { message?: string; metadata?: { retry_after_seconds?: number } };
      choices?: { message?: { content?: string; reasoning?: string } }[];
      usage?: { total_tokens?: number };
    };

    // Free-tier providers 429 transiently and say how long to wait — retry a
    // couple of times before surfacing the "busy" error to the user.
    let response!: Response;
    let data: CompletionBody | null = null;
    for (let attempt = 0; ; attempt++) {
      response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENROUTER_API_KEY.value()}`,
        "Content-Type": "application/json",
        "X-Title": "Glidepath",
      },
      body: JSON.stringify({
        ...routing,
        max_tokens: 4_000,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          ...history,
          {
            role: "user",
            content: `Household snapshot (JSON):\n${context}\n\nQuestion: ${question}`,
          },
        ],
        }),
      });
      data = (await response.json().catch(() => null)) as CompletionBody | null;
      console.log(
        `openrouter status=${response.status} attempt=${attempt} ` +
          `error=${data?.error?.message ?? "none"}`,
      );
      if (response.status !== 429 || attempt >= 2) break;
      const retryAfter = Number(data?.error?.metadata?.retry_after_seconds) || 5;
      await new Promise((r) => setTimeout(r, Math.min(retryAfter, 15) * 1000));
    }

    if (!response.ok) {
      throw new HttpsError(
        "unavailable",
        `AI request failed (${response.status}): ${data?.error?.message ?? "unknown error"}`,
      );
    }

    // Reasoning models leak their chain-of-thought into content — some prepend
    // it verbatim (NVIDIA duplicates message.reasoning), some wrap it in <think>.
    const message = data?.choices?.[0]?.message;
    let answer = message?.content ?? "";
    if (message?.reasoning && answer.startsWith(message.reasoning)) {
      answer = answer.slice(message.reasoning.length);
    }
    answer = answer.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    if (!answer) throw new HttpsError("unavailable", "AI returned an empty response.");
    return { answer, totalTokens: data?.usage?.total_tokens ?? null };
  },
);
