"use client";

import { useState } from "react";
import { themes, themeCookie, type Theme } from "./theme";

export function ThemeSelect({ theme }: { theme: Theme }) {
  const [selectedTheme, setSelectedTheme] = useState(theme);

  return (
    <label className="ml-auto min-w-0">
      <span className="sr-only">Theme</span>
      <select
        className="h-8 max-w-full rounded-lg border border-input bg-card px-2 text-base text-card-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:text-sm"
        value={selectedTheme}
        onChange={(event) => {
          const theme = themes.find(({ value }) => value === event.currentTarget.value);
          if (!theme) return;
          const secure = window.location.protocol === "https:" ? "; Secure" : "";
          document.cookie = `${themeCookie}=${theme.value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
          document.documentElement.dataset.theme = theme.value;
          setSelectedTheme(theme.value);
        }}
      >
        {themes.map(({ value, label }) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
    </label>
  );
}
