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
          <div className="mx-auto flex min-h-16 w-full max-w-6xl flex-wrap items-center gap-x-9 gap-y-1 px-4 pt-3 sm:px-8 sm:py-0">
            <span className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
                <ScanEye aria-hidden className="size-5" />
              </span>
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
