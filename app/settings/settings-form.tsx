"use client";

import { Check } from "lucide-react";
import { useActionFeedback } from "../action-feedback";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { saveSettings } from "./actions";

export function SettingsForm({ children }: { children: ReactNode }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof saveSettings>> | null>(null);
  const { target, onClick } = useActionFeedback("preferences", result);
  const [pending, startTransition] = useTransition();

  // A form action would reset the fields, which discards the edits when validation fails.
  return (
    <form
      className="flex min-w-0 flex-col gap-8"
      onChange={() => setResult(null)}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(async () => {
          const outcome = await saveSettings(form);
          startTransition(() => setResult(outcome));
        });
      }}
    >
      {children}
      <div>
        <Button onClick={onClick} type="submit" disabled={pending}>{pending ? "Saving…" : "Save preferences"}</Button>
        <p role="status" className={cn("not-empty:mt-2", result?.saved ? "text-muted-foreground" : "text-destructive")}>
          {result?.saved && (
            <span ref={target} className="mr-1 inline-block align-text-bottom text-primary">
              <Check aria-hidden className="size-4" />
            </span>
          )}
          {result?.message}
        </p>
      </div>
    </form>
  );
}
