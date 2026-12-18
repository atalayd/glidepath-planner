"use client";

import { httpsCallable } from "firebase/functions";
import { Send, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { useAppData } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { AiChart, parseChartSpec } from "@/components/ai/ai-chart";
import { useForecast } from "@/hooks/useForecast";
import { buildAiContext } from "@/lib/ai-context";
import { functions } from "@/lib/firebase";
import { cn } from "@/lib/utils";

const askGlidepath = httpsCallable<
  {
    householdId: string;
    question: string;
    context: string;
    history: ChatMessage[];
    model?: string;
  },
  { answer: string }
>(functions, "askGlidepath", { timeout: 120_000 });

type ChatMessage = { role: "user" | "assistant"; content: string };

/** Minimal renderer for the markdown models actually emit: **bold** only. */
function renderAnswer(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

/** Answer text interleaved with any ```chart blocks the model embedded. */
function AnswerBlocks({ text }: { text: string }) {
  const parts = text.split(/```chart\s*([\s\S]*?)```/g);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 1) {
          const spec = parseChartSpec(part);
          return spec ? (
            <AiChart key={i} spec={spec} />
          ) : (
            <p key={i} className="my-1 text-xs italic text-muted-foreground">
              (chart didn&apos;t render)
            </p>
          );
        }
        const trimmed = part.replace(/^\n+|\n+$/g, "");
        return trimmed ? <span key={i}>{renderAnswer(trimmed)}</span> : null;
      })}
    </>
  );
}

function friendlyError(message: string): string {
  if (/429|rate/i.test(message)) {
    return "The free model is busy right now — try again in a minute, or pick another model in Settings.";
  }
  if (/404/.test(message)) {
    return `${message} — pick a different model in Settings.`;
  }
  return message;
}

const STARTERS = [
  "What should we pay off or refinance first, and why?",
  "Which 0% windows are at risk, and what would fix each one?",
  "What happens if I put $500 extra toward debt each month?",
  "Summarize my finances in plain words.",
];

export function AskSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { household, accounts, planned, tags, debts } = useAppData();
  const { plan, result } = useForecast();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const ask = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    setInput("");
    const history = messages.slice(-8);
    setMessages((m) => [...m, { role: "user", content: trimmed }]);
    requestAnimationFrame(() =>
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight }),
    );
    try {
      const context = JSON.stringify(
        buildAiContext(plan, result, accounts, planned, tags, debts, household),
      );
      const res = await askGlidepath({
        householdId: household.id,
        question: trimmed,
        context,
        history,
        ...(household.aiModel ? { model: household.aiModel } : {}),
      });
      setMessages((m) => [...m, { role: "assistant", content: res.data.answer }]);
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : "Something went wrong"));
    } finally {
      setBusy(false);
      requestAnimationFrame(() =>
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }),
      );
    }
  };

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" /> Ask Glidepath
          </SheetTitle>
          <SheetDescription>
            Answers come from your own plan and forecast. Your question and a summary of
            your numbers are sent to the AI model you picked in Settings.
          </SheetDescription>
        </SheetHeader>

        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {messages.length === 0 && (
            <div className="space-y-2 pt-4">
              <p className="text-xs font-medium text-muted-foreground">Try asking</p>
              {STARTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void ask(s)}
                  className="block w-full rounded-xl border px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-secondary/40 hover:text-foreground"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          {messages.map((m, i) => (
            <div
              key={`${i}-${m.role}`}
              className={cn(
                "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm",
                m.role === "user"
                  ? "ml-auto bg-primary text-primary-foreground"
                  : "bg-secondary",
              )}
            >
              {m.role === "assistant" ? <AnswerBlocks text={m.content} /> : m.content}
            </div>
          ))}
          {busy && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Sparkles className="size-3.5 animate-pulse text-primary" /> thinking…
            </div>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <form
          className="flex items-end gap-2 border-t p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask(input);
              }
            }}
            placeholder="Ask about your plan…"
            rows={2}
            className="flex-1 resize-none rounded-xl border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Button type="submit" size="icon" disabled={busy || !input.trim()} aria-label="Send">
            <Send className="size-4" />
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
