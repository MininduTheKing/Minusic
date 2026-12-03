import { useState } from 'react';
import { BadgeCheck, Disc3, Play, Radio, Shuffle, UserCheck, UserPlus } from 'lucide-react';
import type { ArtistProfile, Track } from '../types';
import { getCoverTemplate } from '../utils/coverArt';
import { TrackTable } from './TrackTable';

interface ArtistProfileViewProps {
  profile: ArtistProfile;
  currentTrack: Track | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  isFollowed: boolean;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onShufflePlay: (tracks: Track[]) => void;
  onTogglePlay: () => void;
  onToggleLike: (track: Track) => void;
  onOpenContextMenu: (track: Track, x: number, y: number) => void;
  onToggleFollow: () => void;
  onOpenRadio: () => void;
  onOpenAlbum: (browseId: string) => void;
  onOpenArtist: (browseId: string, name: string) => void;
}

export function ArtistProfileView({
  profile,
  currentTrack,
  isPlaying,
  likedIds,
  isFollowed,
  onPlayTrack,
  onShufflePlay,
  onTogglePlay,
  onToggleLike,
  onOpenContextMenu,
  onToggleFollow,
  onOpenRadio,
  onOpenAlbum,
  onOpenArtist,
}: ArtistProfileViewProps) {
  const [showAllSongs, setShowAllSongs] = useState(false);
  const [releaseTab, setReleaseTab] = useState<'all' | 'albums' | 'singles'>('all');
  const [bioExpanded, setBioExpanded] = useState(false);

  const visibleSongs = showAllSongs ? profile.top_songs : profile.top_songs.slice(0, 5);
  const allReleases =
    releaseTab === 'albums'
      ? profile.albums
      : releaseTab === 'singles'
      ? profile.singles
      : [...profile.albums, ...profile.singles];

  const statsLine = [
    profile.monthly_listeners ? `${profile.monthly_listeners} monthly listeners` : '',
    profile.subscribers ? `${profile.subscribers} subscribers` : '',
    profile.views || '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-8 pb-10">
      {/* Spotify-style Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-[#2C312E] bg-[#1A1D1B]">
        {profile.banner ? (
          <img
            src={profile.banner}
            alt={profile.name}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
          />
        ) : null}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,13,12,0.25) 0%, rgba(18,20,19,0.72) 55%, #121413 100%)',
          }}
        />

        <div className="relative z-10 flex flex-col justify-end px-5 sm:px-8 pt-24 sm:pt-32 pb-6">
          <div className="mb-2 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#E6EDE3]">
            <BadgeCheck size={16} className="text-[#8FB59E]" />
            <span>Verified Artist</span>
          </div>
          <h1
            className="text-4xl sm:text-6xl font-bold tracking-tight text-[#E6EDE3] leading-none"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {profile.name}
          </h1>
          {statsLine && (
            <p className="mt-3 text-[13px] sm:text-[14px] text-[#E6EDE3]/80">{statsLine}</p>
          )}

          {/* Action Bar */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={profile.top_songs.length === 0}
              onClick={() =>
                profile.top_songs[0] && onPlayTrack(profile.top_songs[0], profile.top_songs)
              }
              aria-label="Play popular songs"
              className="flex h-14 w-14 items-center justify-center rounded-full bg-[#8FB59E] text-[#0B0D0C] shadow-[0_8px_24px_rgba(0,0,0,0.4)] hover:bg-[#A6C7B3] hover:scale-[1.04] active:scale-[0.97] disabled:opacity-40 transition-all"
            >
              <Play size={22} fill="currentColor" strokeWidth={1.5} className="ml-0.5" />
            </button>

            <button
              type="button"
              disabled={profile.top_songs.length === 0}
              onClick={() => onShufflePlay(profile.top_songs)}
              aria-label="Shuffle play"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#2C312E] bg-[#1A1D1B]/90 text-[#E6EDE3] hover:bg-[#242825] disabled:opacity-40 transition-colors"
            >
              <Shuffle size={17} strokeWidth={1.5} />
            </button>

            <button
              type="button"
              onClick={onToggleFollow}
              className={`flex h-10 items-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-colors ${
                isFollowed
                  ? 'border-[#8FB59E] bg-[#8FB59E]/15 text-[#8FB59E]'
                  : 'border-[#E6EDE3]/25 bg-[#1A1D1B]/80 text-[#E6EDE3] hover:border-[#E6EDE3]/60'
              }`}
            >
              {isFollowed ? <UserCheck size={15} /> : <UserPlus size={15} />}
              <span>{isFollowed ? 'Following' : 'Follow'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenRadio}
              className="flex h-10 items-center gap-2 rounded-full border border-[#2C312E] bg-[#1A1D1B]/80 px-4 text-[13px] font-medium text-[#A3ACA5] hover:text-[#E6EDE3] hover:bg-[#242825] transition-colors"
            >
              <Radio size={15} className="text-[#8FB59E]" />
              <span>Artist Radio</span>
            </button>
          </div>
        </div>
      </div>

      {/* Popular Songs */}
      {profile.top_songs.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2
              className="text-[22px] font-semibold tracking-tight text-[#E6EDE3]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Popular
            </h2>
            {profile.top_songs.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllSongs((v) => !v)}
                className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ACA5] hover:text-[#E6EDE3] transition-colors"
              >
                {showAllSongs ? 'Show less' : 'See more'}
              </button>
            )}
          </div>
          <TrackTable
            tracks={visibleSongs}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            likedIds={likedIds}
            onPlayTrack={onPlayTrack}
            onTogglePlay={onTogglePlay}
            onToggleLike={onToggleLike}
            onOpenContextMenu={onOpenContextMenu}
            onOpenArtist={(name) => onOpenArtist('', name)}
          />
        </section>
      )}

      {/* Discography (Albums & Singles) */}
      {(profile.albums.length > 0 || profile.singles.length > 0) && (
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2
              className="text-[22px] font-semibold tracking-tight text-[#E6EDE3]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Discography
            </h2>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Popular releases' },
                  { id: 'albums', label: `Albums (${profile.albums.length})` },
                  { id: 'singles', label: `Singles & EPs (${profile.singles.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setReleaseTab(t.id)}
                  className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                    releaseTab === t.id
                      ? 'bg-[#8FB59E] text-[#0B0D0C]'
                      : 'bg-[#1A1D1B] text-[#A3ACA5] hover:text-[#E6EDE3]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {allReleases.length === 0 ? (
            <p className="text-[13px] text-[#6F7872]">No releases in this category.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {allReleases.map((rel) => (
                <button
                  key={`${rel.browse_id}-${rel.type}`}
                  type="button"
                  onClick={() => onOpenAlbum(rel.browse_id)}
                  className="group rounded-xl bg-[#1A1D1B] p-3 text-left hover:bg-[#242825] transition-colors"
                >
                  <div className="mb-2.5 aspect-square overflow-hidden rounded-lg bg-[#121413]">
                    {rel.thumbnail ? (
                      <img
                        src={rel.thumbnail}
                        alt={rel.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#6F7872]">
                        <Disc3 size={28} />
                      </div>
                    )}
                  </div>
                  <div className="truncate text-[14px] font-medium text-[#E6EDE3]">{rel.title}</div>
                  <div className="truncate text-[12px] text-[#6F7872]">
                    {[rel.year, rel.type].filter(Boolean).join(' · ')}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Fans Also Like */}
      {profile.related_artists.length > 0 && (
        <section>
          <h2
            className="mb-4 text-[22px] font-semibold tracking-tight text-[#E6EDE3]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Fans also like
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {profile.related_artists.map((rel) => (
              <button
                key={rel.browse_id}
                type="button"
                onClick={() => onOpenArtist(rel.browse_id, rel.name)}
                className="group flex flex-col items-center rounded-xl bg-[#1A1D1B] p-4 text-center hover:bg-[#242825] transition-colors"
              >
                <div className="mb-3 h-24 w-24 overflow-hidden rounded-full bg-[#121413] ring-1 ring-[#2C312E]">
                  <img
                    src={rel.thumbnail || getCoverTemplate(rel.browse_id)}
                    alt={rel.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
                  />
                </div>
                <div className="w-full truncate text-[14px] font-medium text-[#E6EDE3]">
                  {rel.name}
                </div>
                <div className="mt-0.5 text-[12px] text-[#6F7872]">
                  {rel.subscribers ? `${rel.subscribers} subscribers` : 'Artist'}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* About / Bio */}
      {profile.description && (
        <section>
          <h2
            className="mb-3 text-[22px] font-semibold tracking-tight text-[#E6EDE3]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            About
          </h2>
          <div className="rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row gap-5">
              {profile.avatar && (
                <img
                  src={profile.avatar}
                  alt={profile.name}
                  className="h-24 w-24 shrink-0 rounded-xl object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                {statsLine && (
                  <p className="mb-2 text-[13px] font-semibold text-[#8FB59E]">{statsLine}</p>
                )}
                <p
                  className={`text-[14px] leading-relaxed text-[#A3ACA5] whitespace-pre-line ${
                    bioExpanded ? '' : 'line-clamp-4'
                  }`}
                >
                  {profile.description}
                </p>
                {profile.description.length > 220 && (
                  <button
                    type="button"
                    onClick={() => setBioExpanded((v) => !v)}
                    className="mt-2 text-[12px] font-semibold text-[#E6EDE3] hover:text-[#8FB59E]"
                  >
                    {bioExpanded ? 'Show less' : 'Read more'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
