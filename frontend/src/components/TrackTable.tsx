import { useRef, useState } from 'react';
import { GripVertical, Heart, MoreHorizontal, Pause, Play } from 'lucide-react';
import { api } from '../api';
import type { Track } from '../types';
import { TrackArt } from './TrackArt';

interface TrackTableProps {
  tracks: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onTogglePlay: () => void;
  onToggleLike: (track: Track) => void;
  onOpenContextMenu: (track: Track, x: number, y: number, onRemove?: () => void) => void;
  onRemoveFromPlaylist?: (videoId: string) => void;
  onOpenArtist?: (artistName: string) => void;
  onReorder?: (fromIndex: number, toIndex: number) => void;
}

export function TrackTable({
  tracks,
  currentTrack,
  isPlaying,
  likedIds,
  onPlayTrack,
  onTogglePlay,
  onToggleLike,
  onOpenContextMenu,
  onRemoveFromPlaylist,
  onOpenArtist,
  onReorder,
}: TrackTableProps) {
  const longPressRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  if (tracks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <img
          src="/assets/minusic-mark-currentcolor.svg"
          alt=""
          className="mb-4 h-12 w-12 opacity-20"
        />
        <p className="text-[15px] text-[#6F7872]">Nothing here yet. Add something calm.</p>
      </div>
    );
  }

  return (
    <div className="w-full">
      {/* Header */}
      <div className="grid grid-cols-[48px_1fr_110px] sm:grid-cols-[48px_1fr_1fr_110px] lg:grid-cols-[48px_1.4fr_1fr_1fr_132px] items-center border-b border-[#2C312E] px-2 pb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
        <span className="text-center">#</span>
        <span>Title</span>
        <span className="hidden sm:block">Artist</span>
        <span className="hidden lg:block">Album</span>
        <span className="text-right pr-2">Time</span>
      </div>

      {/* Rows */}
      <div className="mt-1 space-y-0.5">
        {tracks.map((track, idx) => {
          const isCurrent = currentTrack?.video_id === track.video_id;
          const isLiked = likedIds.has(track.video_id);
          const menuKey = `${track.video_id}-${idx}`;

          return (
            <div
              key={menuKey}
              draggable={Boolean(onReorder)}
              onDragStart={(e) => {
                if (!onReorder) return;
                setDragIdx(idx);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(idx));
              }}
              onDragOver={(e) => {
                if (!onReorder) return;
                e.preventDefault();
                if (overIdx !== idx) setOverIdx(idx);
              }}
              onDrop={(e) => {
                if (!onReorder) return;
                e.preventDefault();
                if (dragIdx !== null && dragIdx !== idx) {
                  onReorder(dragIdx, idx);
                }
                setDragIdx(null);
                setOverIdx(null);
              }}
              onDragEnd={() => {
                setDragIdx(null);
                setOverIdx(null);
              }}
              onDoubleClick={() => (isCurrent ? onTogglePlay() : onPlayTrack(track, tracks))}
              onMouseEnter={() => {
                if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
                hoverTimerRef.current = window.setTimeout(() => {
                  api.prefetch(track.video_id);
                }, 150);
              }}
              onMouseLeave={() => {
                if (hoverTimerRef.current) {
                  window.clearTimeout(hoverTimerRef.current);
                  hoverTimerRef.current = null;
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                onOpenContextMenu(
                  track,
                  e.clientX,
                  e.clientY,
                  onRemoveFromPlaylist ? () => onRemoveFromPlaylist(track.video_id) : undefined
                );
              }}
              onTouchStart={(e) => {
                const touch = e.touches[0];
                if (!touch) return;
                const x = touch.clientX;
                const y = touch.clientY;
                longPressRef.current = window.setTimeout(() => {
                  onOpenContextMenu(
                    track,
                    x,
                    y,
                    onRemoveFromPlaylist ? () => onRemoveFromPlaylist(track.video_id) : undefined
                  );
                }, 460);
              }}
              onTouchEnd={() => {
                if (longPressRef.current) {
                  window.clearTimeout(longPressRef.current);
                  longPressRef.current = null;
                }
              }}
              onTouchMove={() => {
                if (longPressRef.current) {
                  window.clearTimeout(longPressRef.current);
                  longPressRef.current = null;
                }
              }}
              className={`group relative grid grid-cols-[40px_1fr_92px] sm:grid-cols-[48px_1fr_1fr_110px] lg:grid-cols-[48px_1.4fr_1fr_1fr_132px] items-center min-h-[54px] md:h-12 rounded-lg px-1.5 md:px-2 transition-colors duration-150 ${
                overIdx === idx && dragIdx !== null && dragIdx !== idx
                  ? 'border-t-2 border-[#8FB59E] bg-[#242825]/60'
                  : isCurrent
                  ? 'bg-[#242825]/85'
                  : 'hover:bg-[#242825]'
              } ${dragIdx === idx ? 'opacity-45' : ''}`}
            >
              {/* # / Play swap / EQ */}
              <div className="flex items-center justify-center gap-0.5">
                {onReorder && (
                  <span
                    className="hidden group-hover:inline-flex cursor-grab text-[#6F7872] active:cursor-grabbing"
                    title="Drag to reorder"
                  >
                    <GripVertical size={13} />
                  </span>
                )}
                {isCurrent && isPlaying ? (
                  <>
                    <div className="flex h-3.5 items-end gap-[2px] group-hover:hidden">
                      <span className="w-[2.5px] h-full rounded-full bg-[#8FB59E] eq-bar-1" />
                      <span className="w-[2.5px] h-full rounded-full bg-[#8FB59E] eq-bar-2" />
                      <span className="w-[2.5px] h-full rounded-full bg-[#8FB59E] eq-bar-3" />
                    </div>
                    <button
                      type="button"
                      onClick={onTogglePlay}
                      aria-label={`Pause ${track.title}`}
                      className="hidden group-hover:flex h-7 w-7 items-center justify-center rounded-full bg-[#1A1D1B] text-[#E6EDE3] active:scale-95 transition-transform"
                    >
                      <Pause size={14} fill="currentColor" strokeWidth={1.5} />
                    </button>
                  </>
                ) : (
                  <>
                    <span
                      className={`text-[12px] tabular-nums group-hover:hidden ${
                        isCurrent ? 'text-[#8FB59E]' : 'text-[#6F7872]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => (isCurrent ? onTogglePlay() : onPlayTrack(track, tracks))}
                      aria-label={`Play ${track.title}`}
                      className="hidden group-hover:flex h-7 w-7 items-center justify-center rounded-full bg-[#1A1D1B] text-[#E6EDE3] active:scale-95 transition-transform"
                    >
                      <Play size={14} fill="currentColor" strokeWidth={1.5} className="ml-0.5" />
                    </button>
                  </>
                )}
              </div>

              {/* Title + Art */}
              <button
                type="button"
                onClick={() => (isCurrent ? onTogglePlay() : onPlayTrack(track, tracks))}
                className="flex min-w-0 items-center gap-3 pr-3 text-left"
              >
                <TrackArt
                  videoId={track.video_id}
                  src={track.thumbnail}
                  className="h-8 w-8 shrink-0 rounded object-cover bg-[#1A1D1B]"
                />
                <div className="min-w-0">
                  <div
                    className={`truncate text-[15px] leading-snug transition-colors ${
                      isCurrent ? 'font-medium text-[#8FB59E]' : 'text-[#E6EDE3]'
                    }`}
                  >
                    {track.title}
                  </div>
                  <div className="truncate text-[12px] text-[#A3ACA5] sm:hidden">
                    {track.artist}
                  </div>
                </div>
              </button>

              {/* Artist */}
              <div className="hidden sm:block truncate pr-3 text-[13px] text-[#A3ACA5]">
                {onOpenArtist ? (
                  track.artist.split(',').map((part, aIdx, arr) => {
                    const name = part.trim();
                    return (
                      <span key={`${name}-${aIdx}`}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenArtist(name);
                          }}
                          className="cursor-pointer hover:underline hover:text-[#E6EDE3] transition-colors"
                        >
                          {name}
                        </button>
                        {aIdx < arr.length - 1 ? ', ' : ''}
                      </span>
                    );
                  })
                ) : (
                  track.artist
                )}
              </div>

              {/* Album */}
              <div className="hidden lg:block truncate pr-3 text-[13px] text-[#6F7872]">
                {track.album || '—'}
              </div>

              {/* Actions + Duration */}
              <div className="flex items-center justify-end gap-1 pr-1">
                <button
                  type="button"
                  onClick={() => onToggleLike(track)}
                  aria-label={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                  className={`flex h-7 w-7 items-center justify-center rounded-md transition-all duration-150 active:scale-90 ${
                    isLiked
                      ? 'text-[#8FB59E] opacity-100 animate-heart-pop'
                      : 'text-[#A3ACA5] opacity-0 group-hover:opacity-100 hover:text-[#E6EDE3]'
                  }`}
                >
                  <Heart size={15} strokeWidth={1.5} fill={isLiked ? 'currentColor' : 'none'} />
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    onOpenContextMenu(
                      track,
                      rect.right - 220,
                      rect.bottom + 6,
                      onRemoveFromPlaylist ? () => onRemoveFromPlaylist(track.video_id) : undefined
                    );
                  }}
                  aria-label="Track options"
                  className="flex h-8 w-8 md:h-7 md:w-7 items-center justify-center rounded-md text-[#A3ACA5] opacity-100 md:opacity-0 md:group-hover:opacity-100 hover:text-[#E6EDE3] transition-opacity"
                >
                  <MoreHorizontal size={17} strokeWidth={1.5} />
                </button>

                <span className="w-10 text-right text-[12px] tabular-nums text-[#A3ACA5]">
                  {track.duration || '—'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
