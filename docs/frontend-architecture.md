# Frontend Architecture & Design System (Day 10)

## 1. Overview
The NEXUS LMIS frontend is a responsive enterprise intelligence dashboard built with **React 18**, **Vite 6**, **Tailwind CSS v3**, **React Router v6**, **Axios**, **TanStack Query v5**, **Recharts**, and **Lucide React**.

## 2. Design System & Visual Identity
Defined in [tokens.css](../frontend/src/styles/tokens.css) and [tailwind.config.js](../frontend/tailwind.config.js):
- **Brand mark:** Original geometric vector logo ([BrandLogo.jsx](../frontend/src/components/ui/BrandLogo.jsx)) — zero government emblems.
- **Palette:** Midnight Navy sidebar (`#0B1220`), Blue primary (`#2563EB`), Teal intelligence/forecast (`#0D9488`), Canvas (`#F8FAFC`), Surface (`#FFFFFF`), Border (`#E2E8F0`), Text (`#0F172A` / `#64748B`), Semantic (`#16A34A`, `#D97706`, `#DC2626`).
- **Accessibility:** Semantic HTML, visible focus outlines, `tabular-nums` alignment, keyboard/Escape dismissal for menus and mobile drawer, and `@media (prefers-reduced-motion: reduce)`.

## 3. Routing & Pages (Code-Split via `React.lazy`)

| Route | Component | Status |
| :--- | :--- | :--- |
| `/login` | `LoginPage` | Implemented (email/password; Day 11 note for Google Sign-In) |
| `/register` | `RegisterPage` | Implemented (provisions least-privilege `analyst` role) |
| `/` | `OverviewPage` | Implemented (protected) |
| `/demand` | `LabourDemandPage` | Implemented (protected) |
| `/supply` | `SkillSupplyPage` | Implemented (protected — separated pools & compatible funnel ratios) |
| `/forecasting` | `ForecastingPage` | Implemented (protected — 3m/6m, retrospective & exploratory interval disclosures, `h=1/3/6` evaluation) |
| `/skill-gaps` | `SkillGapsPage` | Implemented (protected — heuristic mismatch indicators, observed vs assumed supply) |
| `/settings` | `SettingsPage` | Implemented (protected — profile, RBAC permissions, deep health snapshot) |
| `/geography` | `GeographyPage` | Implemented (Leaflet marker map, approx. HQ coords, 8 metric layers, drilldown, accessible table; lazy `map-*.js`) |
| `/alerts` | `AlertsPage` | Implemented (full-result summaries, severity/type filters, read-only detail panel, non-emergency framing) |
| `/recommendations` | `RecommendationsPage` | Implemented (conditional gross seat equivalents, denominators, formula-escaped CSV export) |
| `/data-sources` | `DataSourcesPage` | Implemented (live MongoDB counts via `GET /api/analytics/data-sources` + unconnected official sources) |

## 4. Authentication & Session Strategy
- Short-lived JWT access tokens live **strictly in JS memory** (`apiClient.js`).
- Refresh tokens are transmitted exclusively via `HttpOnly; SameSite=Strict; Path=/api/auth` cookies — **zero `localStorage` or `sessionStorage` persistence**.
- Boot-time session restoration and concurrent `401` handling share a **single-flight `POST /api/auth/refresh`** promise to prevent token-rotation races and infinite loops.
- Logout calls `POST /api/auth/logout`, clears the in-memory token, and executes `queryClient.clear()`.
- `authenticateWithGoogleIdToken()` is prepared in `authService.js` for **Day 11** (no fake button on Day 10).

## 5. Same-Origin API Proxy & Caching
- **Docker:** `frontend/nginx.conf` proxies `/api/*` → `http://api-gateway:5000/api/*` (preserving `Origin`, `Cookie`, `Set-Cookie`, `X-Forwarded-*`, and SPA fallback `try_files`). Default `VITE_API_BASE_URL` is `/api` (zero `localhost:5000` hardcoded in production bundles).
- **Local Dev:** `frontend/vite.config.js` proxies `/api` → `http://localhost:5000`.
- **Server State:** TanStack Query v5 handles client-side caching (`staleTime`, request cancellation via `AbortSignal`, bounded non-auth retries), distinct from Redis server-side caching.

## 6. Day 12 Handoff
- Prometheus/Grafana observability & persistent ingestion worker deployment config.
- Configure real `GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID` and run live Google Sign-In acceptance.
- Complete final cross-viewport live browser QA (including real-device mobile menu touch check, logout back-nav, and post-fix screenshots) and full security/demo verification.
