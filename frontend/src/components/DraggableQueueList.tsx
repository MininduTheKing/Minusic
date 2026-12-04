import { useState } from 'react';
import { GripVertical, ListPlus, RefreshCw, X } from 'lucide-react';
import type { Track } from '../types';
import { TrackArt } from './TrackArt';

interface DraggableQueueListProps {
  queue: Track[];
  hasCurrentTrack: boolean;
  onSelectTrack: (track: Track) => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onRemoveQueueIndex: (index: number) => void;
  onClearQueue: () => void;
  onSaveQueueAsPlaylist: () => void;
  onOpenContextMenu?: (track: Track, x: number, y: number) => void;
}

export function DraggableQueueList({
  queue,
  hasCurrentTrack,
  onSelectTrack,
  onReorderQueue,
  onRemoveQueueIndex,
  onClearQueue,
  onSaveQueueAsPlaylist,
  onOpenContextMenu,
}: DraggableQueueListProps) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
          Next in Queue ({queue.length})
        </span>
        <div className="flex items-center gap-1.5">
          {(hasCurrentTrack || queue.length > 0) && (
            <button
              type="button"
              onClick={onSaveQueueAsPlaylist}
              title="Save queue as playlist"
              className="flex items-center gap-1 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-2.5 py-1 text-[11px] font-medium text-[#A3ACA5] hover:border-[#8FB59E]/50 hover:text-[#E6EDE3] transition-colors"
            >
              <ListPlus size={12} />
              <span>Save</span>
            </button>
          )}
          {(hasCurrentTrack || queue.length > 0) && (
            <button
              type="button"
              onClick={onClearQueue}
              title={hasCurrentTrack ? 'Clear queue & refill with similar songs' : 'Clear queue'}
              className="flex items-center gap-1 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-2.5 py-1 text-[11px] font-medium text-[#A3ACA5] hover:border-[#8FB59E]/50 hover:text-[#8FB59E] transition-colors"
            >
              <RefreshCw size={11} />
              <span>{hasCurrentTrack ? 'Refresh Queue' : 'Clear'}</span>
            </button>
          )}
        </div>
      </div>

      {queue.length === 0 ? (
        <p className="text-[13px] text-[#6F7872]">
          Play a song to load radio recommendations.
        </p>
      ) : (
        <div className="space-y-1">
          {queue.map((t, i) => (
            <div
              key={`${t.video_id}-${i}`}
              draggable
              onDragStart={(e) => {
                setDragIdx(i);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(i));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (overIdx !== i) setOverIdx(i);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIdx !== null && dragIdx !== i) {
                  onReorderQueue(dragIdx, i);
                }
                setDragIdx(null);
                setOverIdx(null);
              }}
              onDragEnd={() => {
                setDragIdx(null);
                setOverIdx(null);
              }}
              onContextMenu={(e) => {
                if (!onOpenContextMenu) return;
                e.preventDefault();
                onOpenContextMenu(t, e.clientX, e.clientY);
              }}
              className={`group flex items-center gap-2 rounded-lg p-1.5 transition-colors ${
                overIdx === i && dragIdx !== null && dragIdx !== i
                  ? 'border-t-2 border-[#8FB59E] bg-[#242825]/60'
                  : 'hover:bg-[#242825]'
              } ${dragIdx === i ? 'opacity-45' : ''}`}
            >
              <span
                className="cursor-grab text-[#6F7872] opacity-40 group-hover:opacity-100 active:cursor-grabbing"
                title="Drag to reorder"
              >
                <GripVertical size={14} />
              </span>
              <button
                type="button"
                onClick={() => onSelectTrack(t)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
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
              </button>
              <span className="text-[11px] tabular-nums text-[#6F7872] group-hover:hidden">
                {t.duration || ''}
              </span>
              <button
                type="button"
                onClick={() => onRemoveQueueIndex(i)}
                aria-label={`Remove ${t.title} from queue`}
                className="hidden group-hover:flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#6F7872] hover:bg-[#1A1D1B] hover:text-[#C98A82]"
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
