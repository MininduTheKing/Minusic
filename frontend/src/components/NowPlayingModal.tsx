import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  Copy,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  Mic2,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlaybackContext, SyncedLyricLine, Track, UserPlaylist } from '../types';
import { formatTime, getCoverTemplate } from '../utils/coverArt';
import { PlaybackFlowControls } from './PlaybackFlowControls';
import { TrackArt } from './TrackArt';

interface NowPlayingModalProps {
  open: boolean;
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeat: boolean;
  isLiked: boolean;
  lyrics: string;
  syncedLyrics: SyncedLyricLine[];
  lyricsLoading: boolean;
  queue: Track[];
  userPlaylists: UserPlaylist[];
  playbackRate: number;
  sleepMinutesLeft: number | null;
  volume: number;
  muted: boolean;
  isArtistFollowed: boolean;
  playbackContext?: PlaybackContext | null;
  crossfadeSeconds: number;
  autoplaySimilar: boolean;
  onCrossfadeChange: (seconds: number) => void;
  onToggleAutoplaySimilar: () => void;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleFollowArtist: () => void;
  onOpenArtist: (artistName: string) => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: () => void;
  onSelectQueueTrack: (track: Track) => void;
  onAddToPlaylist: (playlistId: string, track: Track) => void;
  onChangePlaybackRate: (rate: number) => void;
  onSetSleepTimer: (minutes: number | null) => void;
  onCopyLink: (track: Track) => void;
}

export function NowPlayingModal({
  open,
  track,
  isPlaying,
  currentTime,
  duration,
  shuffle,
  repeat,
  isLiked,
  lyrics,
  syncedLyrics,
  lyricsLoading,
  queue,
  userPlaylists,
  playbackRate,
  sleepMinutesLeft,
  volume,
  muted,
  isArtistFollowed,
  playbackContext,
  crossfadeSeconds,
  autoplaySimilar,
  onCrossfadeChange,
  onToggleAutoplaySimilar,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleFollowArtist,
  onOpenArtist,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onSelectQueueTrack,
  onAddToPlaylist,
  onChangePlaybackRate,
  onSetSleepTimer,
  onCopyLink,
}: NowPlayingModalProps) {
  const [visible, setVisible] = useState(open);
  const [closing, setClosing] = useState(false);
  const [entered, setEntered] = useState(false);
  const [tab, setTab] = useState<'lyrics' | 'queue' | 'details'>('lyrics');
  const [mobileSection, setMobileSection] = useState<'player' | 'lyrics' | 'queue' | 'details'>('player');
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const lyricsContainerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const swipeStartY = useRef<number | null>(null);
  const swipeOffsetRef = useRef(0);
  const dismissedBySwipeRef = useRef(false);

  useEffect(() => {
    const el = modalRef.current;
    if (open && track) {
      dismissedBySwipeRef.current = false;
      if (el) {
        el.style.transition = '';
        el.style.transform = '';
      }
      setVisible(true);
      setClosing(false);
      setEntered(false);
      const t = setTimeout(() => setEntered(true), 270);
      return () => clearTimeout(t);
    } else if (visible) {
      setClosing(true);
      setEntered(false);
      const t = setTimeout(() => {
        setVisible(false);
        setClosing(false);
        dismissedBySwipeRef.current = false;
        if (el) {
          el.style.transition = '';
          el.style.transform = '';
        }
      }, 210);
      return () => clearTimeout(t);
    }
  }, [open, track, visible]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Native non-passive touch listeners so Chrome/Brave Android pull-to-refresh is blocked during swipe-down
  useEffect(() => {
    const el = modalRef.current;
    if (!visible || !el) return;

    const onTouchStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.closest('input')) return;
      if (mobileSection !== 'player' && (lyricsContainerRef.current?.scrollTop ?? 0) > 2) return;
      swipeStartY.current = e.touches[0]?.clientY ?? null;
      swipeOffsetRef.current = 0;
      el.style.transition = 'none';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (swipeStartY.current === null) return;
      const dy = (e.touches[0]?.clientY ?? 0) - swipeStartY.current;
      if (dy > 4) {
        if (e.cancelable) e.preventDefault();
        swipeOffsetRef.current = dy;
        el.style.transform = `translate3d(0, ${dy}px, 0)`;
      }
    };

    const onTouchEnd = () => {
      if (swipeStartY.current === null) return;
      const finalDy = swipeOffsetRef.current;
      swipeStartY.current = null;
      swipeOffsetRef.current = 0;
      el.style.transition = 'transform 200ms cubic-bezier(.2, .7, .2, 1)';
      if (finalDy > 80) {
        dismissedBySwipeRef.current = true;
        el.style.transform = 'translate3d(0, 100%, 0)';
        onClose();
      } else {
        el.style.transform = 'translate3d(0, 0, 0)';
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [mobileSection, onClose, visible]);

  const activeLyricIndex = useMemo(() => {
    if (!syncedLyrics.length) return -1;
    let idx = -1;
    for (let i = 0; i < syncedLyrics.length; i++) {
      if (currentTime >= syncedLyrics[i].time) idx = i;
      else break;
    }
    return idx;
  }, [currentTime, syncedLyrics]);

  useEffect(() => {
    if (tab !== 'lyrics' && mobileSection !== 'lyrics') return;
    const container = lyricsContainerRef.current;
    const line = activeLineRef.current;
    if (!container || !line) return;
    const targetTop = line.offsetTop - container.clientHeight / 2 + line.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  }, [activeLyricIndex, mobileSection, tab]);

  if (!visible || !track) return null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const artSrc = track.thumbnail || getCoverTemplate(track.video_id);

  const renderPanelContent = (activeTab: 'lyrics' | 'queue' | 'details') => {
    if (activeTab === 'lyrics') {
      if (lyricsLoading) return <p className="text-[14px] text-[#6F7872]">Finding lyrics…</p>;
      if (syncedLyrics.length > 0) {
        return (
          <div className="space-y-3 py-2">
            {syncedLyrics.map((line, i) => {
              const isActive = i === activeLyricIndex;
              const isPast = i < activeLyricIndex;
              return (
                <button
                  key={`${line.time}-${i}`}
                  ref={isActive ? activeLineRef : undefined}
                  type="button"
                  onClick={() => onSeek(line.time)}
                  className={`block w-full text-left text-[17px] leading-snug transition-all duration-200 ${
                    isActive
                      ? 'font-semibold text-[#8FB59E] scale-[1.01]'
                      : isPast
                      ? 'text-[#6F7872] hover:text-[#A3ACA5]'
                      : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
                  }`}
                >
                  {line.text}
                </button>
              );
            })}
          </div>
        );
      }
      if (lyrics) {
        return (
          <pre className="whitespace-pre-wrap font-sans text-[15px] leading-relaxed text-[#E6EDE3]/90">
            {lyrics}
          </pre>
        );
      }
      return <p className="text-[14px] text-[#6F7872]">No lyrics available for this track.</p>;
    }

    if (activeTab === 'queue') {
      return (
        <div className="space-y-3">
          <PlaybackFlowControls
            crossfadeSeconds={crossfadeSeconds}
            autoplaySimilar={autoplaySimilar}
            onCrossfadeChange={onCrossfadeChange}
            onToggleAutoplaySimilar={onToggleAutoplaySimilar}
          />
          <div className="space-y-1.5">
          {queue.length === 0 ? (
            <p className="text-[14px] text-[#6F7872]">Queue is empty.</p>
          ) : (
            queue.map((t, i) => (
              <button
                key={`${t.video_id}-${i}`}
                type="button"
                onClick={() => onSelectQueueTrack(t)}
                className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-[#242825] transition-colors"
              >
                <TrackArt
                  videoId={t.video_id}
                  src={t.thumbnail}
                  className="h-10 w-10 shrink-0 rounded object-cover bg-[#1A1D1B]"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-[#E6EDE3]">{t.title}</div>
                  <div className="truncate text-[12px] text-[#A3ACA5]">{t.artist}</div>
                </div>
                <span className="text-[11px] tabular-nums text-[#6F7872]">{t.duration || ''}</span>
              </button>
            ))
          )}
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div className="space-y-2 text-[13px]">
          <div className="flex justify-between py-1 border-b border-[#2C312E]/60 gap-4">
            <span className="text-[#6F7872]">Artist</span>
            <span className="text-[#E6EDE3] text-right">
              {track.artist.split(',').map((part, idx, arr) => {
                const name = part.trim();
                return (
                  <span key={`${name}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => onOpenArtist(name)}
                      className="hover:underline hover:text-[#8FB59E] transition-colors"
                    >
                      {name}
                    </button>
                    {idx < arr.length - 1 ? ', ' : ''}
                  </span>
                );
              })}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#2C312E]/60">
            <span className="text-[#6F7872]">Album</span>
            <span className="text-[#E6EDE3] text-right">{track.album || 'Single / Video'}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-[#2C312E]/60">
            <span className="text-[#6F7872]">Source</span>
            <span className="text-[#8FB59E]">YouTube Audio (Ad-free)</span>
          </div>
        </div>

        <div>
          <div className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
            Sleep Timer
          </div>
          <div className="flex flex-wrap gap-2">
            {[null, 15, 30, 45, 60].map((mins) => (
              <button
                key={String(mins)}
                type="button"
                onClick={() => onSetSleepTimer(mins)}
                className={`rounded-full px-3.5 py-1 text-[12px] border transition-colors ${
                  (mins === null && sleepMinutesLeft === null) ||
                  (mins !== null &&
                    sleepMinutesLeft !== null &&
                    Math.ceil(sleepMinutesLeft) === mins)
                    ? 'border-[#8FB59E] bg-[#8FB59E]/15 text-[#8FB59E]'
                    : 'border-[#2C312E] bg-[#1A1D1B] text-[#A3ACA5] hover:text-[#E6EDE3]'
                }`}
              >
                {mins === null ? 'Off' : `${mins} min`}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
            Playback Speed
          </div>
          <div className="flex flex-wrap gap-2">
            {[0.75, 1, 1.25, 1.5].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onChangePlaybackRate(rate)}
                className={`rounded-full px-3.5 py-1 text-[12px] border transition-colors ${
                  playbackRate === rate
                    ? 'border-[#8FB59E] bg-[#8FB59E]/15 text-[#8FB59E]'
                    : 'border-[#2C312E] bg-[#1A1D1B] text-[#A3ACA5] hover:text-[#E6EDE3]'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={modalRef}
      className={`fixed inset-0 z-50 flex flex-col bg-[#0B0D0C] text-[#E6EDE3] overflow-hidden overscroll-none will-change-transform ${
        mobileSection === 'player' ? 'touch-none md:touch-auto' : 'touch-pan-y'
      } ${
        closing && !dismissedBySwipeRef.current
          ? 'animate-sheet-down'
          : !closing && !entered
          ? 'animate-sheet-up md:animate-backdrop-in'
          : ''
      }`}
    >
      {/* Dynamic blurred album art ambient backdrop */}
      <img
        src={artSrc}
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 blur-3xl scale-125 transition-all duration-700"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 30% 40%, rgba(18,20,19,0.55), rgba(11,13,12,0.92) 75%)',
        }}
      />

      {/* Top Bar (with mobile swipe-down handle) */}
      <div className="relative z-10 shrink-0 flex flex-col px-5 md:px-6 pt-3 pb-3">
        <div className="md:hidden mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#E6EDE3]/25" />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <img src="/assets/minusic-mark.svg" alt="" className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <span className="block text-[10px] font-medium uppercase tracking-[0.1em] text-[#A3ACA5]">
                {playbackContext?.label || 'NOW PLAYING'}
              </span>
              {playbackContext?.name && (
                <span className="block truncate max-w-[200px] sm:max-w-xs text-[13px] font-semibold text-[#E6EDE3] leading-tight">
                  {playbackContext.name}
                </span>
              )}
            </div>
            {sleepMinutesLeft !== null && (
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-[#1A1D1B]/90 border border-[#2C312E] px-2.5 py-0.5 text-[11px] text-[#8FB59E]">
                <Clock size={11} />
                {sleepMinutesLeft}m
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Minimize Now Playing"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1A1D1B]/80 text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3] transition-colors"
          >
            <ChevronDown size={20} strokeWidth={1.5} />
          </button>
        </div>

        {/* Mobile section switcher (< md) */}
        <div className="mt-3 flex md:hidden items-center justify-center gap-1.5">
          {(
            [
              { id: 'player', label: 'Player' },
              { id: 'lyrics', label: 'Lyrics' },
              { id: 'queue', label: `Up Next (${queue.length})` },
              { id: 'details', label: 'Details' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMobileSection(item.id)}
              className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
                mobileSection === item.id
                  ? 'bg-[#242825] text-[#8FB59E]'
                  : 'text-[#A3ACA5]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div
        className={`relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col md:flex-row items-center justify-center gap-8 md:gap-10 px-6 pb-8 min-h-0 ${
          closing ? 'md:animate-pop-out' : 'md:animate-pop-in'
        }`}
      >
        {/* Left: Artwork & Controls (always visible on md+, or when mobileSection === 'player') */}
        <div
          className={`w-full max-w-sm flex-col items-center ${
            mobileSection === 'player' ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div className="relative mb-6 md:mb-7 flex items-center justify-center">
            {isPlaying && (
              <>
                <span className="pointer-events-none absolute inset-0 rounded-2xl border border-[#8FB59E]/30 animate-ring-expand" />
                <span
                  className="pointer-events-none absolute inset-0 rounded-2xl border border-[#8FB59E]/20 animate-ring-expand"
                  style={{ animationDelay: '1.1s' }}
                />
              </>
            )}
            <TrackArt
              videoId={track.video_id}
              src={track.thumbnail}
              loading="eager"
              className="relative h-60 w-60 sm:h-72 sm:w-72 rounded-2xl object-cover shadow-[0_24px_64px_rgba(0,0,0,0.65)] bg-[#1A1D1B]"
            />
          </div>

          <div className="flex w-full items-center justify-between gap-3 mb-5">
            <div className="min-w-0 flex-1">
              <h2
                className="truncate text-[22px] sm:text-[24px] font-semibold text-[#E6EDE3]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {track.title}
              </h2>
              <div className="flex items-center gap-2 mt-0.5">
                <p className="truncate text-[14px] text-[#A3ACA5]">
                  {track.artist.split(',').map((part, idx, arr) => {
                    const name = part.trim();
                    return (
                      <span key={`${name}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => onOpenArtist(name)}
                          className="hover:underline hover:text-[#E6EDE3] transition-colors"
                        >
                          {name}
                        </button>
                        {idx < arr.length - 1 ? ', ' : ''}
                      </span>
                    );
                  })}
                  {track.album ? ` · ${track.album}` : ''}
                </p>
                <button
                  type="button"
                  onClick={onToggleFollowArtist}
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium border transition-colors ${
                    isArtistFollowed
                      ? 'border-[#8FB59E] bg-[#8FB59E]/15 text-[#8FB59E]'
                      : 'border-[#2C312E] text-[#A3ACA5] hover:border-[#8FB59E]/50 hover:text-[#E6EDE3]'
                  }`}
                >
                  {isArtistFollowed ? 'Following' : '+ Follow'}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleLike}
              aria-label={isLiked ? 'Unlike' : 'Like'}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                isLiked ? 'text-[#8FB59E]' : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
              }`}
            >
              <Heart
                size={22}
                strokeWidth={1.5}
                fill={isLiked ? 'currentColor' : 'none'}
                className={isLiked ? 'animate-heart-pop' : ''}
              />
            </button>
          </div>

          {/* Seek */}
          <div className="w-full mb-5">
            <div className="group relative flex h-5 items-center">
              <div className="h-1.5 w-full rounded-full bg-[#2C312E] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#8FB59E] transition-[width] duration-75"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.5}
                value={currentTime}
                disabled={duration === 0}
                onChange={(e) => onSeek(Number(e.target.value))}
                aria-label="Seek progress"
                className="absolute inset-0 w-full cursor-pointer opacity-0"
              />
            </div>
            <div className="mt-1 flex justify-between text-[12px] tabular-nums text-[#A3ACA5]">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Toggle shuffle"
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                shuffle ? 'text-[#8FB59E]' : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
              }`}
            >
              <Shuffle size={19} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#E6EDE3] hover:bg-[#242825] transition-colors"
            >
              <SkipBack size={22} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-[#8FB59E] text-[#0B0D0C] hover:bg-[#A6C7B3] hover:scale-[1.04] active:scale-[0.97] transition-all"
            >
              {isPlaying ? (
                <Pause size={24} fill="currentColor" strokeWidth={1.5} />
              ) : (
                <Play size={24} fill="currentColor" strokeWidth={1.5} className="ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Next"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#E6EDE3] hover:bg-[#242825] transition-colors"
            >
              <SkipForward size={22} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={onToggleRepeat}
              aria-label="Toggle repeat"
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                repeat ? 'text-[#8FB59E]' : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
              }`}
            >
              <Repeat size={19} strokeWidth={1.5} />
            </button>
          </div>

          {/* Quick Actions + Volume */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <div className="flex items-center gap-2 rounded-full border border-[#2C312E] bg-[#1A1D1B]/80 px-3 py-1.5">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Unmute' : 'Mute'}
                className="text-[#A3ACA5] hover:text-[#E6EDE3] transition-colors"
              >
                {muted || volume === 0 ? (
                  <VolumeX size={15} strokeWidth={1.5} />
                ) : (
                  <Volume2 size={15} strokeWidth={1.5} />
                )}
              </button>
              <div className="group relative flex h-3.5 w-20 items-center">
                <div className="h-1 w-full rounded-full bg-[#2C312E] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#8FB59E]"
                    style={{ width: `${muted ? 0 : Math.round(volume * 100)}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="absolute inset-0 w-full cursor-pointer opacity-0"
                />
              </div>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setPlaylistMenuOpen((v) => !v)}
                className="flex items-center gap-1.5 rounded-full border border-[#2C312E] bg-[#1A1D1B]/80 px-3.5 py-1.5 text-[12px] text-[#A3ACA5] hover:border-[#8FB59E]/50 hover:text-[#E6EDE3] transition-colors"
              >
                <ListPlus size={14} />
                <span>Add to playlist</span>
              </button>
              {playlistMenuOpen && (
                <div
                  className="animate-pop-in absolute bottom-10 left-0 z-30 w-48 rounded-xl border border-[#2C312E] bg-[#1A1D1B] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
                  onMouseLeave={() => setPlaylistMenuOpen(false)}
                >
                  {userPlaylists.length === 0 ? (
                    <div className="px-2.5 py-1.5 text-[12px] text-[#6F7872]">No playlists yet</div>
                  ) : (
                    userPlaylists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          onAddToPlaylist(pl.id, track);
                          setPlaylistMenuOpen(false);
                        }}
                        className="block w-full truncate rounded-lg px-2.5 py-1.5 text-left text-[13px] text-[#E6EDE3] hover:bg-[#242825]"
                      >
                        {pl.name}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onCopyLink(track)}
              className="flex items-center gap-1.5 rounded-full border border-[#2C312E] bg-[#1A1D1B]/80 px-3.5 py-1.5 text-[12px] text-[#A3ACA5] hover:border-[#8FB59E]/50 hover:text-[#E6EDE3] transition-colors"
            >
              <Copy size={13} />
              <span>Copy link</span>
            </button>
          </div>
        </div>

        {/* Right / Mobile Panel: Lyrics / Up Next / Details */}
        <div
          className={`flex-1 w-full max-w-md h-[460px] max-h-[68vh] flex-col rounded-2xl border border-[#2C312E] bg-[#121413]/80 backdrop-blur-md overflow-hidden ${
            mobileSection !== 'player' ? 'flex' : 'hidden md:flex'
          }`}
        >
          {/* Desktop/Tablet Tabs */}
          <div className="hidden md:flex items-center gap-1 border-b border-[#2C312E] px-4 pt-3 pb-2.5">
            {(
              [
                { id: 'lyrics', label: 'Lyrics', icon: <Mic2 size={14} /> },
                { id: 'queue', label: `Up Next (${queue.length})`, icon: <ListMusic size={14} /> },
                { id: 'details', label: 'Details', icon: <Info size={14} /> },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-all ${
                  tab === item.id
                    ? 'bg-[#242825] text-[#8FB59E]'
                    : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {/* Tab Body */}
          <div ref={lyricsContainerRef} className="relative flex-1 overflow-y-auto p-5">
            {renderPanelContent(mobileSection !== 'player' ? mobileSection : tab)}
          </div>
        </div>
      </div>
    </div>
  );
}
