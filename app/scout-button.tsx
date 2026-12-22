"use client";

import { useFormStatus } from "react-dom";

export function ScoutButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();

  return <button disabled={disabled || pending}>{pending ? "Starting…" : "Scout now"}</button>;
}
