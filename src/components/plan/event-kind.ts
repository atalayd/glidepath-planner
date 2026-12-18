import {
  Banknote,
  CreditCard,
  Landmark,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { PlannedEvent } from "@/lib/schemas";

export type EventKind = PlannedEvent["kind"];

export const EVENT_KINDS: Record<EventKind, { label: string; icon: LucideIcon }> = {
  purchase: { label: "Purchase", icon: ShoppingCart },
  "new-card": { label: "New card", icon: CreditCard },
  "new-loan": { label: "New loan", icon: Landmark },
  "extra-payment": { label: "Extra payment", icon: Banknote },
  "income-change": { label: "Income change", icon: TrendingUp },
  "expense-change": { label: "Expense change", icon: TrendingDown },
};

export const EVENT_KIND_ORDER: EventKind[] = [
  "purchase",
  "new-card",
  "new-loan",
  "extra-payment",
  "income-change",
  "expense-change",
];
