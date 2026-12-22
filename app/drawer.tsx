"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

export function Drawer({ closeUrl, children }: { closeUrl: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function close() {
    router.replace(closeUrl, { scroll: false });
  }

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-labelledby="opportunity-title"
      onCancel={(event) => { event.preventDefault(); close(); }}
    >
      <div className="drawer-bar">
        <span>Opportunity details</span>
        <button type="button" className="secondary" onClick={close}>Close</button>
      </div>
      {children}
    </dialog>
  );
}
