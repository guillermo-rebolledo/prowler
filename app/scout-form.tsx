"use client";

import { Radar } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { scoutNow } from "./actions";

export function ScoutForm({ active, coolingDown }: { active: boolean; coolingDown: boolean }) {
  const [keyboard, setKeyboard] = useState(false);
  const [error, formAction, pending] = useActionState(scoutNow, null);

  // A later scheduled run should not inherit the last manual run's input method.
  useEffect(() => {
    if (!active && !pending) setKeyboard(false);
  }, [active, pending]);

  return (
    <form className="contents" action={formAction}>
      <Button
        className="min-h-11 gap-2 px-4"
        type="submit"
        disabled={active || coolingDown || pending}
        aria-describedby="scouting-status"
        onClick={event => setKeyboard(event.detail === 0)}
      >
        {active && !keyboard ? (
          <svg aria-hidden data-icon="inline-start" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <circle cx="12" cy="12" r="5" />
            <path d="M12 12 19 5" strokeLinecap="round" className="origin-center motion-safe:animate-[spin_1.2s_linear_infinite]" />
          </svg>
        ) : <Radar aria-hidden data-icon="inline-start" />}
        <span aria-live="polite">{pending ? "Starting…" : "Scout now"}</span>
      </Button>
      {error && <p role="status" className="w-full text-sm text-destructive sm:text-right">{error}</p>}
    </form>
  );
}
