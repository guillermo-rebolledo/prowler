import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./styles.css";

export const metadata: Metadata = {
  title: "Prowler",
  description: "Personal job scouting",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <header className="border-b bg-card">
          <div className="mx-auto flex min-h-16 w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2">
            <span className="text-lg font-bold tracking-tight">Prowler</span>
            <nav aria-label="Sections" className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-semibold text-muted-foreground">
              <Link className="py-1 underline-offset-4 hover:text-primary hover:underline" href="/">Opportunities</Link>
              <Link className="py-1 underline-offset-4 hover:text-primary hover:underline" href="/profile">Candidate Profile</Link>
              <Link className="py-1 underline-offset-4 hover:text-primary hover:underline" href="/settings">Settings</Link>
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
