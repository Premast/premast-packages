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

/**
 * CSS for the light admin's page editor. The site's own theme files (theme/tokens.js + theme/puck.css, from the
 * starter) paint Puck with the dark `--theme-*` variables, so in light mode the editor's panels stayed dark while
 * Ant Design inside them went light: dark text on a dark panel (premast.com check-in, ENG-2018).
 * Light mode sets those variables to the light tokens, gives Puck back its own light greys, and sets the few
 * `--pm-admin-*` colours admin parts use (each falls back to its dark value, so the dark admin is unchanged).
 */
export function lightEditorCss(t = lightAdminTokens) {
  const v = { ...defaultAdminTokens, ...lightAdminTokens, ...t };
  const theme = {
    "--theme-bg": v.bg,
    "--theme-bg-subtle": v.bgSubtle,
    "--theme-surface": v.surface,
    "--theme-surface-raised": v.surfaceRaised,
    "--theme-text": v.text,
    "--theme-text-muted": v.textMuted,
    "--theme-text-tertiary": v.textTertiary ?? "#a1a1aa",
    "--theme-border": v.border,
    "--theme-border-strong": v.borderStrong,
    "--theme-border-dashed": v.borderStrong,
    "--theme-accent": v.accent,
    "--theme-accent-on-accent": v.accentOnAccent,
    "--theme-accent-muted": v.accentMuted,
    "--theme-grid": "rgba(9, 9, 11, 0.04)",
    "--theme-fill": v.fill,
    "--theme-placeholder-stripe": "rgba(9, 9, 11, 0.04)",
    "--theme-shadow-offset": "rgba(9, 9, 11, 0.08)",
    "--pm-admin-drawer-border": v.border,
    "--pm-admin-drawer-bg": v.surface,
    "--pm-admin-drawer-text": v.textMuted,
    "--pm-admin-drawer-hover-border": v.accent,
    "--pm-admin-drawer-hover-bg": v.accentMuted,
    "--pm-admin-identity-bg": v.bg,
    "--pm-admin-identity-border": v.border,
  };
  // Puck's own light palette (@puckeditor/core :root), which the starter's dark puck.css remaps.
  const puck = {
    "--puck-color-grey-01": "#181818",
    "--puck-color-grey-02": "#292929",
    "--puck-color-grey-03": "#404040",
    "--puck-color-grey-04": "#5a5a5a",
    "--puck-color-grey-05": "#767676",
    "--puck-color-grey-06": "#949494",
    "--puck-color-grey-07": "#ababab",
    "--puck-color-grey-08": "#c3c3c3",
    "--puck-color-grey-09": "#dcdcdc",
    "--puck-color-grey-10": "#efefef",
    "--puck-color-grey-11": "#f5f5f5",
    "--puck-color-grey-12": "#fafafa",
    "--puck-color-white": "#ffffff",
    "--puck-color-black": v.text,
  };
  const block = (o) => Object.entries(o).map(([k, val]) => `${k}:${val}`).join(";");
  // :root:root and html .puck-theme outrank the site's :root and .puck-theme rules, wherever they load.
  return (
    `:root:root{${block(theme)}}` +
    `html .puck-theme,html .puck-theme [data-puck-entry]{${block(puck)}}` +
    // the canvas a step darker than the page preview on it, as in Puck's own light look
    `html .puck-theme [class*="PuckCanvas-root"]{background:${v.bg}!important}`
  );
}
