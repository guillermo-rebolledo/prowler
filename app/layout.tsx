import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ScanEye } from "lucide-react";
import { Sections } from "./sections";
import { themes, themeCookie } from "./theme";
import { ThemeSelect } from "./theme-select";
import type { ReactNode } from "react";
import "./styles.css";

export const metadata: Metadata = {
  title: "Prowler",
  description: "Personal job scouting",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const savedTheme = (await cookies()).get(themeCookie)?.value;
  const theme = themes.find(({ value }) => value === savedTheme)?.value ?? "system";

  return (
    <html lang="en" data-theme={theme}>
      <body className="font-sans">
        <header className="border-b bg-card">
          <div className="mx-auto flex min-h-16 w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2">
            <span className="flex items-center gap-2 text-xl font-bold tracking-tight">
              <ScanEye aria-hidden className="size-6 text-primary" />
              Prowler
            </span>
            <Sections>
              <ThemeSelect theme={theme} />
            </Sections>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
