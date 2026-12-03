import { useEffect, useState } from 'react';
import { Check, KeyRound, LogOut, Pencil, X } from 'lucide-react';
import { api } from '../api';
import type { UserProfile } from '../types';
import { ProfileAvatar } from './ProfileAvatar';

interface ProfileModalProps {
  open: boolean;
  user: UserProfile;
  likesCount: number;
  playlistsCount: number;
  onClose: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
}

export function ProfileModal({
  open,
  user,
  likesCount,
  playlistsCount,
  onClose,
  onUserUpdated,
  onLogout,
}: ProfileModalProps) {
  const [visible, setVisible] = useState(open);
  const [closing, setClosing] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [displayName, setDisplayName] = useState(user.display_name);
  const [editingUsername, setEditingUsername] = useState(false);
  const [username, setUsername] = useState(user.username);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (open) {
      setVisible(true);
      setClosing(false);
      setDisplayName(user.display_name);
      setUsername(user.username);
      setEditingName(false);
      setEditingUsername(false);
      setProfileError(null);
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg(null);
    } else if (visible) {
      setClosing(true);
      const t = setTimeout(() => {
        setVisible(false);
        setClosing(false);
      }, 150);
      return () => clearTimeout(t);
    }
  }, [open, user.display_name, user.username, visible]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!visible) return null;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setProfileError(null);
    try {
      const res = await api.updateProfile({ display_name: displayName.trim() });
      onUserUpdated(res.user);
      setEditingName(false);
    } catch (err: any) {
      setProfileError(err?.message || 'Could not update display name.');
    }
  };

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = username.trim().toLowerCase();
    if (!clean) return;
    setProfileError(null);
    try {
      const res = await api.updateProfile({ username: clean });
      onUserUpdated(res.user);
      setEditingUsername(false);
    } catch (err: any) {
      let msg = 'Could not update username.';
      try {
        const parsed = JSON.parse(err?.message || '');
        if (parsed?.detail) msg = parsed.detail;
      } catch {}
      setProfileError(msg);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 4 || savingPw) return;
    setSavingPw(true);
    setPwMsg(null);
    try {
      const res = await api.setAppPassword(newPassword, currentPassword);
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg({
        ok: true,
        text: `App password saved! You can now sign in anywhere with @${res.user.username}.`,
      });
    } catch (err: any) {
      let msg = 'Could not update password.';
      try {
        const parsed = JSON.parse(err?.message || '');
        if (parsed?.detail) msg = parsed.detail;
      } catch {}
      setPwMsg({ ok: false, text: msg });
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 ${
        closing ? 'animate-backdrop-out' : 'animate-backdrop-in'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        className={`w-full max-w-md rounded-2xl border border-[#2C312E] bg-[#121413] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.65)] ${
          closing ? 'animate-pop-out' : 'animate-pop-in'
        }`}
      >
        {/* Spotify-style gradient profile header */}
        <div
          className="relative px-6 pt-6 pb-5"
          style={{
            background: 'linear-gradient(135deg, rgba(47,74,60,0.85) 0%, rgba(18,20,19,0.95) 100%)',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-[#0B0D0C]/40 text-[#E6EDE3]/80 hover:bg-[#0B0D0C]/70 hover:text-[#E6EDE3] transition-colors"
          >
            <X size={17} strokeWidth={1.5} />
          </button>

          <div className="flex items-center gap-4">
            <div className="scale-125 origin-left mr-2">
              <ProfileAvatar name={user.display_name} avatarUrl={user.avatar_url} size="md" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#A6C7B3]">
                Profile
              </span>
              {editingName ? (
                <form onSubmit={handleSaveName} className="mt-1 flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="h-8 w-44 rounded-lg border border-[#8FB59E]/50 bg-[#0B0D0C]/60 px-2.5 text-[15px] text-[#E6EDE3] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Save display name"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8FB59E] text-[#0B0D0C]"
                  >
                    <Check size={15} />
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  <h2
                    id="profile-modal-title"
                    className="truncate text-[24px] font-semibold leading-tight text-[#E6EDE3]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {user.display_name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setEditingName(true)}
                    aria-label="Edit display name"
                    className="text-[#A3ACA5] hover:text-[#E6EDE3] transition-colors"
                  >
                    <Pencil size={13} />
                  </button>
                </div>
              )}
              {editingUsername ? (
                <form onSubmit={handleSaveUsername} className="mt-1 flex items-center gap-1.5">
                  <span className="text-[12px] text-[#A3ACA5]">@</span>
                  <input
                    type="text"
                    autoFocus
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="h-7 w-36 rounded-lg border border-[#8FB59E]/50 bg-[#0B0D0C]/60 px-2 text-[12px] text-[#E6EDE3] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Save username"
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#8FB59E] text-[#0B0D0C]"
                  >
                    <Check size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingUsername(false);
                      setUsername(user.username);
                      setProfileError(null);
                    }}
                    aria-label="Cancel"
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[#A3ACA5] hover:text-[#E6EDE3]"
                  >
                    <X size={13} />
                  </button>
                </form>
              ) : (
                <div className="mt-0.5 flex items-center gap-1.5">
                  <p className="truncate text-[12px] text-[#A3ACA5]">
                    @{user.username}
                    {user.email ? ` · ${user.email}` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => setEditingUsername(true)}
                    aria-label="Edit username"
                    className="text-[#A3ACA5] hover:text-[#E6EDE3] transition-colors"
                  >
                    <Pencil size={11} />
                  </button>
                </div>
              )}
              {profileError && (
                <p className="mt-1 text-[11px] text-[#C98A82]">{profileError}</p>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-4 text-[12px] text-[#E6EDE3]/80">
            <span>
              <strong className="text-[#E6EDE3]">{playlistsCount}</strong> Playlists
            </span>
            <span className="text-[#6F7872]">•</span>
            <span>
              <strong className="text-[#E6EDE3]">{likesCount}</strong> Liked Songs
            </span>
          </div>
        </div>

        {/* Body: App Password for Google / LAN Mobile Login */}
        <div className="p-6 space-y-5">
          <div className="rounded-xl border border-[#2C312E] bg-[#1A1D1B]/70 p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-medium text-[#E6EDE3]">
                <KeyRound size={15} className="text-[#8FB59E]" />
                <span>App Password</span>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  user.has_password
                    ? 'bg-[#8FB59E]/15 text-[#8FB59E]'
                    : 'bg-[#CBB27A]/15 text-[#CBB27A]'
                }`}
              >
                {user.has_password ? 'Active' : 'Not set'}
              </span>
            </div>

            <p className="mb-3 text-[12px] text-[#A3ACA5] leading-relaxed">
              {user.has_password
                ? `Sign in on any device (including mobile LAN) using @${user.username} and this password.`
                : `Set an app password so you can sign into this account on mobile LAN (192.168.1.2) using @${user.username}.`}
            </p>

            {pwMsg && (
              <div
                className={`mb-3 rounded-lg border px-3 py-2 text-[12px] ${
                  pwMsg.ok
                    ? 'border-[#8FB59E]/30 bg-[#8FB59E]/10 text-[#E6EDE3]'
                    : 'border-[#C98A82]/30 bg-[#C98A82]/10 text-[#E6EDE3]'
                }`}
              >
                {pwMsg.text}
              </div>
            )}

            <form onSubmit={handleSavePassword} className="space-y-2.5">
              {user.has_password && (
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="h-9 w-full rounded-lg border border-[#2C312E] bg-[#121413] px-3 text-[13px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
                />
              )}
              <div className="flex gap-2">
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={user.has_password ? 'New app password' : 'Create app password (4+ chars)'}
                  className="h-9 flex-1 rounded-lg border border-[#2C312E] bg-[#121413] px-3 text-[13px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingPw || newPassword.length < 4}
                  className="h-9 rounded-lg bg-[#8FB59E] px-4 text-[13px] font-medium text-[#0B0D0C] hover:bg-[#A6C7B3] disabled:opacity-40 transition-colors"
                >
                  {savingPw ? 'Saving…' : user.has_password ? 'Update' : 'Set'}
                </button>
              </div>
            </form>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[#2C312E] bg-[#1A1D1B] text-[13px] font-medium text-[#E6EDE3] hover:border-[#C98A82]/50 hover:text-[#C98A82] transition-colors"
          >
            <LogOut size={15} strokeWidth={1.5} />
            <span>Sign out / Switch account</span>
          </button>
        </div>
      </div>
    </div>
  );
}
