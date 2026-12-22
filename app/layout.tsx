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
      <body>
        <header className="masthead">
          <div className="wrap">
            <span className="wordmark">Prowler</span>
            <nav aria-label="Sections">
              <Link href="/">Opportunities</Link>
              <Link href="/profile">Candidate Profile</Link>
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
