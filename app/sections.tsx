"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const sections = [
  ["/", "Opportunities"],
  ["/profile", "Candidate Profile"],
  ["/settings", "Settings"],
] as const;

export function Sections({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Sections" className="flex w-full items-center justify-between gap-1 text-sm font-medium text-muted-foreground sm:w-auto sm:gap-2">
      {sections.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className="rounded-lg px-1.5 py-2 text-[13px] max-[360px]:px-1 max-[360px]:text-xs hover:bg-muted hover:text-primary aria-[current=page]:bg-secondary aria-[current=page]:font-semibold aria-[current=page]:text-primary sm:px-3 sm:text-sm"
        >
          {label}
        </Link>
      ))}
      {children}
    </nav>
  );
}
