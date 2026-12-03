import { useState } from 'react';
import { UserPlus, Users, X } from 'lucide-react';
import type { PlaylistCollaborator } from '../types';
import { ProfileAvatar } from './ProfileAvatar';

interface CollaboratorsModalProps {
  open: boolean;
  playlistName: string;
  isOwner: boolean;
  currentUserId: string;
  owner?: PlaylistCollaborator;
  collaborators: PlaylistCollaborator[];
  onClose: () => void;
  onAddCollaborator: (username: string) => Promise<void>;
  onRemoveCollaborator: (userId: string) => Promise<void>;
}

export function CollaboratorsModal({
  open,
  playlistName,
  isOwner,
  currentUserId,
  owner,
  collaborators,
  onClose,
  onAddCollaborator,
  onRemoveCollaborator,
}: CollaboratorsModalProps) {
  const [username, setUsername] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = username.trim().replace(/^@/, '');
    if (!clean || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      await onAddCollaborator(clean);
      setUsername('');
    } catch (err) {
      let msg = "Couldn't add collaborator.";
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
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#8FB59E]/15 text-[#8FB59E]">
              <Users size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-semibold text-[#E6EDE3]">
                Collaborators
              </h2>
              <p className="truncate text-[12px] text-[#6F7872]">{playlistName}</p>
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

        {isOwner && (
          <form onSubmit={handleInvite} className="mb-4 space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Friend's @username"
                autoFocus
                className="h-10 flex-1 rounded-xl border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[13px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!username.trim() || submitting}
                className="flex h-10 items-center gap-1.5 rounded-xl bg-[#8FB59E] px-4 text-[13px] font-semibold text-[#0B0D0C] hover:bg-[#A6C7B3] disabled:opacity-40"
              >
                <UserPlus size={14} />
                <span>{submitting ? 'Adding…' : 'Invite'}</span>
              </button>
            </div>
            {error && <p className="text-[12px] text-[#C98A82]">{error}</p>}
          </form>
        )}

        <div className="space-y-2 max-h-64 overflow-y-auto">
          {owner && (
            <div className="flex items-center justify-between rounded-xl bg-[#1A1D1B] px-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <ProfileAvatar name={owner.display_name} avatarUrl={owner.avatar_url} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-[#E6EDE3]">
                    {owner.display_name}
                  </p>
                  <p className="truncate text-[11px] text-[#6F7872]">@{owner.username}</p>
                </div>
              </div>
              <span className="rounded-full bg-[#8FB59E]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#8FB59E]">
                Owner
              </span>
            </div>
          )}

          {collaborators.length === 0 ? (
            <p className="py-4 text-center text-[12px] text-[#6F7872]">
              No collaborators yet. Invite a friend by username to build this playlist together.
            </p>
          ) : (
            collaborators.map((c) => {
              const canRemove = isOwner || c.id === currentUserId;
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl bg-[#1A1D1B] px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProfileAvatar name={c.display_name} avatarUrl={c.avatar_url} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-[#E6EDE3]">
                        {c.display_name}
                      </p>
                      <p className="truncate text-[11px] text-[#6F7872]">@{c.username}</p>
                    </div>
                  </div>
                  {canRemove && (
                    <button
                      type="button"
                      onClick={() => void onRemoveCollaborator(c.id)}
                      className="rounded-lg px-2.5 py-1 text-[11px] text-[#A3ACA5] hover:bg-[#242825] hover:text-[#C98A82] transition-colors"
                    >
                      {c.id === currentUserId ? 'Leave' : 'Remove'}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
