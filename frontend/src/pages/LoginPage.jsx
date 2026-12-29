import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo.jsx';
import { Button } from '../components/ui/Button.jsx';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton.jsx';
import { Input } from '../components/ui/Primitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { normalizeApiError } from '../utils/errors.js';

export function LoginPage() {
  const { login, loginWithGoogle, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = location.state?.from || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={destination} replace />;
  }

  const validate = () => {
    const next = {};
    if (!email.trim()) next.email = 'Email address is required.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Enter a valid email address.';
    if (!password) next.password = 'Password is required.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      await login({ email: email.trim().toLowerCase(), password });
      navigate(destination, { replace: true });
    } catch (err) {
      const normalized = normalizeApiError(err);
      setServerError(normalized.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-nexus-canvas">
      <div className="hidden lg:flex lg:w-[46%] flex-col justify-between bg-nexus-sidebar text-white p-10 xl:p-14">
        <BrandLogo theme="dark" />
        <div className="max-w-md">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-300 mb-3">
            Decision Intelligence Platform
          </p>
          <h1 className="text-3xl font-semibold tracking-tight leading-snug">
            Bridging India&apos;s Skills Today with Tomorrow&apos;s Workforce Demand.
          </h1>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed">
            Analyse district-trade demand, separate certified supply from training capacity, evaluate baseline time-series forecasts, and review explainable mismatch indicators.
          </p>
          <div className="mt-8 space-y-3 border-t border-white/10 pt-6 text-xs text-slate-300">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
              <span>Short-lived JWT access tokens + HttpOnly rotating refresh sessions</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Lock className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
              <span>Role-based access enforced server-side via API Gateway</span>
            </div>
          </div>
        </div>
        <p className="text-[11px] text-slate-400">
          Pilot analytics environment using synthetic demonstration data (Punjab, Haryana, Delhi). Not an official government portal.
        </p>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden mb-8">
            <BrandLogo theme="light" />
          </div>

          <div className="bg-white border border-nexus-border rounded-lg shadow-card p-6 sm:p-8">
            <h2 className="text-xl font-semibold text-nexus-text tracking-tight">Sign in</h2>
            <p className="text-sm text-nexus-muted mt-1">
              Access your labour-market intelligence workspace.
            </p>

            {serverError && (
              <div role="alert" className="mt-4 p-3 rounded-md border border-red-200 bg-red-50 text-xs text-red-800">
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
              <Input
                id="login-email"
                label="Email address"
                type="email"
                autoComplete="email"
                placeholder="name@organization.org"
                value={email}
                error={errors.email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
                }}
              />

              <Input
                id="login-password"
                label="Password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                error={errors.password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
                }}
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="p-1 text-slate-400 hover:text-nexus-text"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
              />

              <Button type="submit" loading={submitting} className="w-full" size="lg">
                Sign in to Dashboard
              </Button>
            </form>

            <div className="mt-5 pt-4 border-t border-nexus-border space-y-3">
              <div className="relative text-center">
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  Or continue with Google
                </span>
              </div>
              <GoogleSignInButton
                text="signin_with"
                disabled={submitting}
                onCredential={async (idToken) => {
                  setServerError('');
                  setSubmitting(true);
                  try {
                    await loginWithGoogle(idToken);
                    navigate(destination, { replace: true });
                  } catch (err) {
                    setServerError(normalizeApiError(err).message);
                  } finally {
                    setSubmitting(false);
                  }
                }}
              />
              <p className="text-xs text-nexus-muted text-center">
                Don&apos;t have an account?{' '}
                <Link to="/register" className="font-medium text-nexus-primary hover:underline">
                  Create analyst account
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
export default LoginPage;
