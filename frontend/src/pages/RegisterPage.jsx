import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Check, Eye, EyeOff } from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo.jsx';
import { Button } from '../components/ui/Button.jsx';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton.jsx';
import { Input } from '../components/ui/Primitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { normalizeApiError } from '../utils/errors.js';

const PASSWORD_RULES = [
  { test: (v) => v.length >= 8, label: 'At least 8 characters' },
  { test: (v) => /[A-Z]/.test(v), label: 'One uppercase letter' },
  { test: (v) => /[a-z]/.test(v), label: 'One lowercase letter' },
  { test: (v) => /\d/.test(v), label: 'One number' },
  { test: (v) => /[^A-Za-z\d]/.test(v), label: 'One special character' }
];

export function RegisterPage() {
  const { register, loginWithGoogle, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const validate = () => {
    const next = {};
    if (name.trim().length < 2) next.name = 'Name must be at least 2 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Enter a valid email address.';
    if (!PASSWORD_RULES.every((r) => r.test(password))) {
      next.password = 'Password must meet all security requirements below.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    if (!validate()) return;

    setSubmitting(true);
    try {
      await register({ name: name.trim(), email: email.trim().toLowerCase(), password });
      navigate('/', { replace: true });
    } catch (err) {
      const normalized = normalizeApiError(err);
      setServerError(normalized.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-nexus-canvas p-6">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <BrandLogo theme="light" />
        </div>
        <div className="bg-white border border-nexus-border rounded-lg shadow-card p-6 sm:p-8">
          <h1 className="text-xl font-semibold text-nexus-text tracking-tight">Create account</h1>
          <p className="text-sm text-nexus-muted mt-1">
            Public registration provisions a least-privilege <strong>Analyst</strong> account.
          </p>

          {serverError && (
            <div role="alert" className="mt-4 p-3 rounded-md border border-red-200 bg-red-50 text-xs text-red-800">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            <Input
              id="reg-name"
              label="Full name"
              autoComplete="name"
              placeholder="Aarav Sharma"
              value={name}
              error={errors.name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              id="reg-email"
              label="Email address"
              type="email"
              autoComplete="email"
              placeholder="name@organization.org"
              value={email}
              error={errors.email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              id="reg-password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Create a strong password"
              value={password}
              error={errors.password}
              onChange={(e) => setPassword(e.target.value)}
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

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
              {PASSWORD_RULES.map((rule) => {
                const ok = rule.test(password);
                return (
                  <li key={rule.label} className={`flex items-center gap-1.5 ${ok ? 'text-nexus-success' : 'text-nexus-muted'}`}>
                    <Check className={`h-3 w-3 shrink-0 ${ok ? 'opacity-100' : 'opacity-30'}`} aria-hidden="true" />
                    <span>{rule.label}</span>
                  </li>
                );
              })}
            </ul>

            <Button type="submit" loading={submitting} className="w-full" size="lg">
              Create Analyst Account
            </Button>
          </form>

          <div className="mt-5 pt-4 border-t border-nexus-border space-y-3">
            <GoogleSignInButton
              text="signup_with"
              disabled={submitting}
              onCredential={async (idToken) => {
                setServerError('');
                setSubmitting(true);
                try {
                  await loginWithGoogle(idToken);
                  navigate('/', { replace: true });
                } catch (err) {
                  setServerError(normalizeApiError(err).message);
                } finally {
                  setSubmitting(false);
                }
              }}
            />
            <p className="text-center text-xs text-nexus-muted">
              Already have an account?{' '}
              <Link to="/login" className="font-medium text-nexus-primary hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
export default RegisterPage;
