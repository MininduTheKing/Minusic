import { useRef, useState } from 'react';
import { BarChart3, Download, Heart, Home, Library, ListMusic, Plus, Search, Sparkles } from 'lucide-react';
import type { ActiveView, UserPlaylist, UserProfile } from '../types';
import { ProfileAvatar } from './ProfileAvatar';

interface SidebarProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  playlists: UserPlaylist[];
  user: UserProfile | null;
  onOpenProfile: () => void;
  onOpenCreatePlaylist: () => void;
  onOpenImportPlaylist: () => void;
  onOpenCreateBlend: () => void;
}

export function Sidebar({
  activeView,
  onNavigate,
  playlists,
  user,
  onOpenProfile,
  onOpenCreatePlaylist,
  onOpenImportPlaylist,
  onOpenCreateBlend,
}: SidebarProps) {
  const [expanded, setExpanded] = useState(false);
  const hoverTimerRef = useRef<number | null>(null);

  const handleNav = (view: ActiveView) => {
    onNavigate(view);
    setExpanded(false);
  };

  const handleMouseEnter = () => {
    if (window.innerWidth < 1024) return;
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setExpanded(true);
  };

  const handleMouseLeave = () => {
    if (window.innerWidth < 1024) return;
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      setExpanded(false);
    }, 120);
  };

  const navItem = (
    label: string,
    icon: React.ReactNode,
    isActive: boolean,
    onClick: () => void
  ) => (
    <button
      type="button"
      onClick={onClick}
      title={!expanded ? label : undefined}
      className={`group relative flex h-10 w-full items-center gap-3 rounded-lg text-[15px] transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A6C7B3] ${
        expanded ? 'justify-start px-3' : 'justify-center px-2'
      } ${
        isActive
          ? 'bg-[#242825] font-medium text-[#E6EDE3]'
          : 'text-[#A3ACA5] hover:bg-[#242825]/60 hover:text-[#E6EDE3]'
      }`}
    >
      <span
        className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[#8FB59E] transition-all duration-200 ${
          isActive ? 'opacity-100 scale-y-100' : 'opacity-0 scale-y-0'
        }`}
      />
      <span
        className={`shrink-0 transition-transform duration-150 group-hover:scale-105 ${
          isActive ? 'text-[#8FB59E]' : 'text-[#A3ACA5] group-hover:text-[#E6EDE3]'
        }`}
      >
        {icon}
      </span>
      {expanded && <span className="truncate">{label}</span>}
    </button>
  );

  return (
    <>
      {/* Tablet tap-outside backdrop */}
      {expanded && (
        <div
          onClick={() => setExpanded(false)}
          className="hidden md:block lg:hidden fixed inset-0 z-30 bg-black/45 backdrop-blur-[1px] animate-backdrop-in"
        />
      )}

      {/* Permanent 76px spacer so expanding as a floating popup never shifts background layout */}
      <div className="hidden md:block w-[76px] shrink-0" />

      <aside
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`hidden md:flex fixed inset-y-0 left-0 z-40 h-full min-h-0 overflow-hidden flex-col bg-[#121413]/95 backdrop-blur-xl border-r border-[#2C312E] select-none transition-[width,padding,box-shadow] duration-200 ease-[cubic-bezier(.2,.7,.2,1)] ${
          expanded
            ? 'w-[240px] p-6 shadow-[16px_0_40px_rgba(0,0,0,0.65)]'
            : 'w-[76px] p-3 shadow-none'
        }`}
      >
        {/* Brand Lockup */}
        <button
          type="button"
          onClick={() => {
            if (window.innerWidth < 1024) {
              setExpanded((v) => !v);
            } else {
              handleNav({ type: 'home' });
            }
          }}
          className={`mb-8 flex items-center text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#A6C7B3] rounded-sm transition-opacity hover:opacity-90 ${
            expanded ? 'justify-start' : 'justify-center'
          }`}
          aria-label="Toggle sidebar or go Home"
        >
          {expanded ? (
            <img src="/assets/minusic-logo-horizontal.svg" alt="Minusic" className="h-7 w-auto" />
          ) : (
            <img src="/assets/minusic-mark.svg" alt="Minusic" className="h-7 w-7" />
          )}
        </button>

        {/* Primary Nav */}
        <nav className="space-y-1" aria-label="Main navigation">
          {navItem('Home', <Home size={20} strokeWidth={1.5} />, activeView.type === 'home', () =>
            handleNav({ type: 'home' })
          )}
          {navItem(
            'Search',
            <Search size={20} strokeWidth={1.5} />,
            activeView.type === 'search',
            () => handleNav({ type: 'search' })
          )}
          {navItem(
            'Your Library',
            <Library size={20} strokeWidth={1.5} />,
            activeView.type === 'library',
            () => handleNav({ type: 'library' })
          )}
          {navItem(
            'Liked Songs',
            <Heart size={20} strokeWidth={1.5} />,
            activeView.type === 'likes',
            () => handleNav({ type: 'likes' })
          )}
          {navItem(
            'Your Stats',
            <BarChart3 size={20} strokeWidth={1.5} />,
            activeView.type === 'stats',
            () => handleNav({ type: 'stats' })
          )}
        </nav>

        {/* Divider */}
        <div className="my-6 border-t border-[#2C312E]" />

        {/* Playlists Header */}
        <div
          className={`mb-3 flex items-center ${
            expanded ? 'justify-between px-3' : 'justify-center'
          }`}
        >
          {expanded && (
            <span className="text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
              Playlists
            </span>
          )}
          <div className={`flex items-center gap-1 ${expanded ? 'flex-row' : 'flex-col'}`}>
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onOpenCreateBlend();
              }}
              title="Create Blend with a friend"
              aria-label="Create Blend"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#8FB59E] hover:bg-[#242825] hover:text-[#A6C7B3] active:scale-95 transition-all"
            >
              <Sparkles size={16} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onOpenImportPlaylist();
              }}
              title="Import from Spotify or YouTube"
              aria-label="Import playlist"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3] active:scale-95 transition-all"
            >
              <Download size={16} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onOpenCreatePlaylist();
              }}
              title="New playlist"
              aria-label="Create playlist"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3] active:scale-95 transition-all"
            >
              <Plus size={17} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* User Playlists */}
        <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
          {playlists.length === 0 ? (
            expanded && <p className="px-3 text-[13px] text-[#6F7872]">No playlists yet.</p>
          ) : (
            playlists.map((pl) => {
              const isActive = activeView.type === 'user-playlist' && activeView.id === pl.id;
              return (
                <button
                  key={pl.id}
                  type="button"
                  title={!expanded ? pl.name : undefined}
                  onClick={() => handleNav({ type: 'user-playlist', id: pl.id })}
                  className={`group relative flex h-10 w-full items-center gap-3 rounded-lg text-[14px] transition-all duration-150 ${
                    expanded ? 'justify-start px-3' : 'justify-center px-2'
                  } ${
                    isActive
                      ? 'bg-[#242825] font-medium text-[#E6EDE3]'
                      : 'text-[#A3ACA5] hover:bg-[#242825]/60 hover:text-[#E6EDE3]'
                  }`}
                >
                  <span
                    className={`absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full bg-[#8FB59E] transition-all duration-200 ${
                      isActive ? 'opacity-100 scale-y-100' : 'opacity-0 scale-y-0'
                    }`}
                  />
                  <ListMusic
                    size={18}
                    strokeWidth={1.5}
                    className={`shrink-0 transition-colors ${
                      isActive ? 'text-[#8FB59E]' : 'text-[#6F7872] group-hover:text-[#A3ACA5]'
                    }`}
                  />
                  {expanded && <span className="truncate">{pl.name}</span>}
                </button>
              );
            })
          )}
        </div>

        {/* User Profile Footer (click to open Profile & App Password modal) */}
        {user && (
          <div className="mt-4 pt-3 border-t border-[#2C312E]">
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onOpenProfile();
              }}
              title="Profile & App Password"
              className={`flex w-full items-center gap-2.5 rounded-lg p-1 hover:bg-[#242825]/70 transition-colors min-w-0 ${
                expanded ? 'justify-start' : 'justify-center'
              }`}
            >
              <ProfileAvatar name={user.display_name} avatarUrl={user.avatar_url} size="md" />
              {expanded && (
                <div className="min-w-0 text-left">
                  <div className="truncate text-[13px] font-medium text-[#E6EDE3]">
                    {user.display_name}
                  </div>
                  <div className="truncate text-[11px] text-[#6F7872]">@{user.username}</div>
                </div>
              )}
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
