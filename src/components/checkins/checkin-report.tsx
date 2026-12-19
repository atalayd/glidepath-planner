"use client";

import { useMemo, type ReactElement, type ReactNode } from "react";
import { BudgetCompare } from "@/components/checkins/budget-compare";
import { CashOutlook } from "@/components/checkins/cash-outlook";
import {
  ActionList,
  Callout,
  ChangeList,
  InsightCard,
  KpiGrid,
  MoneyFlow,
  PromoList,
  QuestionLists,
  Wins,
} from "@/components/checkins/report-blocks";
import { RichText } from "@/components/checkins/rich-text";
import { SpendingExplorer } from "@/components/checkins/spending-explorer";
import { SpendingPace } from "@/components/checkins/spending-pace";
import { VerdictSplit } from "@/components/checkins/verdict-split";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { Reveal } from "@/components/ui/reveal";
import { splitByVerdict, spendingPace, sumCents, totalsBy } from "@/lib/checkin";
import { dayLabel } from "@/lib/format";
import { formatCentsWhole } from "@/lib/money";
import type { Checkin } from "@/lib/schemas";

function Panel({
  id,
  title,
  hint,
  right,
  defaultOpen = false,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  right?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <CollapsibleSection
      storageKey={`checkin-panel-${id}`}
      defaultOpen={defaultOpen}
      className="rounded-2xl border bg-card p-3 sm:p-5"
      title={
        <div>
          <h2 className="font-medium">{title}</h2>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      }
      right={right}
    >
      <div className="space-y-4 pt-4">{children}</div>
    </CollapsibleSection>
  );
}

function Figure({ children }: { children: ReactNode }): ReactElement {
  return <span className="tnum text-sm font-semibold">{children}</span>;
}

export function CheckinReport({ checkin }: { checkin: Checkin }): ReactElement {
  const monthShort = dayLabel(`${checkin.month}-01`).split(" ")[0] ?? "";
  const budgetCategories = useMemo(
    () => new Set(checkin.budget.map((b) => b.category)),
    [checkin.budget],
  );
  const everyday = useMemo(
    () => checkin.transactions.filter((t) => budgetCategories.has(t.category)),
    [checkin.transactions, budgetCategories],
  );
  const planCents = checkin.budget.reduce((s, b) => s + b.planCents, 0);
  const realisticCents = checkin.budget.reduce((s, b) => s + b.realisticCents, 0);
  const split = useMemo(
    () => splitByVerdict(checkin.transactions, checkin.caps),
    [checkin.transactions, checkin.caps],
  );
  const pace = useMemo(
    () => spendingPace(everyday, checkin.month, planCents, realisticCents),
    [everyday, checkin.month, planCents, realisticCents],
  );
  const actualByCategory = useMemo(
    () => new Map(totalsBy(checkin.transactions, (t) => t.category).map((t) => [t.key, t.cents])),
    [checkin.transactions],
  );
  const atRisk = checkin.promos.filter((p) => p.status !== "good").length;

  return (
    <div className="space-y-3 sm:space-y-4">
      <Reveal className="space-y-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{checkin.title}</h2>
          <p className="text-xs text-muted-foreground">
            As of {dayLabel(checkin.asOf)}, {checkin.asOf.slice(0, 4)}
          </p>
          {checkin.summary && (
            <p className="mt-1 text-sm text-muted-foreground">
              <RichText text={checkin.summary} />
            </p>
          )}
        </div>
        <Wins wins={checkin.wins} />
        <KpiGrid kpis={checkin.kpis} />
      </Reveal>

      <Reveal delay={0.06} className="space-y-3 sm:space-y-4">
        <Panel id="actions" title="Do these next" defaultOpen>
          <ActionList actions={checkin.actions} />
        </Panel>

        <Panel
          id="explorer"
          title="Where the money went"
          hint="Tap a slice or row to see its purchases."
          right={<Figure>{formatCentsWhole(sumCents(checkin.transactions))}</Figure>}
          defaultOpen
        >
          <SpendingExplorer txns={checkin.transactions} />
          <Callout text={checkin.notes.spending} />
        </Panel>

        <Panel
          id="verdict"
          title="Needed, one-off, could cut"
          hint="Tap a reason to see its purchases."
          right={<Figure>{formatCentsWhole(split.cut.cents)} cut</Figure>}
          defaultOpen
        >
          <VerdictSplit split={split} txns={checkin.transactions} />
          <Callout text={checkin.notes.sorted} />
        </Panel>

        <Panel
          id="pace"
          title="Spending pace"
          hint="Everyday spending through the month vs. the budget."
          defaultOpen
        >
          <SpendingPace
            points={pace}
            txns={everyday}
            monthShort={monthShort}
            planCents={planCents}
            realisticCents={realisticCents}
          />
        </Panel>

        <Panel
          id="budget"
          title="A realistic month"
          hint="Plan vs. realistic vs. what happened."
          right={<Figure>{formatCentsWhole(realisticCents)}</Figure>}
        >
          <BudgetCompare
            budget={checkin.budget}
            actualByCategory={actualByCategory}
            monthShort={monthShort}
          />
          <Callout text={checkin.notes.budget} />
        </Panel>

        {checkin.insights.length > 0 && (
          <Panel id="insights" title="Your questions, answered" hint="Facts and math; not licensed financial advice.">
            {checkin.insights.map((insight) => (
              <InsightCard key={insight.title} insight={insight} />
            ))}
          </Panel>
        )}

        <Panel id="flow" title="Money in vs. out" hint="Checking accounts only, so nothing counts twice.">
          <MoneyFlow moneyIn={checkin.moneyIn} moneyOut={checkin.moneyOut} />
          <Callout text={checkin.notes.cashflow} />
        </Panel>

        <Panel id="outlook" title="Next 30 days" hint="Checking balance, bill by bill. Estimate.">
          <CashOutlook outlook={checkin.outlook} />
          <Callout text={checkin.notes.outlook} />
        </Panel>

        <Panel
          id="promos"
          title="0% deadlines"
          right={atRisk > 0 ? <Figure>{atRisk} to watch</Figure> : undefined}
        >
          <PromoList promos={checkin.promos} />
        </Panel>

        <Panel id="changes" title="What changed in Glidepath">
          <ChangeList changes={checkin.changes} />
          <Callout text={checkin.notes.changes} />
        </Panel>

        {checkin.openQuestions.length + checkin.answered.length > 0 && (
          <Panel
            id="questions"
            title="Open questions"
            right={<Figure>{checkin.openQuestions.length} open</Figure>}
            defaultOpen={checkin.openQuestions.length > 0}
          >
            <QuestionLists open={checkin.openQuestions} answered={checkin.answered} />
          </Panel>
        )}

        <Panel id="method" title="About these numbers">
          <p className="text-sm text-muted-foreground">
            <RichText text={checkin.notes.method} />
          </p>
        </Panel>
      </Reveal>
    </div>
  );
}
