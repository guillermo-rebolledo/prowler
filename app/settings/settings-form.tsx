"use client";

import { Check } from "lucide-react";
import { useActionFeedback } from "../action-feedback";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardFooter } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { saveSettings } from "./actions";

export function SettingsForm({ children }: { children: ReactNode }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof saveSettings>> | null>(null);
  const { target, onClick } = useActionFeedback("preferences", result);
  const [pending, startTransition] = useTransition();

  // A form action would reset the fields, which discards the edits when validation fails.
  return (
    <form
      className="max-w-4xl"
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
      <Card className="gap-0 p-0">
        {children}
        <CardFooter className="flex-wrap gap-x-4 gap-y-2 sm:px-6">
          <Button onClick={onClick} type="submit" disabled={pending}>{pending ? "Saving…" : "Save preferences"}</Button>
          <p role="status" className={cn("empty:hidden", result?.saved ? "text-muted-foreground" : "text-destructive")}>
            {result?.saved && (
              <span ref={target} className="mr-1 inline-block align-text-bottom text-primary">
                <Check aria-hidden className="size-4" />
              </span>
            )}
            {result?.message}
          </p>
        </CardFooter>
      </Card>
    </form>
  );
}
