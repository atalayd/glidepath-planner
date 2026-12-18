"use client";

import { collection, doc, onSnapshot, runTransaction } from "firebase/firestore";
import { useEffect, useState } from "react";
import type { AppUser } from "@/hooks/useAuth";
import { watchDemo } from "@/lib/demo";
import { demoMode, getDatabase } from "@/lib/firebase";
import { householdConverter, userProfileSchema, type Household } from "@/lib/schemas";

async function ensureHousehold(user: AppUser): Promise<string> {
  const db = getDatabase();
  const userRef = doc(db, "users", user.uid);
  // First sign-in can race in two tabs. Create the household and profile together.
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(userRef);
    if (snapshot.exists()) {
      const profile = userProfileSchema.parse(snapshot.data());
      if (profile.defaultHouseholdId) return profile.defaultHouseholdId;
    }

    const householdRef = doc(collection(db, "households"));
    transaction.set(householdRef, {
      name: "My household",
      memberUids: [user.uid],
      currency: "USD",
      strategy: "deadline-first",
      manualPriority: [],
      extraMonthlyCents: 0,
      createdAt: Date.now(),
    });
    transaction.set(userRef, {
      displayName: user.displayName ?? "",
      defaultHouseholdId: householdRef.id,
    });
    return householdRef.id;
  });
}

export function useHousehold(user: AppUser | null): {
  household: Household | null;
  loading: boolean;
  error: string | null;
} {
  const [result, setResult] = useState<{
    uid: string;
    household: Household | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    const { uid } = user;
    const receive = (household: Household) => setResult({ uid, household, error: null });
    if (demoMode) return watchDemo("household", receive);

    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    const fail = () => {
      if (!cancelled) setResult({ uid, household: null, error: "Could not load your household." });
    };
    void ensureHousehold(user).then((householdId) => {
      if (cancelled) return;
      unsubscribe = onSnapshot(
        doc(getDatabase(), "households", householdId).withConverter(householdConverter),
        (snapshot) => {
          try {
            const household = snapshot.data();
            if (household) receive(household);
            else fail();
          } catch {
            fail();
          }
        },
        fail,
      );
    }).catch(fail);

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [user]);

  if (!user || !result || result.uid !== user.uid) {
    return { household: null, loading: !!user, error: null };
  }
  return { household: result.household, loading: false, error: result.error };
}
