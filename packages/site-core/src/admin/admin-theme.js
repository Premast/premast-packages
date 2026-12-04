/**
 * Default admin design tokens. Clients can override any of these
 * via `createSiteConfig({ admin: { theme: { ... } } })`.
 */
export const defaultAdminTokens = {
  bg: "#0a0a0a",
  bgSubtle: "#101010",
  surface: "#141414",
  surfaceRaised: "#1a1a1a",
  text: "#e4e4e7",
  textMuted: "#a6a6a6",
  border: "rgba(255, 255, 255, 0.08)",
  borderStrong: "rgba(255, 255, 255, 0.14)",
  borderSecondary: "rgba(255, 255, 255, 0.06)",
  accent: "#5e6ad2",
  accentOnAccent: "#f4f4f5",
  accentMuted: "rgba(94, 106, 210, 0.35)",
  fill: "rgba(255, 255, 255, 0.06)",
  navItemInactive: "#a6a6a6",
  buttonRadius: 8,
  fontSans:
    'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
};

/**
 * Light admin tokens: calm, low-saturation surfaces (white panels on a
 * soft grey page), with the accent kept for the primary action. Pick
 * them with `createSiteConfig({ admin: { mode: "light" } })`.
 */
export const lightAdminTokens = {
  mode: "light",
  bg: "#f6f6f7",
  bgSubtle: "#efeff1",
  surface: "#ffffff",
  surfaceRaised: "#ffffff",
  text: "#18181b",
  textMuted: "#6b6b73",
  border: "rgba(9, 9, 11, 0.12)",
  borderStrong: "rgba(9, 9, 11, 0.2)",
  borderSecondary: "rgba(9, 9, 11, 0.07)",
  accent: "#2563eb",
  accentOnAccent: "#ffffff",
  accentMuted: "rgba(37, 99, 235, 0.12)",
  fill: "rgba(9, 9, 11, 0.05)",
  navItemInactive: "#52525b",
};

/**
 * Merge client overrides into admin tokens.
 * The actual Ant Design theme object is built at render time inside
 * AdminAppLayout using the client's antd instance (avoids dual-context issues).
 *
 * `mode`: "dark" (default) or "light". Overrides apply on top of the
 * mode's tokens.
 */
export function mergeAdminTokens(overrides = {}, mode = "dark") {
  const base = mode === "light" ? { ...defaultAdminTokens, ...lightAdminTokens } : { ...defaultAdminTokens, mode: "dark" };
  return { ...base, ...overrides };
}
