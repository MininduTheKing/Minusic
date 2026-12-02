import { useEffect, useRef, useState } from 'react';
import type { UserProfile } from '../types';
import { api, setAuthToken } from '../api';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

interface AuthScreenProps {
  hasUsers: boolean;
  googleClientId: string;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthScreen({ hasUsers, googleClientId, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>(hasUsers ? 'login' : 'register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!googleClientId) return;

    const initGsi = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async ({ credential }) => {
          setError(null);
          setLoading(true);
          try {
            const res = await api.googleLogin(credential);
            setAuthToken(res.token);
            onAuthenticated(res.user);
          } catch (err: any) {
            setError(err?.message || 'Google sign-in failed.');
          } finally {
            setLoading(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        width: 380,
        text: 'continue_with',
        locale: 'en',
      });
    };

    if (window.google?.accounts?.id) {
      initGsi();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    document.head.appendChild(script);
  }, [googleClientId, onAuthenticated]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await api.register(username.trim(), displayName.trim(), password)
          : await api.login(username.trim(), password);
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      let msg = 'Authentication failed. Please check your details.';
      try {
        const parsed = JSON.parse(err?.message || '');
        if (parsed?.detail) msg = parsed.detail;
      } catch {
        if (err?.message) msg = err.message;
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex h-dvh w-screen items-center justify-center bg-[#0B0D0C] px-4 py-3 text-[#E6EDE3] overflow-hidden">
      {/* Subtle forest glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          background:
            'radial-gradient(circle at 25% 25%, rgba(143,181,158,0.14), transparent 55%), radial-gradient(circle at 80% 75%, rgba(107,152,160,0.12), transparent 55%)',
        }}
      />

      <div className="animate-pop-in relative z-10 w-full max-w-[400px] rounded-2xl border border-[#2C312E] bg-[#121413]/95 px-5 py-5 sm:px-7 sm:py-6 shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
        <div className="mb-4 flex flex-col items-center text-center">
          <img
            src="/assets/minusic-logo-horizontal.svg"
            alt="Minusic"
            className="mb-2.5 h-6 sm:h-7 w-auto"
          />
          <h1
            className="text-[22px] sm:text-[26px] font-semibold leading-tight text-[#E6EDE3]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {mode === 'login' ? 'Welcome back' : 'Create your space'}
          </h1>
          <p className="mt-1 text-[12px] sm:text-[13px] text-[#A3ACA5]">
            {mode === 'login'
              ? 'Your private playlists, liked songs, and mixes.'
              : hasUsers
              ? 'Private playlists, likes, and listening history.'
              : 'Existing playlists & likes save to this first account.'}
          </p>
        </div>

        {/* Minusic-Themed Google Social Login */}
        <div className="mb-3.5 relative h-10 w-full">
          <button
            type="button"
            onClick={() => {
              if (!googleClientId) {
                setError(
                  'To enable Google Sign-In, set MINUSIC_GOOGLE_CLIENT_ID in the backend environment with your free Google OAuth Client ID.'
                );
              }
            }}
            className="flex h-10 w-full items-center justify-center gap-2.5 rounded-full border border-[#2C312E] bg-[#1A1D1B] text-[13px] sm:text-[14px] font-medium text-[#E6EDE3] hover:border-[#8FB59E]/50 hover:bg-[#242825] active:scale-[0.99] transition-all"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          {googleClientId && (
            <div
              ref={googleBtnRef}
              className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-full opacity-[0.001]"
            />
          )}
        </div>

        {/* Divider */}
        <div className="mb-3.5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#2C312E]" />
          <span className="text-[11px] uppercase tracking-[0.08em] text-[#6F7872]">or</span>
          <div className="h-px flex-1 bg-[#2C312E]" />
        </div>

        {/* Mode Toggle */}
        <div className="mb-3.5 grid grid-cols-2 rounded-full border border-[#2C312E] bg-[#1A1D1B] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-full py-1 text-[13px] font-medium transition-colors ${
              mode === 'login' ? 'bg-[#242825] text-[#8FB59E]' : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-full py-1 text-[13px] font-medium transition-colors ${
              mode === 'register'
                ? 'bg-[#242825] text-[#8FB59E]'
                : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
            }`}
          >
            Create account
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-lg border border-[#C98A82]/30 bg-[#C98A82]/10 px-3 py-2 text-[12px] text-[#E6EDE3]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className={mode === 'register' ? 'grid grid-cols-2 gap-2.5' : ''}>
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
                Username
              </label>
              <input
                type="text"
                required
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="mathew123"
                className="h-9 sm:h-10 w-full rounded-lg border border-[#2C312E] bg-[#1A1D1B] px-3 text-[13px] sm:text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none transition-colors"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-[11px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
                  Display name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Mathew Tray"
                  className="h-9 sm:h-10 w-full rounded-lg border border-[#2C312E] bg-[#1A1D1B] px-3 text-[13px] sm:text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none transition-colors"
                />
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
              Password
            </label>
            <input
              type="password"
              required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="h-9 sm:h-10 w-full rounded-lg border border-[#2C312E] bg-[#1A1D1B] px-3 text-[13px] sm:text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !username.trim() || !password}
            className="mt-1 h-10 w-full rounded-full bg-[#8FB59E] text-[14px] font-medium text-[#0B0D0C] hover:bg-[#A6C7B3] active:scale-[0.99] disabled:opacity-40 transition-all"
          >
            {loading
              ? 'One moment…'
              : mode === 'login'
              ? 'Sign in'
              : 'Create account & enter'}
          </button>
        </form>
      </div>
    </div>
  );
}
