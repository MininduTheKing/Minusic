import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Heart,
  ListEnd,
  ListPlus,
  Plus,
  Radio,
  Trash2,
} from 'lucide-react';
import type { Track, UserPlaylist } from '../types';
import { TrackArt } from './TrackArt';

interface TrackContextMenuProps {
  state: {
    track: Track;
    x: number;
    y: number;
    onRemoveFromPlaylist?: () => void;
  } | null;
  isLiked: boolean;
  userPlaylists: UserPlaylist[];
  onClose: () => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onAddToPlaylist: (playlistId: string, track: Track) => void;
  onCreatePlaylistWithTrack: (track: Track) => void;
  onGoToArtistRadio: (artistName: string) => void;
  onCopyLink: (track: Track) => void;
}

export function TrackContextMenu({
  state,
  isLiked,
  userPlaylists,
  onClose,
  onPlayNext,
  onAddToQueue,
  onToggleLike,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onGoToArtistRadio,
  onCopyLink,
}: TrackContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [showPlaylists, setShowPlaylists] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const openSubmenu = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setShowPlaylists(true);
  };

  const scheduleCloseSubmenu = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setShowPlaylists(false);
    }, 180);
  };

  useEffect(() => {
    setShowPlaylists(false);
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, state]);

  if (!state) return null;

  const { track, x, y, onRemoveFromPlaylist } = state;
  const menuWidth = 224;
  const menuHeight = 290;
  const left = Math.min(x, window.innerWidth - menuWidth - 12);
  const top = Math.min(y, window.innerHeight - menuHeight - 12);
  const openSubLeft = left + menuWidth + 196 > window.innerWidth;

  return (
    <>
      {/* MOBILE: Slide-up Bottom Sheet (< md) */}
      <div
        className="md:hidden fixed inset-0 z-[70] flex flex-col justify-end bg-black/60 backdrop-blur-xs animate-backdrop-in"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="animate-sheet-up w-full rounded-t-2xl border-t border-[#2C312E] bg-[#121413] px-4 pt-3 pb-7 shadow-[0_-12px_40px_rgba(0,0,0,0.65)] max-h-[82vh] overflow-y-auto">
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#2C312E]" />

          {/* Track header */}
          <div className="mb-4 flex items-center gap-3 border-b border-[#2C312E] pb-4">
            <TrackArt
              videoId={track.video_id}
              src={track.thumbnail}
              loading="eager"
              className="h-12 w-12 rounded-lg object-cover bg-[#1A1D1B]"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium text-[#E6EDE3]">{track.title}</div>
              <div className="truncate text-[13px] text-[#A3ACA5]">{track.artist}</div>
            </div>
          </div>

          <div className="space-y-1">
            {/* Inline expandable Add to playlist */}
            <button
              type="button"
              onClick={() => setShowPlaylists((v) => !v)}
              className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-[15px] text-[#E6EDE3] active:bg-[#242825]"
            >
              <span className="flex items-center gap-3">
                <ListPlus size={19} strokeWidth={1.5} className="text-[#A3ACA5]" />
                <span>Add to playlist</span>
              </span>
              <ChevronDown
                size={17}
                className={`text-[#6F7872] transition-transform duration-150 ${
                  showPlaylists ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showPlaylists && (
              <div className="ml-4 mr-2 mb-2 rounded-xl border border-[#2C312E] bg-[#1A1D1B] p-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onCreatePlaylistWithTrack(track);
                    onClose();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[14px] font-medium text-[#8FB59E] active:bg-[#242825]"
                >
                  <Plus size={16} />
                  <span>New playlist</span>
                </button>
                {userPlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      onAddToPlaylist(pl.id, track);
                      onClose();
                    }}
                    className="block w-full truncate rounded-lg px-3 py-2.5 text-left text-[14px] text-[#E6EDE3] active:bg-[#242825]"
                  >
                    {pl.name}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                onToggleLike(track);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-[#E6EDE3] active:bg-[#242825]"
            >
              <Heart
                size={19}
                strokeWidth={1.5}
                fill={isLiked ? 'currentColor' : 'none'}
                className={isLiked ? 'text-[#8FB59E]' : 'text-[#A3ACA5]'}
              />
              <span>{isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onPlayNext(track);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-[#E6EDE3] active:bg-[#242825]"
            >
              <ListEnd size={19} strokeWidth={1.5} className="text-[#A3ACA5]" />
              <span>Play next</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onAddToQueue(track);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-[#E6EDE3] active:bg-[#242825]"
            >
              <ListPlus size={19} strokeWidth={1.5} className="text-[#A3ACA5]" />
              <span>Add to queue</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const primary = track.artist.split(',')[0].trim();
                if (primary) onGoToArtistRadio(primary);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-[#E6EDE3] active:bg-[#242825]"
            >
              <Radio size={19} strokeWidth={1.5} className="text-[#A3ACA5]" />
              <span>Go to artist radio</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onCopyLink(track);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-[#E6EDE3] active:bg-[#242825]"
            >
              <Copy size={19} strokeWidth={1.5} className="text-[#A3ACA5]" />
              <span>Copy song link</span>
            </button>

            {onRemoveFromPlaylist && (
              <button
                type="button"
                onClick={() => {
                  onRemoveFromPlaylist();
                  onClose();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] text-[#C98A82] active:bg-[#242825]"
              >
                <Trash2 size={19} strokeWidth={1.5} />
                <span>Remove from this playlist</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* DESKTOP / TABLET: Floating Cursor Context Menu (md+) */}
      <div
        ref={menuRef}
        style={{ left: Math.max(8, left), top: Math.max(8, top) }}
        className="hidden md:block animate-pop-in fixed z-[70] w-56 rounded-xl border border-[#2C312E] bg-[#1A1D1B] p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.65)] select-none"
      >
        <div
          className="relative"
          onMouseEnter={openSubmenu}
          onMouseLeave={scheduleCloseSubmenu}
        >
          <button
            type="button"
            onClick={() => (showPlaylists ? setShowPlaylists(false) : openSubmenu())}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] text-[#E6EDE3] hover:bg-[#242825] transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <ListPlus size={15} strokeWidth={1.5} className="text-[#A3ACA5]" />
              <span>Add to playlist</span>
            </span>
            <ChevronRight size={14} className="text-[#6F7872]" />
          </button>

          {showPlaylists && (
            <div
              onMouseEnter={openSubmenu}
              onMouseLeave={scheduleCloseSubmenu}
              className={`absolute top-0 z-[75] ${
                openSubLeft ? 'right-full pr-1' : 'left-full pl-1'
              }`}
            >
              <div className="animate-pop-in w-48 rounded-xl border border-[#2C312E] bg-[#1A1D1B] p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.65)]">
                <button
                  type="button"
                  onClick={() => {
                    onCreatePlaylistWithTrack(track);
                    onClose();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-[#8FB59E] hover:bg-[#242825] transition-colors"
                >
                  <Plus size={14} strokeWidth={2} />
                  <span>New playlist</span>
                </button>

                {userPlaylists.length > 0 && <div className="my-1 border-t border-[#2C312E]" />}

                <div className="max-h-48 overflow-y-auto">
                  {userPlaylists.length === 0 ? (
                    <div className="px-2.5 py-1.5 text-[12px] text-[#6F7872]">No playlists yet</div>
                  ) : (
                    userPlaylists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          onAddToPlaylist(pl.id, track);
                          onClose();
                        }}
                        className="block w-full truncate rounded-lg px-2.5 py-1.5 text-left text-[13px] text-[#E6EDE3] hover:bg-[#242825] transition-colors"
                      >
                        {pl.name}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            onToggleLike(track);
            onClose();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-[#E6EDE3] hover:bg-[#242825] transition-colors"
        >
          <Heart
            size={15}
            strokeWidth={1.5}
            fill={isLiked ? 'currentColor' : 'none'}
            className={isLiked ? 'text-[#8FB59E]' : 'text-[#A3ACA5]'}
          />
          <span>{isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}</span>
        </button>

        <div className="my-1 border-t border-[#2C312E]" />

        <button
          type="button"
          onClick={() => {
            onPlayNext(track);
            onClose();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-[#E6EDE3] hover:bg-[#242825] transition-colors"
        >
          <ListEnd size={15} strokeWidth={1.5} className="text-[#A3ACA5]" />
          <span>Play next</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onAddToQueue(track);
            onClose();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-[#E6EDE3] hover:bg-[#242825] transition-colors"
        >
          <ListPlus size={15} strokeWidth={1.5} className="text-[#A3ACA5]" />
          <span>Add to queue</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const primary = track.artist.split(',')[0].trim();
            if (primary) onGoToArtistRadio(primary);
            onClose();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-[#E6EDE3] hover:bg-[#242825] transition-colors"
        >
          <Radio size={15} strokeWidth={1.5} className="text-[#A3ACA5]" />
          <span>Go to artist radio</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCopyLink(track);
            onClose();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-[#E6EDE3] hover:bg-[#242825] transition-colors"
        >
          <Copy size={15} strokeWidth={1.5} className="text-[#A3ACA5]" />
          <span>Copy song link</span>
        </button>

        {onRemoveFromPlaylist && (
          <>
            <div className="my-1 border-t border-[#2C312E]" />
            <button
              type="button"
              onClick={() => {
                onRemoveFromPlaylist();
                onClose();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-[#C98A82] hover:bg-[#242825] transition-colors"
            >
              <Trash2 size={15} strokeWidth={1.5} />
              <span>Remove from this playlist</span>
            </button>
          </>
        )}
      </div>
    </>
  );
}
