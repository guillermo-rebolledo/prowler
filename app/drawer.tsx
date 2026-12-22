"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export function Drawer({ closeUrl, returnFocusId, fallbackFocusId, title, subtitle, footer, children }: {
  closeUrl: string;
  returnFocusId: string;
  fallbackFocusId: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  const router = useRouter();

  return (
    <Sheet defaultOpen disablePointerDismissal onOpenChangeComplete={(open) => {
      if (!open) router.replace(closeUrl, { scroll: false });
    }}>
      <SheetContent
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl motion-reduce:transition-none"
        showCloseButton={false}
        finalFocus={() => document.getElementById(returnFocusId) ?? document.getElementById(fallbackFocusId)}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 border-b px-4 py-3 sm:px-6">
          <span className="text-muted-foreground">Opportunity details</span>
          <SheetClose render={<Button variant="ghost" />}><X aria-hidden />Close</SheetClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 sm:px-6">
          <SheetHeader className="gap-2 px-0 py-5">
            <SheetTitle className="font-editorial text-3xl leading-tight font-normal wrap-anywhere sm:text-4xl">{title}</SheetTitle>
            <SheetDescription className="wrap-anywhere">{subtitle}</SheetDescription>
          </SheetHeader>
          {children}
        </div>
        <div className="shrink-0 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          {footer}
        </div>
      </SheetContent>
    </Sheet>
  );
}
