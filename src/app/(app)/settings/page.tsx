"use client";

import Link from "next/link";
import { Check, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useAppData } from "@/components/layout/app-shell";
import { ColorSettings } from "@/components/settings/color-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateHousehold } from "@/lib/db";
import { demoMode } from "@/lib/firebase";
import { cn } from "@/lib/utils";

/**
 * Curated OpenRouter slugs. Free models cost nothing on the household's key;
 * paid ones bill it. Any slug can be typed below — bad slugs fail loudly in
 * the Ask sheet, nothing else breaks.
 */
const MODELS: { slug: string; label: string; note: string }[] = [
  {
    slug: "openai/gpt-oss-120b:free",
    label: "GPT-OSS 120B",
    note: "free · recommended",
  },
  {
    slug: "nvidia/nemotron-3-ultra-550b-a55b:free",
    label: "Nemotron 3 Ultra 550B",
    note: "free",
  },
  {
    slug: "nvidia/nemotron-3-super-120b-a12b:free",
    label: "Nemotron 3 Super",
    note: "free",
  },
  {
    slug: "meta-llama/llama-3.3-70b-instruct:free",
    label: "Llama 3.3 70B",
    note: "free",
  },
  {
    slug: "anthropic/claude-haiku-4.5",
    label: "Claude Haiku 4.5",
    note: "paid",
  },
  {
    slug: "anthropic/claude-sonnet-4.5",
    label: "Claude Sonnet 4.5",
    note: "paid",
  },
];

function AiModelSection() {
  const { household } = useAppData();
  const active = household.aiModel ?? MODELS[0]?.slug ?? "";
  const isCustom = !MODELS.some((m) => m.slug === active);
  const [custom, setCustom] = useState(isCustom ? active : "");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 1500);
    return () => clearTimeout(t);
  }, [saved]);

  const choose = async (slug: string) => {
    await updateHousehold(household.id, { aiModel: slug });
    setSaved(true);
  };

  return (
    <section className="rounded-2xl border bg-card p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-2 font-medium">
            <Sparkles className="size-4 text-primary" /> Ask Glidepath model
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Routed via OpenRouter. Free models cost nothing; paid ones bill your key.
          </p>
        </div>
        {saved && (
          <span className="flex items-center gap-1 text-xs font-medium text-status-good">
            <Check className="size-3.5" /> saved
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-2">
        {MODELS.map((m) => {
          const selected = active === m.slug;
          return (
            <button
              key={m.slug}
              type="button"
              onClick={() => void choose(m.slug)}
              aria-pressed={selected}
              className={cn(
                "flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                selected
                  ? "border-primary/50 bg-primary/[0.06]"
                  : "hover:bg-secondary/40",
              )}
            >
              <span>
                <span className="block text-sm font-medium">{m.label}</span>
                <span className="block text-xs text-muted-foreground">{m.slug}</span>
              </span>
              <span
                className={cn(
                  "text-xs",
                  m.note.startsWith("free")
                    ? "font-medium text-status-good"
                    : "text-muted-foreground",
                )}
              >
                {m.note}
              </span>
            </button>
          );
        })}
      </div>

      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (custom.trim()) void choose(custom.trim());
        }}
      >
        <div className="grid flex-1 gap-1.5">
          <Label htmlFor="custom-model">Custom OpenRouter slug</Label>
          <Input
            id="custom-model"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="vendor/model-name"
            className={cn(isCustom && "border-primary/50")}
          />
        </div>
        <Button type="submit" variant="outline" disabled={!custom.trim()}>
          Use
        </Button>
      </form>
      {isCustom && (
        <p className="mt-2 text-xs text-muted-foreground">
          Using custom model <span className="font-medium">{active}</span>
        </p>
      )}
    </section>
  );
}

function AiNotesSection() {
  const { household } = useAppData();
  const [notes, setNotes] = useState(household.aiNotes ?? "");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 1500);
    return () => clearTimeout(t);
  }, [saved]);

  const dirty = notes !== (household.aiNotes ?? "");

  const save = async () => {
    await updateHousehold(household.id, { aiNotes: notes.trim() ? notes.trim() : null });
    setSaved(true);
  };

  return (
    <section className="rounded-2xl border bg-card p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-medium">Notes for the AI</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Goals, plans, constraints — Ask Glidepath sees this with every question.
          </p>
        </div>
        {saved && (
          <span className="flex items-center gap-1 text-xs font-medium text-status-good">
            <Check className="size-3.5" /> saved
          </span>
        )}
      </div>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        maxLength={2000}
        rows={5}
        placeholder="e.g. Keep at least two months of bills in checking…"
        className="mt-3 w-full resize-y rounded-xl border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <div className="mt-2 flex justify-end">
        <Button variant="outline" size="sm" disabled={!dirty} onClick={() => void save()}>
          Save notes
        </Button>
      </div>
    </section>
  );
}

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          {demoMode ? "In the demo, the assistant answers set questions and bank sync is off. Display settings work." : "Preferences apply to everyone in your household."}
        </p>
      </div>
      {!demoMode && <AiModelSection />}
      {!demoMode && <AiNotesSection />}
      <Button nativeButton={false} render={<Link href="/import" />} variant="outline">
        Import from Excel
      </Button>
      <ColorSettings />
    </div>
  );
}
