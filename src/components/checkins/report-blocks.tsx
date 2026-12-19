import { CheckCircle2, CircleHelp } from "lucide-react";
import type { ReactElement } from "react";
import { RichText } from "@/components/checkins/rich-text";
import { MUTED_SERIES, slotVar } from "@/lib/colors";
import { formatCents, formatCentsWhole } from "@/lib/money";
import type { Checkin } from "@/lib/schemas";
import { cn } from "@/lib/utils";

export function Callout({ text }: { text: string }): ReactElement | null {
  if (!text) return null;
  return (
    <p className="rounded-xl border-l-2 border-primary bg-primary/[0.06] px-3 py-2.5 text-sm text-muted-foreground">
      <RichText text={text} />
    </p>
  );
}

export function Wins({ wins }: { wins: readonly string[] }): ReactElement {
  return (
    <ul className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] sm:flex-wrap sm:overflow-visible">
      {wins.map((w) => (
        <li
          key={w}
          className="flex shrink-0 items-center gap-1 rounded-full border border-primary/25 bg-primary/[0.06] px-2.5 py-1 text-xs"
        >
          <CheckCircle2 aria-hidden className="size-3.5 text-primary" />
          {w}
        </li>
      ))}
    </ul>
  );
}

export function KpiGrid({ kpis }: { kpis: Checkin["kpis"] }): ReactElement {
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {kpis.map((k, i) => (
        <div
          key={k.label}
          className={cn("rounded-2xl border bg-card p-3 sm:p-4", i === 0 && "border-primary/30 bg-primary/[0.06]")}
        >
          <p className="text-xs font-medium text-muted-foreground">{k.label}</p>
          <p className={cn("tnum mt-1 text-xl font-semibold tracking-tight", i === 0 && "text-primary")}>
            {k.valueCents < 0 ? "−" : ""}
            {formatCentsWhole(Math.abs(k.valueCents))}
            {k.suffix && <span className="text-sm font-medium text-muted-foreground">{k.suffix}</span>}
          </p>
          {k.hint && <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{k.hint}</p>}
        </div>
      ))}
    </div>
  );
}

export function ActionList({ actions }: { actions: Checkin["actions"] }): ReactElement {
  return (
    <ol className="space-y-2">
      {actions.map((a, i) => (
        <li key={a.title} className="flex gap-3 rounded-xl border p-3">
          <span className="tnum flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {i + 1}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">{a.title}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              <RichText text={a.body} />
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function FlowBar({
  title,
  segments,
  widthPct,
}: {
  title: string;
  segments: { label: string; cents: number }[];
  widthPct: number;
}): ReactElement {
  const total = segments.reduce((s, x) => s + x.cents, 0);
  const colored = segments.map((s, i) => ({ ...s, fill: i < 5 ? slotVar(i + 1) : MUTED_SERIES }));
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-medium">{title}</span>
        <span className="tnum font-semibold">{formatCentsWhole(total)}</span>
      </div>
      <div className="flex h-3.5 overflow-hidden rounded-full" style={{ width: `${widthPct}%` }}>
        {colored.map((s) =>
          s.cents > 0 ? (
            <div key={s.label} title={`${s.label} ${formatCentsWhole(s.cents)}`} style={{ flex: s.cents, background: s.fill }} />
          ) : null,
        )}
      </div>
      <ul className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
        {colored.map((s) => (
          <li key={s.label} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.fill }} />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{s.label}</span>
            <span className="tnum">{formatCentsWhole(s.cents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Money in vs money out, bar widths on one shared scale. */
export function MoneyFlow({
  moneyIn,
  moneyOut,
}: {
  moneyIn: Checkin["moneyIn"];
  moneyOut: Checkin["moneyOut"];
}): ReactElement {
  const inTotal = moneyIn.reduce((s, x) => s + x.cents, 0);
  const outTotal = moneyOut.reduce((s, x) => s + x.cents, 0);
  const max = Math.max(inTotal, outTotal, 1);
  return (
    <div className="space-y-5">
      <FlowBar
        title="Came in"
        segments={moneyIn.map((m) => ({ label: m.oneTime ? `${m.label} (one-time)` : m.label, cents: m.cents }))}
        widthPct={(inTotal / max) * 100}
      />
      <FlowBar title="Went out" segments={moneyOut} widthPct={(outTotal / max) * 100} />
    </div>
  );
}

const STATUS_LABEL = { good: "covered", warn: "tight", crit: "at risk" } as const;
const STATUS_CLASS = {
  good: "bg-status-good/15 text-status-good",
  warn: "bg-status-warn/15 text-status-warn",
  crit: "bg-status-crit/15 text-status-crit",
} as const;

export function PromoList({ promos }: { promos: Checkin["promos"] }): ReactElement {
  return (
    <ul className="divide-y">
      {promos.map((p) => (
        <li key={`${p.when}-${p.name}`} className="flex gap-3 py-2.5">
          <span className="w-16 shrink-0 pt-0.5 text-xs font-medium text-muted-foreground">{p.when}</span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{p.name}</p>
            <p className="text-xs text-muted-foreground">{p.note}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="tnum text-sm font-semibold">{formatCents(p.cents)}</p>
            <span className={cn("mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_CLASS[p.status])}>
              {STATUS_LABEL[p.status]}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ChangeList({ changes }: { changes: Checkin["changes"] }): ReactElement {
  const groups = [...new Set(changes.map((c) => c.group))];
  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group}>
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group}</h3>
          <ul className="divide-y">
            {changes
              .filter((c) => c.group === group)
              .map((c) => {
                const delta = c.beforeCents === null ? null : c.afterCents - c.beforeCents;
                return (
                  <li key={c.name} className="flex gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">{c.name}</p>
                      {c.note && <p className="text-xs text-muted-foreground">{c.note}</p>}
                    </div>
                    <div className="tnum shrink-0 text-right text-sm">
                      <p className="font-medium">{formatCents(c.afterCents)}</p>
                      <p className="text-xs text-muted-foreground">
                        {delta === null
                          ? "new"
                          : delta === 0
                            ? "no change"
                            : `${delta > 0 ? "+" : "−"}${formatCents(Math.abs(delta))}`}
                      </p>
                    </div>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function InsightCard({ insight }: { insight: Checkin["insights"][number] }): ReactElement {
  return (
    <article className="space-y-3 rounded-xl border p-4">
      <div>
        <h3 className="font-medium">{insight.title}</h3>
        <p className="mt-1 text-sm font-semibold text-primary">{insight.verdict}</p>
      </div>
      {insight.quote && (
        <blockquote className="rounded-r-lg border-l-2 border-primary bg-secondary/50 px-3 py-2 text-sm">
          &ldquo;{insight.quote.text}&rdquo;
          <footer className="mt-1 text-xs text-muted-foreground">{insight.quote.source}</footer>
        </blockquote>
      )}
      {insight.body.map((p, i) => (
        <p key={i} className="text-sm text-muted-foreground">
          <RichText text={p} />
        </p>
      ))}
      {insight.steps.length > 0 && (
        <ol className="list-decimal space-y-1.5 pl-5 text-sm marker:text-muted-foreground">
          {insight.steps.map((s, i) => (
            <li key={i}>
              <RichText text={s} />
            </li>
          ))}
        </ol>
      )}
      {insight.options.length > 0 && (
        <ul className="space-y-1.5">
          {insight.options.map((o) => (
            <li key={o.name} className="rounded-lg bg-secondary/50 px-3 py-2">
              <p className="text-sm font-medium">{o.name}</p>
              <p className="tnum text-sm font-semibold text-primary">{o.value}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{o.note}</p>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function QuestionLists({
  open,
  answered,
}: {
  open: Checkin["openQuestions"];
  answered: Checkin["answered"];
}): ReactElement {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {[
        { title: "Still need from you", items: open, Icon: CircleHelp },
        { title: "Done with your answers", items: answered, Icon: CheckCircle2 },
      ].filter(({ items }) => items.length > 0).map(({ title, items, Icon }) => (
        <div key={title}>
          <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
          <ul className="divide-y">
            {items.map((q) => (
              <li key={q.title} className="flex gap-2 py-2">
                <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                <p className="text-sm">
                  <span className="font-medium">{q.title}</span>
                  {q.detail && (
                    <span className="block text-xs text-muted-foreground">
                      <RichText text={q.detail} />
                    </span>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
