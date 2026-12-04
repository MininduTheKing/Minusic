import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Database,
  Disc3,
  HardDrive,
  Heart,
  KeyRound,
  LayoutDashboard,
  ListMusic,
  LogOut,
  Music2,
  Play,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { adminApi, getAdminToken, setAdminToken } from '../api';
import type {
  AdminActivityEvent,
  AdminAnalytics,
  AdminCacheResponse,
  AdminOverview,
  AdminUserDetail,
  AdminUserSummary,
} from '../types';

type AdminTab = 'overview' | 'users' | 'activity' | 'analytics' | 'cache';

function formatRelative(iso: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

function formatDate(iso: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminDashboard() {
  const [adminUser, setAdminUser] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Login form
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Dashboard data
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userSort, setUserSort] = useState<'recent' | 'plays' | 'active' | 'name'>('recent');

  const [events, setEvents] = useState<AdminActivityEvent[]>([]);
  const [activitySearch, setActivitySearch] = useState('');
  const [activityTypeFilter, setActivityTypeFilter] = useState<'all' | 'play' | 'signup' | 'playlist_created'>('all');

  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [cacheData, setCacheData] = useState<AdminCacheResponse | null>(null);
  const [syncingCache, setSyncingCache] = useState(false);

  // User detail drawer
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userDetail, setUserDetail] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [ov, us, act, an, ch] = await Promise.all([
        adminApi.overview(),
        adminApi.users(userSearch, userSort),
        adminApi.activity(80, undefined, activitySearch),
        adminApi.analytics(12),
        adminApi.cache(),
      ]);
      setOverview(ov);
      setUsers(us.users);
      setEvents(act.events);
      setAnalytics(an);
      setCacheData(ch);
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load admin data.');
    } finally {
      setLoading(false);
    }
  }, [userSearch, userSort, activitySearch]);

  useEffect(() => {
    let active = true;
    const token = getAdminToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    adminApi
      .me()
      .then((res) => {
        if (active) setAdminUser(res.admin.username);
      })
      .catch(() => {
        setAdminToken(null);
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (adminUser) {
      void loadDashboard();
    }
  }, [adminUser, loadDashboard]);

  const openUserDetail = async (userId: string) => {
    setSelectedUserId(userId);
    setUserDetail(null);
    setDetailLoading(true);
    setNewPassword('');
    setActionMsg('');
    setConfirmDelete(false);
    try {
      const detail = await adminApi.userDetail(userId);
      setUserDetail(detail);
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Failed to load user.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const res = await adminApi.login(username.trim(), password);
      setAdminToken(res.token);
      setAdminUser(res.admin.username);
      setPassword('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    setAdminToken(null);
    setAdminUser(null);
    setOverview(null);
    setUsers([]);
    setEvents([]);
    setAnalytics(null);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId || newPassword.length < 6) return;
    setActionMsg('');
    try {
      await adminApi.resetUserPassword(selectedUserId, newPassword);
      setNewPassword('');
      setActionMsg('Password updated successfully.');
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Failed to update password.');
    }
  };

  const handleDeleteUser = async () => {
    if (!selectedUserId) return;
    setActionMsg('');
    try {
      await adminApi.deleteUser(selectedUserId);
      setSelectedUserId(null);
      setUserDetail(null);
      void loadDashboard();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Failed to delete user.');
    }
  };

  const filteredEvents = useMemo(() => {
    if (activityTypeFilter === 'all') return events;
    return events.filter((e) => e.type === activityTypeFilter);
  }, [events, activityTypeFilter]);

  const maxDailyPlays = useMemo(() => {
    if (!overview?.daily_activity?.length) return 1;
    return Math.max(1, ...overview.daily_activity.map((d) => d.plays));
  }, [overview]);

  if (checkingAuth) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#0B0D0C] text-[#E6EDE3]">
        <img src="/assets/minusic-mark.svg" alt="Minusic" className="h-9 w-9 animate-pulse" />
      </div>
    );
  }

  if (!adminUser) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#0B0D0C] px-4 text-[#E6EDE3]">
        <div className="w-full max-w-md rounded-2xl border border-[#2C312E] bg-[#121413] p-8 shadow-2xl">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#8FB59E]/15 text-[#8FB59E]">
                <Shield size={20} strokeWidth={1.6} />
              </div>
              <div>
                <h1 className="text-[19px] font-semibold tracking-tight">Minusic Admin</h1>
                <p className="text-[12px] text-[#6F7872]">Operations &amp; User Telemetry</p>
              </div>
            </div>
            <a
              href="/"
              className="flex items-center gap-1.5 rounded-full border border-[#2C312E] px-3 py-1.5 text-[12px] text-[#A3ACA5] hover:border-[#8FB59E]/50 hover:text-[#E6EDE3] transition-colors"
            >
              <ArrowLeft size={13} />
              <span>Player</span>
            </a>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#A3ACA5]">
                Admin Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoFocus
                className="h-11 w-full rounded-xl border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
                placeholder="admin"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#A3ACA5]">
                Admin Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-11 w-full rounded-xl border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
                placeholder="••••••••••••"
              />
            </div>

            {loginError && (
              <div className="rounded-xl border border-[#C98A82]/30 bg-[#C98A82]/10 px-3.5 py-2.5 text-[13px] text-[#C98A82]">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-[#8FB59E] text-[14px] font-semibold text-[#0B0D0C] hover:bg-[#A6C7B3] disabled:opacity-50 transition-colors"
            >
              {loggingIn ? 'Signing in…' : 'Sign in to Admin'}
            </button>
          </form>

          <p className="mt-5 text-[11px] leading-relaxed text-[#6F7872]">
            Configured via <code className="text-[#A3ACA5]">MINUSIC_ADMIN_USERNAME</code> and{' '}
            <code className="text-[#A3ACA5]">MINUSIC_ADMIN_PASSWORD</code> on the backend.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#0B0D0C] text-[#E6EDE3]">
      {/* Top Header */}
      <header className="shrink-0 z-30 border-b border-[#2C312E] bg-[#121413]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#8FB59E]/15 text-[#8FB59E]">
              <Shield size={18} strokeWidth={1.6} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[16px] font-semibold tracking-tight">Minusic Admin</span>
                {overview && (
                  <span className="rounded-full bg-[#1A1D1B] border border-[#2C312E] px-2 py-0.5 text-[11px] font-medium text-[#8FB59E]">
                    {overview.storage_mode === 'turso' ? 'Turso DB' : 'Local SQLite'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#6F7872]">
                Signed in as <span className="text-[#A3ACA5]">{adminUser}</span>
                {lastUpdated ? ` · Updated ${lastUpdated}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3.5 py-1.5 text-[12px] text-[#E6EDE3] hover:bg-[#242825] disabled:opacity-50 transition-colors"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <a
              href="/"
              className="flex items-center gap-1.5 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3.5 py-1.5 text-[12px] text-[#A3ACA5] hover:text-[#E6EDE3] hover:bg-[#242825] transition-colors"
            >
              <ArrowLeft size={13} />
              <span>Player</span>
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1.5 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3.5 py-1.5 text-[12px] text-[#A3ACA5] hover:text-[#C98A82] hover:bg-[#242825] transition-colors"
            >
              <LogOut size={13} />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-5 pb-2">
          {(
            [
              { id: 'overview', label: 'Overview', icon: LayoutDashboard },
              { id: 'users', label: `Users (${users.length})`, icon: Users },
              { id: 'activity', label: 'Activity Feed', icon: Activity },
              { id: 'analytics', label: 'Top Content', icon: BarChart3 },
              {
                id: 'cache',
                label: `Audio Cache (${cacheData?.items.length ?? 0})`,
                icon: HardDrive,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#242825] text-[#8FB59E]'
                    : 'text-[#A3ACA5] hover:bg-[#1A1D1B] hover:text-[#E6EDE3]'
                }`}
              >
                <Icon size={15} strokeWidth={1.6} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden overscroll-y-contain">
        <div className="mx-auto max-w-7xl px-4 sm:px-5 py-6">
        {errorMsg && (
          <div className="mb-5 rounded-xl border border-[#C98A82]/30 bg-[#C98A82]/10 px-4 py-3 text-[13px] text-[#C98A82]">
            {errorMsg}
          </div>
        )}

        {/* OVERVIEW TAB */}
        {tab === 'overview' && overview && (
          <div className="space-y-6">
            {/* KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <div className="flex items-center justify-between text-[#A3ACA5]">
                  <span className="text-[12px] font-medium uppercase tracking-wider">Total Users</span>
                  <Users size={16} className="text-[#8FB59E]" />
                </div>
                <p className="mt-2 text-3xl font-semibold tracking-tight">{overview.users.total}</p>
                <p className="mt-1.5 text-[12px] text-[#6F7872]">
                  +{overview.users.new_7d} this week · {overview.users.google} Google / {overview.users.password} Password
                </p>
              </div>

              <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <div className="flex items-center justify-between text-[#A3ACA5]">
                  <span className="text-[12px] font-medium uppercase tracking-wider">Active Listeners</span>
                  <Activity size={16} className="text-[#8FB59E]" />
                </div>
                <p className="mt-2 text-3xl font-semibold tracking-tight">
                  {overview.users.dau} <span className="text-[14px] font-normal text-[#6F7872]">DAU</span>
                </p>
                <p className="mt-1.5 text-[12px] text-[#6F7872]">
                  {overview.users.wau} WAU · {overview.users.mau} MAU
                </p>
              </div>

              <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <div className="flex items-center justify-between text-[#A3ACA5]">
                  <span className="text-[12px] font-medium uppercase tracking-wider">Total Streams</span>
                  <Play size={16} className="text-[#8FB59E]" />
                </div>
                <p className="mt-2 text-3xl font-semibold tracking-tight">{overview.streams.total}</p>
                <p className="mt-1.5 text-[12px] text-[#6F7872]">
                  {overview.streams.last_24h} in 24h · {overview.streams.last_7d} in 7d
                </p>
              </div>

              <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <div className="flex items-center justify-between text-[#A3ACA5]">
                  <span className="text-[12px] font-medium uppercase tracking-wider">Library Assets</span>
                  <ListMusic size={16} className="text-[#8FB59E]" />
                </div>
                <p className="mt-2 text-3xl font-semibold tracking-tight">{overview.library.playlists}</p>
                <p className="mt-1.5 text-[12px] text-[#6F7872]">
                  playlists · {overview.library.likes} likes · {overview.library.favorite_artists} followed artists
                </p>
              </div>
            </div>

            {/* 14-Day Chart + System Health */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2 rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-[15px] font-semibold">14-Day Streaming Activity</h2>
                    <p className="text-[12px] text-[#6F7872]">Daily track plays across all users</p>
                  </div>
                </div>
                <div className="flex h-44 items-end gap-2 pt-4">
                  {overview.daily_activity.map((day) => {
                    const pct = Math.max(4, Math.round((day.plays / maxDailyPlays) * 100));
                    return (
                      <div key={day.date} className="group relative flex flex-1 flex-col items-center gap-1.5 h-full justify-end">
                        <div className="pointer-events-none absolute -top-9 hidden rounded-lg border border-[#2C312E] bg-[#1A1D1B] px-2 py-1 text-[11px] text-[#E6EDE3] shadow-lg group-hover:block whitespace-nowrap z-10">
                          {day.date}: {day.plays} plays · {day.active_users} users
                        </div>
                        <div
                          style={{ height: `${day.plays === 0 ? 4 : pct}%` }}
                          className={`w-full rounded-t-md transition-all ${
                            day.plays > 0
                              ? 'bg-[#8FB59E]/80 group-hover:bg-[#8FB59E]'
                              : 'bg-[#242825]'
                          }`}
                        />
                        <span className="text-[10px] text-[#6F7872] hidden sm:block">
                          {day.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <h2 className="text-[15px] font-semibold">System &amp; Runtime</h2>
                <p className="mb-4 text-[12px] text-[#6F7872]">Backend environment status</p>
                <div className="space-y-3 text-[13px]">
                  <div className="flex items-center justify-between rounded-xl bg-[#1A1D1B] px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-[#A3ACA5]">
                      <Database size={14} className="text-[#8FB59E]" />
                      Database
                    </span>
                    <span className="font-medium text-[#E6EDE3]">
                      {overview.storage_mode === 'turso' ? 'Turso (libSQL)' : 'Local SQLite'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-[#1A1D1B] px-3.5 py-2.5">
                    <span className="text-[#A3ACA5]">Google OAuth</span>
                    <span
                      className={`font-medium ${
                        overview.runtime.google_oauth_enabled ? 'text-[#8FB59E]' : 'text-[#6F7872]'
                      }`}
                    >
                      {overview.runtime.google_oauth_enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-[#1A1D1B] px-3.5 py-2.5">
                    <span className="text-[#A3ACA5]">YT Cookies</span>
                    <span
                      className={`font-medium ${
                        overview.runtime.yt_cookies_configured ? 'text-[#8FB59E]' : 'text-[#6F7872]'
                      }`}
                    >
                      {overview.runtime.yt_cookies_configured ? 'Configured' : 'Not Set'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-[#1A1D1B] px-3.5 py-2.5">
                    <span className="text-[#A3ACA5]">Max Concurrent Extractions</span>
                    <span className="font-medium text-[#E6EDE3]">
                      {overview.runtime.max_concurrent_extractions}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Recent Activity Preview */}
            <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[15px] font-semibold">Recent Activity</h2>
                <button
                  type="button"
                  onClick={() => setTab('activity')}
                  className="text-[12px] font-medium text-[#8FB59E] hover:underline"
                >
                  View all →
                </button>
              </div>
              {events.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-[#6F7872]">No activity recorded yet.</p>
              ) : (
                <div className="divide-y divide-[#2C312E]/60">
                  {events.slice(0, 8).map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold text-[#0B0D0C]"
                          style={{ backgroundColor: ev.avatar_color }}
                        >
                          {(ev.display_name || ev.username).slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] text-[#E6EDE3]">
                            <span className="font-medium">{ev.display_name}</span>{' '}
                            <span className="text-[#6F7872]">
                              {ev.type === 'play'
                                ? 'played'
                                : ev.type === 'playlist_created'
                                ? 'created playlist'
                                : 'signed up'}
                            </span>{' '}
                            <span className="font-medium text-[#E6EDE3]">{ev.title}</span>
                          </p>
                          <p className="truncate text-[11px] text-[#6F7872]">{ev.subtitle}</p>
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] text-[#6F7872]">
                        {formatRelative(ev.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* USERS TAB */}
        {tab === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6F7872]"
                />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search username, display name, or email…"
                  className="h-10 w-full rounded-full border border-[#2C312E] bg-[#1A1D1B] pl-9 pr-4 text-[13px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
                />
              </div>
              <select
                value={userSort}
                onChange={(e) => setUserSort(e.target.value as typeof userSort)}
                className="h-10 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-4 text-[13px] text-[#E6EDE3] focus:border-[#8FB59E] focus:outline-none"
              >
                <option value="recent">Sort: Newest</option>
                <option value="active">Sort: Recently Active</option>
                <option value="plays">Sort: Most Plays</option>
                <option value="name">Sort: Name</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[#2C312E] bg-[#121413]">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#2C312E] text-[11px] uppercase tracking-wider text-[#6F7872]">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Auth</th>
                    <th className="px-4 py-3 text-right">Plays</th>
                    <th className="px-4 py-3 text-right">Likes</th>
                    <th className="px-4 py-3 text-right">Playlists</th>
                    <th className="px-4 py-3">Last Active</th>
                    <th className="px-4 py-3">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2C312E]/60">
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-[#6F7872]">
                        No users found.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr
                        key={u.id}
                        onClick={() => void openUserDetail(u.id)}
                        className="cursor-pointer hover:bg-[#1A1D1B] transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {u.avatar_url ? (
                              <img
                                src={u.avatar_url}
                                alt=""
                                className="h-8 w-8 rounded-full object-cover"
                              />
                            ) : (
                              <div
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold text-[#0B0D0C]"
                                style={{ backgroundColor: u.avatar_color }}
                              >
                                {(u.display_name || u.username).slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <p className="font-medium text-[#E6EDE3]">{u.display_name}</p>
                              <p className="text-[11px] text-[#6F7872]">
                                @{u.username}
                                {u.email ? ` · ${u.email}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                              u.auth_method === 'google'
                                ? 'bg-[#8FB59E]/15 text-[#8FB59E]'
                                : 'bg-[#242825] text-[#A3ACA5]'
                            }`}
                          >
                            {u.auth_method}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-medium">{u.plays_count}</td>
                        <td className="px-4 py-3 text-right text-[#A3ACA5]">{u.likes_count}</td>
                        <td className="px-4 py-3 text-right text-[#A3ACA5]">{u.playlists_count}</td>
                        <td className="px-4 py-3 text-[#A3ACA5]">{formatRelative(u.last_active_at)}</td>
                        <td className="px-4 py-3 text-[#6F7872]">{formatRelative(u.created_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ACTIVITY TAB */}
        {tab === 'activity' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6F7872]"
                />
                <input
                  type="text"
                  value={activitySearch}
                  onChange={(e) => setActivitySearch(e.target.value)}
                  placeholder="Filter activity by user, song, or artist…"
                  className="h-10 w-full rounded-full border border-[#2C312E] bg-[#1A1D1B] pl-9 pr-4 text-[13px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'play', label: 'Streams' },
                    { id: 'playlist_created', label: 'Playlists' },
                    { id: 'signup', label: 'Signups' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActivityTypeFilter(f.id)}
                    className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                      activityTypeFilter === f.id
                        ? 'bg-[#8FB59E] text-[#0B0D0C]'
                        : 'bg-[#1A1D1B] text-[#A3ACA5] hover:text-[#E6EDE3]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#2C312E] bg-[#121413] divide-y divide-[#2C312E]/60">
              {filteredEvents.length === 0 ? (
                <p className="py-12 text-center text-[13px] text-[#6F7872]">No matching activity.</p>
              ) : (
                filteredEvents.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-4 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1A1D1B] text-[#8FB59E]">
                        {ev.type === 'play' ? (
                          <Music2 size={16} />
                        ) : ev.type === 'playlist_created' ? (
                          <ListMusic size={16} />
                        ) : (
                          <UserPlus size={16} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[13px]">
                          <button
                            type="button"
                            onClick={() => void openUserDetail(ev.user_id)}
                            className="font-semibold text-[#8FB59E] hover:underline"
                          >
                            {ev.display_name}
                          </button>{' '}
                          <span className="text-[#A3ACA5]">
                            {ev.type === 'play'
                              ? 'streamed'
                              : ev.type === 'playlist_created'
                              ? 'created playlist'
                              : 'registered'}
                          </span>{' '}
                          <span className="font-medium text-[#E6EDE3]">{ev.title}</span>
                        </p>
                        <p className="truncate text-[11px] text-[#6F7872]">{ev.subtitle}</p>
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#6F7872]" title={formatDate(ev.timestamp)}>
                      {formatRelative(ev.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ANALYTICS TAB */}
        {tab === 'analytics' && analytics && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Top Tracks */}
            <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
              <div className="mb-4 flex items-center gap-2">
                <Disc3 size={17} className="text-[#8FB59E]" />
                <h2 className="text-[15px] font-semibold">Top Played Tracks</h2>
              </div>
              {analytics.top_tracks.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-[#6F7872]">No play history yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {analytics.top_tracks.map((t, i) => (
                    <div
                      key={t.video_id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-[#1A1D1B] px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="w-5 text-center text-[12px] font-semibold text-[#6F7872]">
                          {i + 1}
                        </span>
                        {t.thumbnail ? (
                          <img src={t.thumbnail} alt="" className="h-9 w-9 rounded-md object-cover" />
                        ) : (
                          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#242825] text-[#6F7872]">
                            <Music2 size={14} />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-[#E6EDE3]">{t.title}</p>
                          <p className="truncate text-[11px] text-[#6F7872]">{t.artist}</p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[13px] font-semibold text-[#8FB59E]">{t.plays} plays</p>
                        <p className="text-[11px] text-[#6F7872]">
                          {t.unique_listeners} {t.unique_listeners === 1 ? 'listener' : 'listeners'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Top Artists & Playlists */}
            <div className="space-y-6">
              <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Heart size={17} className="text-[#8FB59E]" />
                  <h2 className="text-[15px] font-semibold">Top Artists</h2>
                </div>
                {analytics.top_artists.length === 0 ? (
                  <p className="py-4 text-center text-[13px] text-[#6F7872]">No artist data yet.</p>
                ) : (
                  <div className="space-y-2">
                    {analytics.top_artists.slice(0, 6).map((a, i) => (
                      <div
                        key={a.artist}
                        className="flex items-center justify-between rounded-xl bg-[#1A1D1B] px-3.5 py-2"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 text-center text-[12px] font-semibold text-[#6F7872]">
                            {i + 1}
                          </span>
                          <span className="truncate text-[13px] font-medium text-[#E6EDE3]">
                            {a.artist}
                          </span>
                        </div>
                        <span className="text-[12px] text-[#8FB59E] font-medium">
                          {a.plays} plays · {a.unique_listeners} users
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <div className="mb-4 flex items-center gap-2">
                  <ListMusic size={17} className="text-[#8FB59E]" />
                  <h2 className="text-[15px] font-semibold">Largest Playlists</h2>
                </div>
                {analytics.top_playlists.length === 0 ? (
                  <p className="py-4 text-center text-[13px] text-[#6F7872]">No playlists yet.</p>
                ) : (
                  <div className="space-y-2">
                    {analytics.top_playlists.slice(0, 6).map((pl) => (
                      <div
                        key={pl.id}
                        className="flex items-center justify-between rounded-xl bg-[#1A1D1B] px-3.5 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-[#E6EDE3]">{pl.name}</p>
                          <p className="text-[11px] text-[#6F7872]">
                            by {pl.owner_display_name || pl.owner_username || pl.user_id}
                          </p>
                        </div>
                        <span className="shrink-0 text-[12px] font-medium text-[#A3ACA5]">
                          {pl.track_count} tracks
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* AUDIO CACHE TAB */}
        {tab === 'cache' && cacheData && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2C312E] bg-[#121413] px-5 py-3.5">
              <div className="text-[12px] text-[#A3ACA5]">
                <span className="font-medium text-[#E6EDE3]">Smart LRU Policy:</span>{' '}
                Retains most-played tracks, top songs from top artists, recent repeats, and upcoming 4 queue tracks. Unused tracks outside these are pruned automatically.
                {cacheData.sync_stats?.last_checked_at ? (
                  <span className="ml-2 text-[#6F7872]">
                    · Last check: {new Date(cacheData.sync_stats.last_checked_at * 1000).toLocaleTimeString()}
                    {cacheData.sync_stats.evicted_unused > 0
                      ? ` (${cacheData.sync_stats.evicted_unused} unused removed)`
                      : ''}
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                disabled={syncingCache}
                onClick={async () => {
                  setSyncingCache(true);
                  try {
                    await adminApi.syncCache();
                    const fresh = await adminApi.cache();
                    setCacheData(fresh);
                  } finally {
                    setSyncingCache(false);
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg bg-[#242825] px-3 py-1.5 text-[12px] font-medium text-[#8FB59E] hover:bg-[#2C312E] disabled:opacity-50 transition-colors"
              >
                <RefreshCw size={13} className={syncingCache ? 'animate-spin' : ''} />
                <span>{syncingCache ? 'Syncing…' : 'Sync & Prune Now'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#6F7872]">
                  Cached Songs
                </span>
                <p className="mt-1.5 text-2xl font-semibold text-[#E6EDE3]">
                  {cacheData.items.length}
                </p>
              </div>
              <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#6F7872]">
                  Disk Used
                </span>
                <p className="mt-1.5 text-2xl font-semibold text-[#8FB59E]">
                  {(cacheData.total_bytes / (1024 * 1024)).toFixed(1)} MB
                </p>
              </div>
              <div className="rounded-2xl border border-[#2C312E] bg-[#121413] p-5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#6F7872]">
                  LRU Cap
                </span>
                <p className="mt-1.5 text-2xl font-semibold text-[#E6EDE3]">
                  {(cacheData.max_bytes / (1024 * 1024 * 1024)).toFixed(1)} GB
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[#2C312E] bg-[#121413]">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#2C312E] text-[11px] uppercase tracking-wider text-[#6F7872]">
                  <tr>
                    <th className="px-4 py-3">Track</th>
                    <th className="px-4 py-3">Retention Reason</th>
                    <th className="px-4 py-3 text-right">Plays</th>
                    <th className="px-4 py-3 text-right">Size</th>
                    <th className="px-4 py-3">Last Accessed</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2C312E]/60">
                  {cacheData.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[#6F7872]">
                        No tracks cached on disk yet. Songs cache automatically as they finish streaming or via background smart warming.
                      </td>
                    </tr>
                  ) : (
                    cacheData.items.map((item) => (
                      <tr key={item.video_id} className="hover:bg-[#1A1D1B] transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {item.thumbnail ? (
                              <img
                                src={item.thumbnail}
                                alt=""
                                className="h-9 w-9 rounded-md object-cover bg-[#1A1D1B]"
                              />
                            ) : (
                              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#1A1D1B] text-[#6F7872]">
                                <Music2 size={14} />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[#E6EDE3]">{item.title}</p>
                              <p className="truncate text-[11px] text-[#6F7872]">
                                {item.artist || item.video_id} · {item.content_type}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {(item.reasons && item.reasons.length > 0 ? item.reasons : ['Cached']).map((reason) => (
                              <span
                                key={reason}
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                  item.deserving
                                    ? 'bg-[#8FB59E]/15 text-[#8FB59E]'
                                    : 'bg-[#242825] text-[#A3ACA5]'
                                }`}
                              >
                                {reason}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right text-[#A3ACA5]">
                          {item.play_count ?? 0}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-[#E6EDE3]">
                          {(item.size_bytes / (1024 * 1024)).toFixed(2)} MB
                        </td>
                        <td className="px-4 py-3 text-[#A3ACA5]">
                          {formatRelative(item.last_accessed)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await adminApi.deleteCacheItem(item.video_id);
                              setCacheData((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      items: prev.items.filter((i) => i.video_id !== item.video_id),
                                      total_bytes: Math.max(0, prev.total_bytes - item.size_bytes),
                                    }
                                  : prev
                              );
                            }}
                            className="rounded-lg px-2.5 py-1 text-[11px] text-[#A3ACA5] hover:bg-[#242825] hover:text-[#C98A82] transition-colors"
                          >
                            Evict
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </div>
      </main>

      {/* USER DETAIL MODAL / DRAWER */}
      {selectedUserId && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
          <div className="flex h-full w-full max-w-lg flex-col border-l border-[#2C312E] bg-[#121413] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2C312E] px-5 py-4">
              <h3 className="text-[16px] font-semibold">User Details</h3>
              <button
                type="button"
                onClick={() => setSelectedUserId(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {detailLoading ? (
                <div className="space-y-3">
                  <div className="h-20 rounded-xl bg-[#1A1D1B] animate-pulse" />
                  <div className="h-32 rounded-xl bg-[#1A1D1B] animate-pulse" />
                </div>
              ) : userDetail ? (
                <>
                  <div className="flex items-center gap-3.5 rounded-2xl bg-[#1A1D1B] p-4">
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[16px] font-semibold text-[#0B0D0C]"
                      style={{ backgroundColor: userDetail.user.avatar_color }}
                    >
                      {(userDetail.user.display_name || userDetail.user.username)
                        .slice(0, 1)
                        .toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[16px] font-semibold truncate">{userDetail.user.display_name}</p>
                      <p className="text-[12px] text-[#A3ACA5] truncate">
                        @{userDetail.user.username}
                        {userDetail.user.email ? ` · ${userDetail.user.email}` : ''}
                      </p>
                      <p className="mt-1 text-[11px] text-[#6F7872]">
                        Joined {formatDate(userDetail.user.created_at)} · Last active{' '}
                        {formatRelative(userDetail.user.last_active_at)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className="rounded-xl bg-[#1A1D1B] p-3">
                      <p className="text-lg font-semibold">{userDetail.user.plays_count}</p>
                      <p className="text-[11px] text-[#6F7872]">Plays</p>
                    </div>
                    <div className="rounded-xl bg-[#1A1D1B] p-3">
                      <p className="text-lg font-semibold">{userDetail.user.likes_count}</p>
                      <p className="text-[11px] text-[#6F7872]">Liked</p>
                    </div>
                    <div className="rounded-xl bg-[#1A1D1B] p-3">
                      <p className="text-lg font-semibold">{userDetail.user.playlists_count}</p>
                      <p className="text-[11px] text-[#6F7872]">Playlists</p>
                    </div>
                  </div>

                  {/* Playlists */}
                  <div>
                    <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-[#6F7872]">
                      Playlists ({userDetail.playlists.length})
                    </h4>
                    {userDetail.playlists.length === 0 ? (
                      <p className="text-[12px] text-[#6F7872]">No playlists created.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {userDetail.playlists.map((pl) => (
                          <div
                            key={pl.id}
                            className="flex items-center justify-between rounded-lg bg-[#1A1D1B] px-3 py-2 text-[12px]"
                          >
                            <span className="font-medium text-[#E6EDE3]">{pl.name}</span>
                            <span className="text-[#6F7872]">{pl.track_count} tracks</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Recent Plays */}
                  <div>
                    <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-[#6F7872]">
                      Recent Streams ({userDetail.recent_plays.length})
                    </h4>
                    {userDetail.recent_plays.length === 0 ? (
                      <p className="text-[12px] text-[#6F7872]">No play history yet.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                        {userDetail.recent_plays.map((p, idx) => (
                          <div
                            key={`${p.video_id}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[#1A1D1B] px-3 py-2 text-[12px]"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[#E6EDE3]">{p.title}</p>
                              <p className="truncate text-[11px] text-[#6F7872]">{p.artist}</p>
                            </div>
                            <span className="shrink-0 text-[11px] text-[#6F7872]">
                              {formatRelative(p.played_at)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Admin Actions */}
                  <div className="space-y-3 border-t border-[#2C312E] pt-4">
                    <h4 className="text-[12px] font-semibold uppercase tracking-wider text-[#6F7872]">
                      Admin Actions
                    </h4>

                    <form onSubmit={handleResetPassword} className="flex gap-2">
                      <div className="relative flex-1">
                        <KeyRound
                          size={14}
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6F7872]"
                        />
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          minLength={6}
                          placeholder="New password (min 6 chars)"
                          className="h-9 w-full rounded-lg border border-[#2C312E] bg-[#1A1D1B] pl-8 pr-3 text-[12px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={newPassword.length < 6}
                        className="h-9 rounded-lg bg-[#242825] px-3 text-[12px] font-medium text-[#E6EDE3] hover:bg-[#2C312E] disabled:opacity-40"
                      >
                        Reset
                      </button>
                    </form>

                    {actionMsg && (
                      <div className="flex items-center gap-2 rounded-lg bg-[#8FB59E]/15 px-3 py-2 text-[12px] text-[#8FB59E]">
                        <CheckCircle2 size={14} />
                        <span>{actionMsg}</span>
                      </div>
                    )}

                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#C98A82]/30 bg-[#C98A82]/10 py-2 text-[12px] font-medium text-[#C98A82] hover:bg-[#C98A82]/20"
                      >
                        <Trash2 size={14} />
                        <span>Delete User Account</span>
                      </button>
                    ) : (
                      <div className="rounded-lg border border-[#C98A82]/40 bg-[#C98A82]/10 p-3 space-y-2">
                        <p className="text-[12px] text-[#E6EDE3]">
                          Permanently delete <strong>@{userDetail.user.username}</strong> and all their playlists, likes, and history?
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleDeleteUser()}
                            className="flex-1 rounded-lg bg-[#C98A82] py-1.5 text-[12px] font-semibold text-[#0B0D0C]"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(false)}
                            className="flex-1 rounded-lg bg-[#242825] py-1.5 text-[12px] text-[#E6EDE3]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-[13px] text-[#C98A82]">{actionMsg || 'User not found.'}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
