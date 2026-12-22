"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { scoutNow } from "./actions";

export function ScoutForm({ disabled }: { disabled: boolean }) {
  const [error, formAction, pending] = useActionState(scoutNow, null);

  return (
    <form action={formAction}>
      <Button type="submit" disabled={disabled || pending}>
        <span aria-live="polite">{pending ? "Starting…" : "Scout now"}</span>
      </Button>
      {error && <p role="status" className="mt-2 text-sm text-destructive">{error}</p>}
    </form>
  );
}
