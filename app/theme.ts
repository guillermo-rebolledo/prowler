export const themeCookie = "prowler-theme";

export const themeGroups = [
  { label: "Prowler", options: [
    { value: "system", label: "System" },
    { value: "prowler", label: "Prowler Light" },
  ] },
  { label: "Standard", options: [
    { value: "standard-light", label: "Standard Light" },
    { value: "standard-dark", label: "Standard Dark" },
  ] },
  { label: "Catppuccin", options: [
    { value: "latte", label: "Catppuccin Latte" },
    { value: "mocha", label: "Catppuccin Mocha" },
  ] },
] as const;

type ThemeOption = (typeof themeGroups)[number]["options"][number];
export type Theme = ThemeOption["value"];
export const themes = themeGroups.flatMap<ThemeOption>(({ options }) => options);
