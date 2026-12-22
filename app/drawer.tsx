"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export function Drawer({ closeUrl, returnFocusId, fallbackFocusId, title, subtitle, children }: {
  closeUrl: string;
  returnFocusId: string;
  fallbackFocusId: string;
  title: string;
  subtitle: string;
  children: ReactNode;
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
          <SheetClose render={<Button variant="outline" />}>Close</SheetClose>
        </div>
        <div className="min-h-0 overflow-y-auto px-4 pb-8 sm:px-6">
          <SheetHeader className="gap-2 px-0 py-5">
            <SheetTitle className="font-editorial text-3xl leading-tight font-normal wrap-anywhere sm:text-5xl">{title}</SheetTitle>
            <SheetDescription className="wrap-anywhere">{subtitle}</SheetDescription>
          </SheetHeader>
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
