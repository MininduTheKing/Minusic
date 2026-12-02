import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

interface ImportPlaylistModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (url: string, name: string) => Promise<void>;
}

export function ImportPlaylistModal({ open, onClose, onImport }: ImportPlaylistModalProps) {
  const [visible, setVisible] = useState(open);
  const [closing, setClosing] = useState(false);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setVisible(true);
      setClosing(false);
      setError(null);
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
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loading, open, onClose]);

  if (!visible) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      await onImport(url.trim(), name.trim());
      setUrl('');
      setName('');
      onClose();
    } catch (err: any) {
      let msg = 'Could not import this playlist. Make sure it is public.';
      try {
        const parsed = JSON.parse(err?.message || '');
        if (parsed?.detail) msg = parsed.detail;
      } catch {
        if (err?.message) msg = err.message;
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 ${
        closing ? 'animate-backdrop-out' : 'animate-backdrop-in'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-playlist-title"
        className={`w-full max-w-md rounded-2xl border border-[#2C312E] bg-[#121413] p-6 shadow-[0_16px_48px_rgba(0,0,0,0.6)] ${
          closing ? 'animate-pop-out' : 'animate-pop-in'
        }`}
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Download size={18} strokeWidth={1.5} className="text-[#8FB59E]" />
            <h2
              id="import-playlist-title"
              className="text-[22px] font-semibold text-[#E6EDE3]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Import playlist
            </h2>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3] transition-colors disabled:opacity-40"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <p className="mb-4 text-[13px] text-[#A3ACA5]">
          Paste a public <span className="text-[#E6EDE3]">Spotify</span> or{' '}
          <span className="text-[#E6EDE3]">YouTube / YouTube Music</span> playlist link.
        </p>

        {error && (
          <div className="mb-4 rounded-lg border border-[#C98A82]/30 bg-[#C98A82]/10 px-3.5 py-2 text-[13px] text-[#E6EDE3]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
              Playlist URL
            </label>
            <input
              type="url"
              autoFocus
              required
              disabled={loading}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://open.spotify.com/playlist/..."
              className="h-10 w-full rounded-lg border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none transition-colors disabled:opacity-60"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
              Custom name (optional)
            </label>
            <input
              type="text"
              disabled={loading}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Leave blank to use original title"
              className="h-10 w-full rounded-lg border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none transition-colors disabled:opacity-60"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="h-10 rounded-full px-5 text-[14px] text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3] transition-colors disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!url.trim() || loading}
              className="h-10 rounded-full bg-[#8FB59E] px-6 text-[14px] font-medium text-[#0B0D0C] hover:bg-[#A6C7B3] active:scale-[0.98] disabled:opacity-40 transition-all"
            >
              {loading ? 'Importing & matching…' : 'Import'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
