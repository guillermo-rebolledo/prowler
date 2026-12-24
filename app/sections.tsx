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
    <nav aria-label="Sections" className="flex min-w-0 flex-1 basis-full items-center justify-between gap-1 text-sm font-medium text-muted-foreground sm:basis-0 sm:justify-start sm:gap-5">
      {sections.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className="relative flex min-h-11 items-center text-xs whitespace-nowrap hover:text-foreground focus-visible:-outline-offset-3 aria-[current=page]:font-semibold aria-[current=page]:text-primary aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0 aria-[current=page]:after:bottom-0 aria-[current=page]:after:h-0.5 aria-[current=page]:after:rounded-full aria-[current=page]:after:bg-current min-[361px]:px-1 min-[361px]:text-[13px] min-[361px]:after:inset-x-1 sm:min-h-16 sm:text-sm"
        >
          {label}
        </Link>
      ))}
      <div className="ml-auto">{children}</div>
    </nav>
  );
}
