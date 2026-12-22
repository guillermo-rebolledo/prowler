"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function RefreshRuns({ durationMs }: { durationMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 2000);
    const timeout = durationMs ? window.setTimeout(() => window.clearInterval(timer), durationMs) : undefined;
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(timeout);
    };
  }, [durationMs, router]);

  return null;
}
