"use client";

import { Search, X } from "lucide-react";
import { useMemo, useState, type ReactElement } from "react";
import { Pie, PieChart, ResponsiveContainer, Sector } from "recharts";
import { TxnList } from "@/components/checkins/txn-list";
import { Input } from "@/components/ui/input";
import { quickFacts, totalsBy, type Total } from "@/lib/checkin";
import { MUTED_SERIES, slotVar } from "@/lib/colors";
import { formatCents, formatCentsWhole } from "@/lib/money";
import type { CheckinTxn } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { useDrawIn } from "@/components/charts/use-draw-in";

const VIEWS = [
  { id: "category", label: "Category", keyOf: (t: CheckinTxn) => t.category, head: 5 },
  { id: "account", label: "Card", keyOf: (t: CheckinTxn) => t.account, head: 5 },
  { id: "merchant", label: "Place", keyOf: (t: CheckinTxn) => t.merchant, head: 10 },
] as const;

type ViewId = (typeof VIEWS)[number]["id"];

const OTHER = "Everything else";
const SMALL_UNDER_CENTS = 15_00;

type Slice = Total & { fill: string };

/** Top keys keep their rank color (slots 1-5, never cycled); the tail folds into one muted row. */
function toSlices(totals: Total[], head: number): Slice[] {
  const slices: Slice[] = totals.slice(0, head).map((t, i) => ({
    ...t,
    fill: i < 5 ? slotVar(i + 1) : MUTED_SERIES,
  }));
  const tail = totals.slice(head);
  if (tail.length > 0) {
    slices.push({
      key: OTHER,
      cents: tail.reduce((s, t) => s + t.cents, 0),
      count: tail.reduce((s, t) => s + t.count, 0),
      fill: MUTED_SERIES,
    });
  }
  return slices;
}

/**
 * Interactive spending breakdown: pick a dimension, tap a slice or row to
 * filter the purchase list, search by name. Tap again to clear.
 */
export function SpendingExplorer({ txns }: { txns: readonly CheckinTxn[] }): ReactElement {
  const drawIn = useDrawIn();
  const [viewId, setViewId] = useState<ViewId>("category");
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"amount" | "date">("amount");

  const view = VIEWS.find((v) => v.id === viewId) ?? VIEWS[0];
  const slices = useMemo(() => toSlices(totalsBy(txns, view.keyOf), view.head), [txns, view]);
  const total = slices.reduce((s, x) => s + x.cents, 0);
  const facts = useMemo(() => quickFacts(txns, SMALL_UNDER_CENTS), [txns]);

  const filtered = useMemo(() => {
    const headKeys = new Set(slices.filter((s) => s.key !== OTHER).map((s) => s.key));
    const q = query.trim().toLowerCase();
    return txns
      .filter((t) => {
        if (selected === null) return true;
        const key = view.keyOf(t);
        return selected === OTHER ? !headKeys.has(key) : key === selected;
      })
      .filter(
        (t) =>
          q === "" ||
          [t.merchant, t.category, t.account, t.reason].some((s) => s.toLowerCase().includes(q)),
      )
      .sort((a, b) =>
        sort === "amount" ? b.amountCents - a.amountCents : b.date.localeCompare(a.date),
      );
  }, [txns, slices, selected, query, sort, view]);
  const filteredTotal = filtered.reduce((s, t) => s + t.amountCents, 0);
  // Count like quickFacts does, so this line and the chips above agree.
  const filteredPurchases = filtered.filter((t) => t.amountCents > 0).length;
  const filteredRefunds = filtered.filter((t) => t.amountCents < 0).length;

  const toggle = (key: string): void => setSelected((cur) => (cur === key ? null : key));
  const pickView = (id: ViewId): void => {
    setViewId(id);
    setSelected(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-secondary px-2.5 py-1">
          <span className="tnum font-semibold">{facts.count}</span>{" "}
          {facts.count === 1 ? "purchase" : "purchases"}
        </span>
        <span className="rounded-full bg-secondary px-2.5 py-1">
          avg <span className="tnum font-semibold">{formatCents(Math.round(facts.totalCents / Math.max(facts.count, 1)))}</span>
        </span>
        {facts.smallCount > 0 && (
          <span className="rounded-full bg-secondary px-2.5 py-1">
            <span className="tnum font-semibold">{facts.smallCount}</span> under{" "}
            {formatCentsWhole(SMALL_UNDER_CENTS)} add up to{" "}
            <span className="tnum font-semibold">{formatCentsWhole(facts.smallCents)}</span>
          </span>
        )}
      </div>

      <div role="group" aria-label="Break down by" className="flex rounded-lg border p-0.5 text-sm">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={v.id === viewId}
            onClick={() => pickView(v.id)}
            className={cn(
              "flex-1 rounded-md px-2 py-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground",
              v.id === viewId && "bg-secondary text-foreground",
            )}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        {viewId !== "merchant" && (
          <div className="relative h-44 w-44 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="cents"
                  nameKey="key"
                  innerRadius="62%"
                  outerRadius="100%"
                  paddingAngle={2}
                  stroke="var(--card)"
                  strokeWidth={2}
                  {...drawIn}
                  onClick={(_, index) => {
                    const slice = slices[index];
                    if (slice) toggle(slice.key);
                  }}
                  className="cursor-pointer outline-none"
                  shape={(props) => {
                    const slice = slices[props.index];
                    const dim = selected !== null && slice?.key !== selected;
                    return (
                      <Sector
                        cx={props.cx}
                        cy={props.cy}
                        innerRadius={props.innerRadius}
                        outerRadius={props.outerRadius}
                        startAngle={props.startAngle}
                        endAngle={props.endAngle}
                        fill={slice?.fill ?? MUTED_SERIES}
                        fillOpacity={dim ? 0.3 : 1}
                        stroke="var(--card)"
                        strokeWidth={2}
                      />
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="tnum text-lg font-semibold">
                {formatCentsWhole(selected === null ? total : filteredTotal)}
              </span>
              <span className="max-w-28 truncate text-[11px] text-muted-foreground">
                {selected ?? "all spending"}
              </span>
            </div>
          </div>
        )}

        <ul className="w-full min-w-0 flex-1 space-y-1">
          {slices.map((s) => {
            const pct = total > 0 ? Math.round((s.cents / total) * 100) : 0;
            const active = selected === s.key;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggle(s.key)}
                  className={cn(
                    "w-full rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-secondary/40",
                    active && "bg-secondary/60",
                    selected !== null && !active && "opacity-60",
                  )}
                >
                  <div className="flex items-baseline gap-2 text-sm">
                    <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.fill }} />
                    <span className="min-w-0 flex-1 truncate">{s.key}</span>
                    <span className="tnum shrink-0 text-xs text-muted-foreground">{pct}%</span>
                    <span className="tnum w-20 shrink-0 text-right font-medium">{formatCentsWhole(s.cents)}</span>
                  </div>
                  <div className="mt-1 ml-[18px] h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max((s.cents / Math.max(slices[0]?.cents ?? 1, 1)) * 100, 1)}%`,
                        background: s.fill,
                      }}
                    />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="space-y-2 border-t pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-40 flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search purchases"
              aria-label="Search purchases"
              className="pl-8"
            />
          </div>
          <div role="group" aria-label="Sort" className="flex rounded-lg border p-0.5 text-xs">
            {(["amount", "date"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sort === s}
                onClick={() => setSort(s)}
                className={cn(
                  "rounded-md px-2 py-1 font-medium text-muted-foreground transition-colors hover:text-foreground",
                  sort === s && "bg-secondary text-foreground",
                )}
              >
                {s === "amount" ? "Biggest" : "Newest"}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            <span className="tnum font-medium text-foreground">{filteredPurchases}</span>{" "}
            {filteredPurchases === 1 ? "purchase" : "purchases"}
            {filteredRefunds > 0 && (
              <>
                {", "}
                <span className="tnum font-medium text-foreground">{filteredRefunds}</span>{" "}
                {filteredRefunds === 1 ? "refund" : "refunds"}
              </>
            )}
            {" · "}
            <span className="tnum font-medium text-foreground">{formatCents(filteredTotal)}</span>
          </span>
          {selected !== null && (
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="flex items-center gap-1 rounded-full border px-2 py-0.5 hover:text-foreground"
            >
              {selected} <X aria-hidden className="size-3" />
              <span className="sr-only">clear filter</span>
            </button>
          )}
        </div>
        <TxnList key={`${viewId}-${selected ?? ""}-${query}-${sort}`} txns={filtered} />
      </div>
    </div>
  );
}
