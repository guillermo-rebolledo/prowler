export const themeCookie = "prowler-theme";

export const themes = [
  { value: "system", label: "System" },
  { value: "prowler", label: "Prowler Light" },
  { value: "latte", label: "Catppuccin Latte" },
  { value: "mocha", label: "Catppuccin Mocha" },
] as const;

export type Theme = (typeof themes)[number]["value"];
