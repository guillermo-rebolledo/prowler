"use client";

import { useActionState, useState, type ReactNode } from "react";
import { profileUploadLimit, profileUploadLimitError } from "../../lib/profile";

export function ImportForm({ action, submit, children }: {
  action: (previous: string | null, form: FormData) => Promise<string | null>;
  submit: string;
  children: ReactNode;
}) {
  const [message, formAction, pending] = useActionState(action, null);
  const [sizeError, setSizeError] = useState(false);

  return (
    <form action={formAction} className="import" onSubmit={(event) => {
      const oversized = [...new FormData(event.currentTarget).values()]
        .some((entry) => entry instanceof File && entry.size > profileUploadLimit);
      if (oversized) event.preventDefault();
      setSizeError(oversized);
    }}>
      {children}
      <button disabled={pending}>{pending ? "Importing…" : submit}</button>
      <p role="status" className="muted">{sizeError ? profileUploadLimitError : message}</p>
    </form>
  );
}
