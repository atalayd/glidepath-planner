import { createDemoData } from "@/lib/demo-data";
import {
  accountSchema, checkinSchema, debtSchema, expenseSchema, householdSchema,
  incomeSchema, plannedEventSchema, snapshotSchema, tagSchema,
} from "@/lib/schemas";

type Data = ReturnType<typeof createDemoData>;
export type DemoCollection = Exclude<keyof Data, "household">;
export type DemoRow<K extends DemoCollection> = Data[K][number];

const schemas = {
  debts: debtSchema, incomes: incomeSchema, expenses: expenseSchema, tags: tagSchema,
  planned: plannedEventSchema, accounts: accountSchema, snapshots: snapshotSchema, checkins: checkinSchema,
};

// Lazy, tab-local state. A full reload always starts with the original sample.
let state: Data | undefined;
let sequence = 0;
const listeners = new Set<() => void>();

function read() {
  return (state ??= createDemoData());
}

function publish(next: Data) {
  state = next;
  listeners.forEach((notify) => notify());
}

export function watchDemo<K extends keyof Data>(key: K, receive: (value: Data[K]) => void) {
  let previous: Data[K] | undefined;
  const notify = () => {
    const current = read()[key];
    if (previous === current) return;
    previous = current;
    receive(current);
  };
  listeners.add(notify);
  notify();
  return () => { listeners.delete(notify); };
}

export function editDemoHousehold(changes: object) {
  const { household } = read();
  const data = householdSchema.parse({ ...household, ...changes });
  publish({ ...read(), household: { ...data, id: household.id } });
}

function newDocument(name: DemoCollection, data: object) {
  return { ...schemas[name].parse({ ...data, createdAt: Date.now() }), id: `local-${++sequence}` };
}

export function appendDemo(batch: Partial<Record<DemoCollection, object[]>>) {
  // Validate all rows before publishing a spreadsheet import.
  let next = read();
  for (const name of Object.keys(batch) as DemoCollection[]) {
    const additions = batch[name]?.map((item) => newDocument(name, item)) ?? [];
    next = { ...next, [name]: [...next[name], ...additions] };
  }
  publish(next);
}

export function editDemoItem(name: DemoCollection, id: string, changes: object | null) {
  const rows = read()[name];
  const current = rows.find((row) => row.id === id);
  if (changes === null) {
    publish({ ...read(), [name]: rows.filter((row) => row.id !== id) });
    return;
  }
  if (!current && name !== "snapshots" && name !== "checkins") {
    throw new Error("This item no longer exists.");
  }
  const next = { ...schemas[name].parse({ ...current, ...changes }), id };
  publish({
    ...read(),
    [name]: current ? rows.map((row) => row.id === id ? next : row) : [...rows, next],
  });
}
