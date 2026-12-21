// Layout & sidebar
export { AdminAppLayout } from "./components/AdminAppLayout.jsx";
export { AdminSidebar } from "./components/AdminSidebar.jsx";
export { AdminErrorBoundary } from "./components/AdminErrorBoundary.jsx";
export { AdminPageHeader, AdminPageBody } from "./components/AdminPageHeader.jsx";

// Puck config context (client-safe)
export { PuckConfigProvider, usePuckConfig, usePuckConfigOptional } from "./PuckConfigContext.jsx";

// Auth components
export { AuthWrapper } from "./components/auth/AuthWrapper.jsx";
export { LoginPage } from "./components/auth/LoginPage.jsx";
export { SetupPage } from "./components/auth/SetupPage.jsx";

// Admin page resolver (used by the catch-all route)
export { resolveAdminPage } from "./resolve-page.js";

// Theme
export { defaultAdminTokens, lightAdminTokens, mergeAdminTokens } from "./admin-theme.js";
