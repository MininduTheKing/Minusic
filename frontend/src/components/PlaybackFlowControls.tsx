interface PlaybackFlowControlsProps {
  crossfadeSeconds: number;
  autoplaySimilar: boolean;
  onCrossfadeChange: (seconds: number) => void;
  onToggleAutoplaySimilar: () => void;
}

export function PlaybackFlowControls({
  crossfadeSeconds,
  autoplaySimilar,
  onCrossfadeChange,
  onToggleAutoplaySimilar,
}: PlaybackFlowControlsProps) {
  return (
    <div className="rounded-xl border border-[#2C312E] bg-[#1A1D1B]/70 p-3 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-[#E6EDE3]">Autoplay similar tracks</p>
          <p className="text-[11px] text-[#6F7872]">Keep playing related songs when queue ends</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoplaySimilar}
          aria-label="Toggle autoplay similar tracks"
          onClick={onToggleAutoplaySimilar}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
            autoplaySimilar ? 'bg-[#8FB59E]' : 'bg-[#2C312E]'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[#0B0D0C] transition-transform ${
              autoplaySimilar ? 'translate-x-4.5' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      <div className="space-y-1.5 border-t border-[#2C312E]/70 pt-2.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-[#E6EDE3]">Crossfade</span>
          <span className="tabular-nums text-[11px] font-medium text-[#8FB59E]">
            {crossfadeSeconds === 0 ? 'Gapless (0s)' : `${crossfadeSeconds}s`}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={8}
          step={1}
          value={crossfadeSeconds}
          onChange={(e) => onCrossfadeChange(Number(e.target.value))}
          aria-label="Crossfade duration in seconds"
          className="h-1.5 w-full cursor-pointer accent-[#8FB59E]"
        />
      </div>
    </div>
  );
}
