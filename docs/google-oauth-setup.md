# Google Sign-In Setup Guide (Day 11 — Google Identity Services)

NEXUS LMIS verifies Google ID tokens strictly on the API Gateway (`POST /api/auth/google`) using `google-auth-library`. The frontend uses Google Identity Services (`https://accounts.google.com/gsi/client`) to render Google's official Sign-In button and forward the resulting ID token to `authenticateWithGoogleIdToken()`.

> **Security Rule:** **Never** place a Google OAuth client secret in `VITE_*` variables or frontend source code. The ID-token callback flow requires **only** the public Web Client ID.

## Google Cloud Console Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Navigate to **Google Auth Platform → Consent Screen**, configure the app name (`NEXUS LMIS`), support email, audience (External / Testing), and add your test user email addresses.
3. Navigate to **Google Auth Platform → Clients → Create Client → Web application**.
4. Under **Authorized JavaScript origins**, add:
   - `http://localhost:3000` (Docker Nginx frontend and Vite dev server)
   - Your production HTTPS origin separately when deploying.
5. Copy the generated **Client ID** (`*.apps.googleusercontent.com`). Do **not** add any redirect URI for the ID-token callback flow.

## Environment Configuration

Set the **exact same** public Client ID in both backend and frontend configuration (in local `.env`, **never** committed to Git):

```env
GOOGLE_CLIENT_ID=<your-id>.apps.googleusercontent.com
VITE_GOOGLE_CLIENT_ID=<your-id>.apps.googleusercontent.com
```

Because `VITE_*` variables are baked into the static bundle at build time, rebuild the frontend container after updating `VITE_GOOGLE_CLIENT_ID`:

```powershell
docker compose up --build -d frontend api-gateway
```

## Fallback Behavior When Unconfigured
When `VITE_GOOGLE_CLIENT_ID` is empty, `GoogleSignInButton` displays an explicit unavailable notice instead of rendering a fake button. Password login and registration continue working normally.

## Session & Logout Semantics
- Google authenticates identity; NEXUS LMIS issues its own short-lived in-memory JWT + `HttpOnly; SameSite=Strict` refresh cookie.
- Signing out of NEXUS clears the NEXUS session and calls `disableAutoSelect()`, but does **not** sign the user out of their entire Google account.
