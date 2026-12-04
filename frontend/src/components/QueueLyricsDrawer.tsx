import { X } from 'lucide-react';
import type { Track } from '../types';
import { PlaybackFlowControls } from './PlaybackFlowControls';
import { TrackArt } from './TrackArt';

interface QueueLyricsDrawerProps {
  mode: 'queue' | 'lyrics' | null;
  currentTrack: Track | null;
  queue: Track[];
  lyrics: string;
  lyricsLoading: boolean;
  crossfadeSeconds: number;
  autoplaySimilar: boolean;
  onCrossfadeChange: (seconds: number) => void;
  onToggleAutoplaySimilar: () => void;
  onClose: () => void;
  onSelectTrack: (track: Track) => void;
  onOpenContextMenu: (track: Track, x: number, y: number) => void;
}

export function QueueLyricsDrawer({
  mode,
  currentTrack,
  queue,
  lyrics,
  lyricsLoading,
  crossfadeSeconds,
  autoplaySimilar,
  onCrossfadeChange,
  onToggleAutoplaySimilar,
  onClose,
  onSelectTrack,
  onOpenContextMenu,
}: QueueLyricsDrawerProps) {
  const isOpen = mode !== null;

  return (
    <aside
      className={`shrink-0 border-l bg-[#121413] flex flex-col overflow-hidden transition-[width,opacity,border-color] duration-200 ease-[cubic-bezier(.2,.7,.2,1)] fixed right-0 top-0 bottom-[88px] z-40 lg:static lg:h-full shadow-[-12px_0_32px_rgba(0,0,0,0.45)] lg:shadow-none ${
        isOpen ? 'w-80 opacity-100 border-[#2C312E]' : 'w-0 opacity-0 border-transparent pointer-events-none'
      }`}
    >
      <div className="w-80 flex flex-col h-full">
        <div className="flex items-center justify-between border-b border-[#2C312E] px-5 py-4">
          <h2
            className="text-[18px] font-semibold text-[#E6EDE3]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {mode === 'queue' ? 'Up Next' : 'Lyrics'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3] transition-colors"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {mode === 'queue' ? (
            <div className="space-y-4">
              <PlaybackFlowControls
                crossfadeSeconds={crossfadeSeconds}
                autoplaySimilar={autoplaySimilar}
                onCrossfadeChange={onCrossfadeChange}
                onToggleAutoplaySimilar={onToggleAutoplaySimilar}
              />
              {currentTrack && (
                <div>
                  <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
                    Now Playing
                  </div>
                  <div className="flex items-center gap-3 rounded-lg bg-[#242825]/80 p-2.5">
                    <TrackArt
                      videoId={currentTrack.video_id}
                      src={currentTrack.thumbnail}
                      className="h-10 w-10 rounded object-cover bg-[#1A1D1B]"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-medium text-[#8FB59E]">
                        {currentTrack.title}
                      </div>
                      <div className="truncate text-[12px] text-[#A3ACA5]">
                        {currentTrack.artist}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
                  Next in Queue
                </div>
                {queue.length === 0 ? (
                  <p className="text-[13px] text-[#6F7872]">
                    Play a song to load radio recommendations.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {queue.map((t, i) => (
                      <button
                        key={`${t.video_id}-${i}`}
                        type="button"
                        onClick={() => onSelectTrack(t)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onOpenContextMenu(t, e.clientX, e.clientY);
                        }}
                        className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-[#242825] transition-colors"
                      >
                        <TrackArt
                          videoId={t.video_id}
                          src={t.thumbnail}
                          className="h-9 w-9 shrink-0 rounded object-cover bg-[#1A1D1B]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] text-[#E6EDE3]">{t.title}</div>
                          <div className="truncate text-[12px] text-[#A3ACA5]">{t.artist}</div>
                        </div>
                        <span className="text-[11px] tabular-nums text-[#6F7872]">
                          {t.duration || ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              {lyricsLoading ? (
                <p className="text-[14px] text-[#6F7872]">Finding lyrics…</p>
              ) : lyrics ? (
                <pre className="whitespace-pre-wrap font-sans text-[14px] leading-relaxed text-[#A3ACA5]">
                  {lyrics}
                </pre>
              ) : (
                <p className="text-[14px] text-[#6F7872]">No lyrics available for this track.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
