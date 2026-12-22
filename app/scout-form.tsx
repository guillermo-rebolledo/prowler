"use client";

import { Radar } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { scoutNow } from "./actions";

export function ScoutForm({ disabled }: { disabled: boolean }) {
  const [error, formAction, pending] = useActionState(scoutNow, null);

  return (
    <form action={formAction}>
      <Button className="h-10 gap-2 px-3 shadow-xs max-[360px]:px-2 sm:px-4" type="submit" disabled={disabled || pending}>
        <Radar aria-hidden className="max-[360px]:hidden" />
        <span aria-live="polite">{pending ? "Starting…" : "Scout now"}</span>
      </Button>
      {error && <p role="status" className="mt-2 text-sm text-destructive">{error}</p>}
    </form>
  );
}
