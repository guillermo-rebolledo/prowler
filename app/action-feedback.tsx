"use client";

import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from "react";

const feedback = {
  decision: { duration: 120, transform: "scale(0.97)" },
  preferences: { duration: 160, transform: "scale(0.95)" },
  approval: { duration: 200, transform: "translateY(4px)" },
};

// Remember how the action started, even if its button disappears on success.
export function useActionFeedback(kind: keyof typeof feedback, result: unknown) {
  const target = useRef<HTMLSpanElement>(null);
  const pointer = useRef(false);

  function onClick(event: MouseEvent) {
    pointer.current = event.detail > 0;
  }

  useLayoutEffect(() => {
    if (!pointer.current || !target.current) return;
    pointer.current = false;
    const { duration, transform } = feedback[kind];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animation = target.current.animate(
      [{ opacity: 0, transform: reduced ? "none" : transform }, { opacity: 1, transform: "none" }],
      {
        duration: reduced ? 120 : duration,
        easing: getComputedStyle(target.current).getPropertyValue("--feedback-ease").trim(),
      },
    );
    return () => animation.cancel();
  }, [kind, result]);

  return { target, onClick };
}

export function ActionFeedback({ kind, result, message, children }: {
  kind: "decision" | "approval";
  result: string | number | null;
  message: ReactNode;
  children: ReactNode;
}) {
  const { target, onClick } = useActionFeedback(kind, result);
  return (
    <div className="contents" onClickCapture={event => {
      if (event.target instanceof Element && event.target.closest("button[type=submit]")) onClick(event);
    }}>
      <div role="status" className={kind === "decision" ? "mb-2 empty:mb-0" : "text-sm text-muted-foreground"}>
        {message && <span ref={target} className="inline-block">{message}</span>}
      </div>
      {children}
    </div>
  );
}
