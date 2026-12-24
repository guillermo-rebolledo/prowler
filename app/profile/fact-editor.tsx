"use client";

import { useActionState, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { ProfileFact } from "../../lib/db";
import { useActionFeedback } from "../action-feedback";
import { AlertDescription } from "@/components/ui/alert";
import { approve, removeAllFacts, removeFact, saveAllFacts, saveFact } from "./actions";

export function FactForm({ id, fact, status, children }: Pick<ProfileFact, "id" | "fact" | "status"> & { children: ReactNode }) {
  const [error, action] = useActionState(saveFact.bind(null, id), null);
  const errorId = useId();

  return (
    <form action={action}>
      <FieldGroup className="gap-2">
        <Field data-invalid={!!error || undefined}>
          <Textarea
            name="fact"
            rows={2}
            maxLength={300}
            defaultValue={fact}
            aria-label={fact}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? errorId : undefined}
            data-fact-id={id}
            data-fact-status={status}
          />
        </Field>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="min-w-0 flex-1 basis-40">{children}</div>
          <div className="flex flex-wrap gap-1">
            <Button type="submit" variant="secondary" size="sm" className="min-h-8 pointer-coarse:min-h-11">Save fact</Button>
            <Button type="submit" variant="ghost" size="sm" className="min-h-8 pointer-coarse:min-h-11" formAction={removeFact.bind(null, id)}>
              Remove fact
            </Button>
          </div>
        </div>
      </FieldGroup>
      <p id={errorId} role="status" className="text-sm text-destructive not-empty:mt-2">{error}</p>
    </form>
  );
}

export function FactEditor({ children }: { children: ReactNode }) {
  const facts = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function saveAll() {
    const edits = new FormData();
    const drafts: string[] = [];
    for (const field of facts.current?.querySelectorAll<HTMLTextAreaElement>("textarea[data-fact-id]") ?? []) {
      const id = field.dataset.factId;
      if (!id) continue;
      if (field.value !== field.defaultValue) edits.set(id, field.value);
      else if (field.dataset.factStatus === "draft") drafts.push(id);
    }
    startTransition(async () => setMessage(await saveAllFacts(edits, drafts)));
  }

  function removeAll() {
    const ids = [...facts.current?.querySelectorAll<HTMLElement>("[data-fact-id]") ?? []]
      .flatMap((field) => field.dataset.factId ? [field.dataset.factId] : []);
    if (!ids.length || !window.confirm("Remove all facts from the Candidate Profile?")) return;
    setMessage("");
    startTransition(async () => removeAllFacts(ids));
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={saveAll}>Save all facts</Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={removeAll}>Remove all facts</Button>
      </div>
      <div>
        <p className="text-sm text-muted-foreground not-empty:mb-5" role="status">{message}</p>
        <div ref={facts} className="flex flex-col gap-6">{children}</div>
      </div>
    </>
  );
}

export function ProfileApproval({ message, children }: { message: string; children: ReactNode }) {
  const [result, action, pending] = useActionState(approve, null);
  const { target, onClick } = useActionFeedback("approval", result?.approved ? result : null);

  return (
    <>
      <AlertDescription role="status">
        <span ref={target} className="inline-block">{message}</span>
      </AlertDescription>
      {children && (
        <form action={action} className="mt-2 flex flex-col items-start gap-2">
          {children}
          <Button type="submit" disabled={pending} onClick={onClick}>Approve profile</Button>
        </form>
      )}
    </>
  );
}
