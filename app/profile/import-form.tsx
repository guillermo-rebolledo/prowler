"use client";

import { useActionState, type ReactNode } from "react";

export function ImportForm({ action, submit, children }: {
  action: (previous: string | null, form: FormData) => Promise<string | null>;
  submit: string;
  children: ReactNode;
}) {
  const [message, formAction, pending] = useActionState(action, null);

  return (
    <form action={formAction} className="import">
      {children}
      <button disabled={pending}>{pending ? "Importing…" : submit}</button>
      <p role="status" className="muted">{message}</p>
    </form>
  );
}
