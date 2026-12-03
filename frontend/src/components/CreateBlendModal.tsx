import { useState } from 'react';
import { Sparkles, X } from 'lucide-react';

interface CreateBlendModalProps {
  open: boolean;
  onClose: () => void;
  onCreateBlend: (username: string) => Promise<void>;
}

export function CreateBlendModal({ open, onClose, onCreateBlend }: CreateBlendModalProps) {
  const [username, setUsername] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = username.trim().replace(/^@/, '');
    if (!clean || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      await onCreateBlend(clean);
      setUsername('');
      onClose();
    } catch (err) {
      let msg = "Couldn't create Blend.";
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          msg = parsed?.detail || err.message;
        } catch {
          msg = err.message;
        }
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 animate-backdrop-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[#2C312E] bg-[#121413] p-6 shadow-2xl animate-pop-in">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#8FB59E]/15 text-[#8FB59E]">
              <Sparkles size={18} />
            </div>
            <div>
              <h2 className="text-[18px] font-semibold text-[#E6EDE3]">Create a Blend</h2>
              <p className="text-[12px] text-[#6F7872]">
                Mix your top songs &amp; likes with a friend
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3]"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[#A3ACA5]">
              Friend&apos;s Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="@username"
              autoFocus
              required
              className="h-11 w-full rounded-xl border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
            />
          </div>

          <p className="text-[12px] leading-relaxed text-[#6F7872]">
            Minusic calculates your <strong>Taste Match %</strong> and weaves both of your top
            streams and liked songs into a shared playlist you can refresh anytime.
          </p>

          {error && (
            <div className="rounded-xl border border-[#C98A82]/30 bg-[#C98A82]/10 px-3.5 py-2 text-[12px] text-[#C98A82]">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-full px-4 text-[13px] text-[#A3ACA5] hover:text-[#E6EDE3]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!username.trim() || submitting}
              className="flex h-10 items-center gap-1.5 rounded-full bg-[#8FB59E] px-5 text-[13px] font-semibold text-[#0B0D0C] hover:bg-[#A6C7B3] disabled:opacity-40"
            >
              <Sparkles size={14} />
              <span>{submitting ? 'Blending…' : 'Create Blend'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
