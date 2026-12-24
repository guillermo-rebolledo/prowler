"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { profileUploadLimit, profileUploadLimitError } from "../../lib/profile";

export function ImportForm({ action, submit, feedbackId, children }: {
  action: (previous: string | null, form: FormData) => Promise<string | null>;
  submit: string;
  feedbackId: string;
  children: ReactNode;
}) {
  const [message, formAction, pending] = useActionState(action, null);
  const [sizeError, setSizeError] = useState(false);

  return (
    <form action={formAction} onSubmit={(event) => {
      const oversized = [...new FormData(event.currentTarget).values()]
        .some((entry) => entry instanceof File && entry.size > profileUploadLimit);
      if (oversized) event.preventDefault();
      setSizeError(oversized);
    }}>
      <FieldGroup className="items-start gap-2">
        {children}
        <Button type="submit" variant="outline" disabled={pending}>{pending ? "Importing…" : submit}</Button>
      </FieldGroup>
      <p
        id={feedbackId}
        role="status"
        className={cn("wrap-anywhere not-empty:mt-2", sizeError ? "text-destructive" : "text-muted-foreground")}
      >
        {pending ? "Importing…" : sizeError ? profileUploadLimitError : message}
      </p>
    </form>
  );
}
