"use client";

import { collection, onSnapshot, type FirestoreDataConverter } from "firebase/firestore";
import { useEffect, useState } from "react";
import { watchDemo, type DemoCollection, type DemoRow } from "@/lib/demo";
import { demoMode, getDatabase } from "@/lib/firebase";

/** Scope each result to the household that requested it, even during a sign-in change. */
export function useCollection<K extends DemoCollection>(
  householdId: string | null,
  name: K,
  dataConverter: FirestoreDataConverter<DemoRow<K>>,
): { data: DemoRow<K>[]; loading: boolean; error: string | null } {
  const [result, setResult] = useState<{
    householdId: string;
    name: K;
    data: DemoRow<K>[];
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!householdId) return;
    const receive = (data: DemoRow<K>[]) =>
      setResult({ householdId, name, data, error: null });
    if (demoMode) return watchDemo(name, receive);

    const fail = () =>
      setResult({ householdId, name, data: [], error: `Could not load ${name}.` });
    const ref = collection(getDatabase(), "households", householdId, name).withConverter(dataConverter);
    return onSnapshot(ref, (snapshot) => {
      try {
        receive(snapshot.docs.map((d) => d.data()));
      } catch {
        fail();
      }
    }, fail);
  }, [householdId, name, dataConverter]);

  if (!result || result.householdId !== householdId || result.name !== name) {
    return { data: [], loading: !!householdId, error: null };
  }
  return { data: result.data, loading: false, error: result.error };
}
