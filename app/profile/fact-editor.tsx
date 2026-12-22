"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { removeAllFacts, saveAllFacts } from "./actions";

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
        <Button type="button" variant="outline" disabled={pending} onClick={removeAll}>Remove all facts</Button>
      </div>
      <div className="flex flex-col gap-5">
        <p className="text-sm text-muted-foreground empty:-mb-5" role="status">{message}</p>
        <div ref={facts} className="flex flex-col gap-6">{children}</div>
      </div>
    </>
  );
}
