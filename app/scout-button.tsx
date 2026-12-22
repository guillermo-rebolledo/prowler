"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

export function ScoutButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" disabled={disabled || pending}>
      <span aria-live="polite">{pending ? "Starting…" : "Scout now"}</span>
    </Button>
  );
}
