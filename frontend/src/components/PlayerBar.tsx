import { useRef } from 'react';
import {
  Heart,
  ListMusic,
  Maximize2,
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
import type { Track } from '../types';
import { formatTime } from '../utils/coverArt';
import { TrackArt } from './TrackArt';

interface PlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: boolean;
  isLiked: boolean;
  showQueue: boolean;
  showLyrics: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: () => void;
  onToggleQueue: () => void;
  onToggleLyrics: () => void;
  onExpand: () => void;
  onOpenArtist: (artistName: string) => void;
  onOpenContextMenu: (track: Track, x: number, y: number) => void;
}

export function PlayerBar({
  track,
  isPlaying,
  isLoading,
  currentTime,
  duration,
  volume,
  muted,
  shuffle,
  repeat,
  isLiked,
  showQueue,
  showLyrics,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onToggleQueue,
  onToggleLyrics,
  onExpand,
  onOpenArtist,
  onOpenContextMenu,
}: PlayerBarProps) {
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const volPct = muted ? 0 : Math.round(volume * 100);

  const swipeRef = useRef<{
    startX: number;
    startY: number;
    dx: number;
    swiping: boolean;
    el: HTMLDivElement | null;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const handleBarTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'INPUT' || target?.closest('input')) return;
    const touch = e.touches[0];
    if (!touch) return;
    const el = e.currentTarget;
    el.style.transition = 'none';
    swipeRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      dx: 0,
      swiping: false,
      el,
    };
  };

  const handleBarTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const s = swipeRef.current;
    const touch = e.touches[0];
    if (!s || !touch) return;
    const dx = touch.clientX - s.startX;
    const dy = touch.clientY - s.startY;
    if (!s.swiping) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        s.swiping = true;
      } else if (Math.abs(dy) > 12) {
        swipeRef.current = null;
        return;
      } else {
        return;
      }
    }
    s.dx = dx;
    const clamped = Math.max(-90, Math.min(90, dx * 0.65));
    if (s.el) {
      s.el.style.transform = `translate3d(${clamped}px, 0, 0)`;
    }
  };

  const handleBarTouchEnd = () => {
    const s = swipeRef.current;
    swipeRef.current = null;
    if (!s) return;
    if (s.el) {
      s.el.style.transition = 'transform 180ms cubic-bezier(.2, .7, .2, 1)';
      s.el.style.transform = 'translate3d(0, 0, 0)';
    }
    if (s.swiping) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 150);
      if (s.dx < -50) {
        onNext();
      } else if (s.dx > 50) {
        onPrev();
      }
    }
  };

  return (
    <>
      {/* MOBILE: Floating Frosted Mini-Player Pill (< md) */}
      {track && (
        <div className="md:hidden fixed bottom-[70px] inset-x-0 z-30 px-3 pointer-events-none">
          <div
            onTouchStart={handleBarTouchStart}
            onTouchMove={handleBarTouchMove}
            onTouchEnd={handleBarTouchEnd}
            onTouchCancel={handleBarTouchEnd}
            onContextMenu={(e) => {
              e.preventDefault();
              onOpenContextMenu(track, e.clientX, e.clientY);
            }}
            className="pointer-events-auto relative overflow-hidden rounded-2xl border border-[#E6EDE3]/10 bg-[#0B0D0C]/68 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.6)] flex items-center justify-between gap-2.5 px-2.5 py-2 will-change-transform touch-pan-y"
          >
            <button
              type="button"
              onClick={() => {
                if (!suppressClickRef.current) onExpand();
              }}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
            >
              <TrackArt
                videoId={track.video_id}
                src={track.thumbnail}
                loading="eager"
                className="h-10 w-10 shrink-0 rounded-lg object-cover bg-[#121413]"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-[#E6EDE3]">{track.title}</div>
                <div className="truncate text-[11px] text-[#A3ACA5]">{track.artist}</div>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleLike}
                aria-label={isLiked ? 'Unlike song' : 'Like song'}
                className={`flex h-9 w-9 items-center justify-center rounded-full active:scale-90 transition-transform ${
                  isLiked ? 'text-[#8FB59E] animate-heart-pop' : 'text-[#A3ACA5]'
                }`}
              >
                <Heart size={18} strokeWidth={1.5} fill={isLiked ? 'currentColor' : 'none'} />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#8FB59E] text-[#0B0D0C] active:scale-95 transition-transform"
              >
                {isLoading ? (
                  <span className="h-3.5 w-3.5 rounded-full border-2 border-[#0B0D0C]/30 border-t-[#0B0D0C] animate-spin" />
                ) : isPlaying ? (
                  <Pause size={16} fill="currentColor" strokeWidth={1.5} />
                ) : (
                  <Play size={16} fill="currentColor" strokeWidth={1.5} className="ml-0.5" />
                )}
              </button>
            </div>

            {/* Thin progress bar along bottom edge */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#2C312E]">
              <div
                className="h-full bg-[#8FB59E] transition-[width] duration-100"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* TABLET & DESKTOP: Floating Frosted Player Bar (md+) */}
      <footer
        onTouchStart={(e) => handleBarTouchStart(e as unknown as React.TouchEvent<HTMLDivElement>)}
        onTouchMove={(e) => handleBarTouchMove(e as unknown as React.TouchEvent<HTMLDivElement>)}
        onTouchEnd={handleBarTouchEnd}
        onTouchCancel={handleBarTouchEnd}
        className="hidden md:flex fixed bottom-3 right-3 md:left-[88px] z-30 h-[84px] bg-[#0B0D0C]/68 backdrop-blur-xl rounded-2xl border border-[#E6EDE3]/10 shadow-[0_12px_36px_rgba(0,0,0,0.6)] px-4 lg:px-6 items-center justify-between gap-2 lg:gap-4 select-none will-change-transform"
      >
        {/* Left: Current Track */}
        <div
          className="flex w-[180px] lg:w-[280px] min-w-0 items-center gap-2.5 lg:gap-3"
          onContextMenu={(e) => {
            if (!track) return;
            e.preventDefault();
            onOpenContextMenu(track, e.clientX, e.clientY);
          }}
        >
          {track ? (
            <>
              <button
                type="button"
                onClick={onExpand}
                aria-label="Open Now Playing view"
                className="group relative shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-[#A6C7B3]"
              >
                {isPlaying && (
                  <span className="pointer-events-none absolute -inset-1 rounded-[10px] border border-[#8FB59E]/30 animate-ring-expand" />
                )}
                <TrackArt
                  videoId={track.video_id}
                  src={track.thumbnail}
                  loading="eager"
                  className="relative h-[52px] w-[52px] rounded-lg object-cover bg-[#1A1D1B] transition-transform duration-200 group-hover:scale-[1.04]"
                />
              </button>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={onExpand}
                  className="block w-full truncate text-left text-[14px] font-medium text-[#E6EDE3] hover:text-[#8FB59E] transition-colors"
                >
                  {track.title}
                </button>
                <div className="truncate text-[12px] text-[#A3ACA5]">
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
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleLike}
                aria-label={isLiked ? 'Unlike song' : 'Like song'}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-all duration-150 active:scale-90 ${
                  isLiked ? 'text-[#8FB59E] animate-heart-pop' : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
                }`}
              >
                <Heart size={18} strokeWidth={1.5} fill={isLiked ? 'currentColor' : 'none'} />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <div className="flex h-[52px] w-[52px] items-center justify-center rounded-lg bg-[#1A1D1B] border border-[#2C312E]">
                <img src="/assets/minusic-mark.svg" alt="" className="h-5 w-5 opacity-60" />
              </div>
              <div>
                <div className="text-[14px] text-[#A3ACA5]">Nothing playing</div>
                <div className="text-[12px] text-[#6F7872]">Pick a track to listen</div>
              </div>
            </div>
          )}
        </div>

        {/* Centre: Controls + Seek */}
        <div className="flex flex-1 max-w-[540px] flex-col items-center gap-1.5">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Toggle shuffle"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors active:scale-95 ${
                shuffle ? 'text-[#8FB59E]' : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
              }`}
            >
              <Shuffle size={17} strokeWidth={1.5} />
            </button>

            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous track"
              disabled={!track}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#A3ACA5] hover:text-[#E6EDE3] active:scale-90 disabled:opacity-40 transition-all"
            >
              <SkipBack size={19} strokeWidth={1.5} />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              disabled={!track}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#8FB59E] text-[#0B0D0C] hover:bg-[#A6C7B3] hover:scale-[1.05] active:scale-[0.96] active:bg-[#6F9A82] disabled:opacity-40 transition-all duration-150"
            >
              {isLoading ? (
                <span className="h-4 w-4 rounded-full border-2 border-[#0B0D0C]/30 border-t-[#0B0D0C] animate-spin" />
              ) : isPlaying ? (
                <Pause size={18} fill="currentColor" strokeWidth={1.5} />
              ) : (
                <Play size={18} fill="currentColor" strokeWidth={1.5} className="ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Next track"
              disabled={!track}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#A3ACA5] hover:text-[#E6EDE3] active:scale-90 disabled:opacity-40 transition-all"
            >
              <SkipForward size={19} strokeWidth={1.5} />
            </button>

            <button
              type="button"
              onClick={onToggleRepeat}
              aria-label="Toggle repeat"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors active:scale-95 ${
                repeat ? 'text-[#8FB59E]' : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
              }`}
            >
              <Repeat size={17} strokeWidth={1.5} />
            </button>
          </div>

          {/* Progress row */}
          <div className="flex w-full items-center gap-2.5">
            <span className="w-10 text-right text-[12px] tabular-nums text-[#6F7872]">
              {formatTime(currentTime)}
            </span>
            <div className="group relative flex h-4 flex-1 items-center">
              <div className="h-1 w-full rounded-full bg-[#2C312E] overflow-hidden">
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
                disabled={!track || duration === 0}
                onChange={(e) => onSeek(Number(e.target.value))}
                aria-label="Seek progress"
                className="absolute inset-0 w-full cursor-pointer opacity-0"
              />
              <div
                className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 rounded-full bg-[#A6C7B3] opacity-0 group-hover:opacity-100 shadow-[0_0_0_4px_rgba(143,181,158,0.18)] transition-opacity"
                style={{ left: `${progressPct}%` }}
              />
            </div>
            <span className="w-10 text-right text-[12px] tabular-nums text-[#6F7872]">
              {formatTime(duration)}
            </span>
          </div>
        </div>

        {/* Right: Lyrics, Queue, Volume, Expand */}
        <div className="flex w-[180px] lg:w-[260px] items-center justify-end gap-1 lg:gap-1.5">
          <button
            type="button"
            onClick={onToggleLyrics}
            aria-label="Toggle lyrics"
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-all ${
              showLyrics ? 'text-[#8FB59E] bg-[#242825]' : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
            }`}
          >
            <Mic2 size={18} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={onToggleQueue}
            aria-label="Toggle queue"
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-all ${
              showQueue ? 'text-[#8FB59E] bg-[#242825]' : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
            }`}
          >
            <ListMusic size={18} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#A3ACA5] hover:text-[#E6EDE3] transition-colors"
          >
            {muted || volume === 0 ? (
              <VolumeX size={18} strokeWidth={1.5} />
            ) : (
              <Volume2 size={18} strokeWidth={1.5} />
            )}
          </button>

          <div className="group relative flex h-4 w-16 lg:w-20 items-center">
            <div className="h-1 w-full rounded-full bg-[#2C312E] overflow-hidden">
              <div className="h-full rounded-full bg-[#8FB59E]" style={{ width: `${volPct}%` }} />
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
            <div
              className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 rounded-full bg-[#A6C7B3] opacity-0 group-hover:opacity-100 shadow-[0_0_0_4px_rgba(143,181,158,0.18)] transition-opacity"
              style={{ left: `${volPct}%` }}
            />
          </div>

          <button
            type="button"
            onClick={onExpand}
            disabled={!track}
            aria-label="Expand Now Playing"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#A3ACA5] hover:text-[#E6EDE3] disabled:opacity-30 transition-colors"
          >
            <Maximize2 size={16} strokeWidth={1.5} />
          </button>
        </div>
      </footer>
    </>
  );
}
