import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const configuredClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

let gisScriptPromise = null;
let initializedClientId = null;
let activeGisCallback = null;

function loadGoogleIdentityScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!gisScriptPromise) {
    gisScriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${GIS_SCRIPT_SRC}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve(window.google?.accounts?.id));
        existing.addEventListener('error', () => reject(new Error('Google Identity script failed to load')));
        return;
      }
      const script = document.createElement('script');
      script.src = GIS_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (window.google?.accounts?.id) resolve(window.google.accounts.id);
        else reject(new Error('Google Identity Services unavailable after load'));
      };
      script.onerror = () => {
        gisScriptPromise = null;
        reject(new Error('Google Sign-In script could not be loaded'));
      };
      document.head.appendChild(script);
    });
  }
  return gisScriptPromise;
}

export function resetGoogleScriptCacheForTests() {
  gisScriptPromise = null;
  initializedClientId = null;
  activeGisCallback = null;
}

/**
 * Official Google Identity Services (ID-token) Sign-In button.
 * - Never fakes a Google button when VITE_GOOGLE_CLIENT_ID is unconfigured.
 * - Never trusts decoded tokens client-side; passes raw credential straight to backend POST /api/auth/google.
 * - Never stores Google ID tokens in localStorage or sessionStorage.
 * - Initializes GIS exactly once per clientId to avoid duplicate initialization warnings across route switches.
 */
export function GoogleSignInButton({
  clientId = configuredClientId,
  onCredential,
  onError,
  text = 'signin_with',
  disabled = false
}) {
  const containerRef = useRef(null);
  const [status, setStatus] = useState(clientId ? 'loading' : 'unconfigured');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!clientId) {
      setStatus('unconfigured');
      return undefined;
    }

    let cancelled = false;
    setStatus('loading');
    setErrorMsg('');

    const handleResponse = (response) => {
      if (cancelled) return;
      const credential = response?.credential;
      if (!credential || typeof credential !== 'string') {
        const msg = 'Google Sign-In was cancelled or returned no credential.';
        setErrorMsg(msg);
        onError?.(new Error(msg));
        return;
      }
      Promise.resolve(onCredential?.(credential)).catch((err) => {
        if (!cancelled) {
          setErrorMsg(err?.message || 'Google authentication failed.');
        }
      });
    };

    loadGoogleIdentityScript()
      .then((gisId) => {
        if (cancelled || !gisId || !containerRef.current) return;
        activeGisCallback = handleResponse;
        if (initializedClientId !== clientId) {
          gisId.initialize({
            client_id: clientId,
            auto_select: false,
            cancel_on_tap_outside: true,
            callback: (response) => activeGisCallback?.(response)
          });
          initializedClientId = clientId;
        }
        containerRef.current.innerHTML = '';
        gisId.renderButton(containerRef.current, {
          theme: 'outline',
          size: 'large',
          shape: 'rectangular',
          text,
          width: Math.min(360, containerRef.current.clientWidth || 320)
        });
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err?.message || 'Google Sign-In script failed to load.';
        setStatus('error');
        setErrorMsg(msg);
        onError?.(err);
      });

    return () => {
      cancelled = true;
      if (activeGisCallback === handleResponse) {
        activeGisCallback = null;
      }
    };
  }, [clientId, text, onCredential, onError]);

  if (status === 'unconfigured') {
    return (
      <div
        role="status"
        className="text-[11px] text-slate-600 bg-slate-50 border border-nexus-border rounded-md px-3 py-2 text-center"
      >
        Google Sign-In is unavailable because <code className="text-[10px]">VITE_GOOGLE_CLIENT_ID</code> is not configured in this environment. Use email and password above.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        aria-disabled={disabled}
        className={`flex justify-center min-h-[42px] ${disabled ? 'pointer-events-none opacity-60' : ''}`}
      />
      {status === 'loading' && (
        <p className="text-[11px] text-nexus-muted text-center">Loading Google Sign-In…</p>
      )}
      {status === 'error' && (
        <div role="alert" className="flex items-start gap-2 text-[11px] text-red-800 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
