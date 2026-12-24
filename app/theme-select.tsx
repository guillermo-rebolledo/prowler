"use client";

import { Menu } from "@base-ui/react/menu";
import { Check, ChevronRight, Palette } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { themeGroups, themes, themeCookie, type Theme } from "./theme";

const popupClass = "max-w-(--available-width) rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md";
const itemClass = "flex min-h-8 min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground";

export function ThemeSelect({ theme }: { theme: Theme }) {
  const [selectedTheme, setSelectedTheme] = useState(theme);

  function selectTheme(value: unknown) {
    const selection = themes.find((theme) => theme.value === value);
    if (!selection) return;

    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${themeCookie}=${selection.value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    document.documentElement.dataset.theme = selection.value;
    setSelectedTheme(selection.value);
  }

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Theme"
        title="Theme"
        render={<Button variant="ghost" size="icon" className="border-0 text-foreground pointer-coarse:size-11" />}
      >
        <Palette aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={6}>
          <Menu.Popup className={popupClass}>
            {themeGroups.map(({ label, options }) => (
              <Menu.SubmenuRoot key={label}>
                <Menu.SubmenuTrigger className={itemClass}>
                  <span className="flex-1">{label}</span>
                  <ChevronRight aria-hidden className="size-4 shrink-0" />
                </Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner align="start" sideOffset={6}>
                    <Menu.Popup className={popupClass}>
                      <Menu.RadioGroup aria-label={label} value={selectedTheme} onValueChange={selectTheme}>
                        {options.map(({ value, label }) => (
                          <Menu.RadioItem key={value} value={value} closeOnClick className={itemClass}>
                            <span className="grid size-4 shrink-0 place-items-center" aria-hidden>
                              <Menu.RadioItemIndicator><Check className="size-4" /></Menu.RadioItemIndicator>
                            </span>
                            {label}
                          </Menu.RadioItem>
                        ))}
                      </Menu.RadioGroup>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
