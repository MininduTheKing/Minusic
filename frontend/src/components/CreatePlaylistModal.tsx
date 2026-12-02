import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface CreatePlaylistModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, description: string) => Promise<void>;
}

export function CreatePlaylistModal({ open, onClose, onCreate }: CreatePlaylistModalProps) {
  const [visible, setVisible] = useState(open);
  const [closing, setClosing] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setVisible(true);
      setClosing(false);
    } else if (visible) {
      setClosing(true);
      const t = setTimeout(() => {
        setVisible(false);
        setClosing(false);
      }, 150);
      return () => clearTimeout(t);
    }
  }, [open, visible]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!visible) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onCreate(name.trim(), description.trim());
      setName('');
      setDescription('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 ${
        closing ? 'animate-backdrop-out' : 'animate-backdrop-in'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-playlist-title"
        className={`w-full max-w-md rounded-2xl border border-[#2C312E] bg-[#121413] p-6 shadow-[0_16px_48px_rgba(0,0,0,0.6)] ${
          closing ? 'animate-pop-out' : 'animate-pop-in'
        }`}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2
            id="create-playlist-title"
            className="text-[22px] font-semibold text-[#E6EDE3]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            New playlist
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3] transition-colors"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
              Name
            </label>
            <input
              type="text"
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Evening clearing…"
              className="h-10 w-full rounded-lg border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none transition-colors"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
              Description (optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="A quiet note about this collection…"
              className="w-full rounded-lg border border-[#2C312E] bg-[#1A1D1B] px-3.5 py-2.5 text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none transition-colors resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-full px-5 text-[14px] text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || submitting}
              className="h-10 rounded-full bg-[#8FB59E] px-6 text-[14px] font-medium text-[#0B0D0C] hover:bg-[#A6C7B3] active:scale-[0.98] disabled:opacity-40 transition-all"
            >
              {submitting ? 'Creating…' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
