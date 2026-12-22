"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function RefreshRuns({ active, awaitingReassessment, cooldownUntil }: {
  active: boolean;
  awaitingReassessment: boolean;
  cooldownUntil?: number;
}) {
  const router = useRouter();

  useEffect(() => {
    function refreshIfVisible() {
      if (document.visibilityState === "visible") router.refresh();
    }

    document.addEventListener("visibilitychange", refreshIfVisible);
    const interval = window.setInterval(refreshIfVisible, active || awaitingReassessment ? 2000 : 60_000);
    const reassessment = !active && awaitingReassessment
      ? window.setTimeout(() => window.clearInterval(interval), 20_000)
      : undefined;
    const cooldown = cooldownUntil === undefined ? undefined
      : window.setTimeout(refreshIfVisible, Math.max(0, cooldownUntil - Date.now()) + 100);
    return () => {
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.clearInterval(interval);
      window.clearTimeout(reassessment);
      window.clearTimeout(cooldown);
    };
  }, [active, awaitingReassessment, cooldownUntil, router]);

  return null;
}
