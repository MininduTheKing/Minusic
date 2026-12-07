import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  Disc3,
  Flame,
  ListPlus,
  Moon,
  Music2,
  Play,
  Share2,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  UserCheck,
} from 'lucide-react';
import { api } from '../api';
import type { StatsPeriod, Track, UserListeningStats } from '../types';
import { TrackArt } from './TrackArt';

interface StatsViewProps {
  onPlayTrack: (track: Track, list?: Track[]) => void;
  onOpenArtist: (artistName: string) => void;
  onPlaylistSaved: (playlistId: string) => void;
  onToast: (msg: string) => void;
  currentUser?: { display_name: string } | null;
}

const PERIOD_LABELS: { id: StatsPeriod; label: string }[] = [
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'year', label: 'This Year' },
  { id: 'all', label: 'All Time' },
];

export function StatsView({
  onPlayTrack,
  onOpenArtist,
  onPlaylistSaved,
  onToast,
  currentUser,
}: StatsViewProps) {
  const [period, setPeriod] = useState<StatsPeriod>('all');
  const [stats, setStats] = useState<UserListeningStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [sharingCard, setSharingCard] = useState(false);

  const shareStoryCard = async () => {
    if (!stats || sharingCard) return;
    setSharingCard(true);
    try {
      const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1920;
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable');
      const bg = ctx.createLinearGradient(0, 0, 1080, 1920); bg.addColorStop(0, '#1E2A23'); bg.addColorStop(1, '#0B0D0C');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, 1080, 1920);
      ctx.fillStyle = '#8FB59E'; ctx.font = '600 30px system-ui'; ctx.fillText('MINUSIC · YOUR SOUND', 84, 112);
      ctx.fillStyle = '#E6EDE3'; ctx.font = '700 68px Georgia'; ctx.fillText((currentUser?.display_name || 'Your listening').slice(0, 24), 84, 230);
      ctx.fillStyle = '#A3ACA5'; ctx.font = '36px system-ui'; ctx.fillText(PERIOD_LABELS.find(p => p.id === period)?.label || 'All Time', 84, 294);
      const metrics = [[stats.summary.total_minutes.toLocaleString(), 'MINUTES'], [stats.summary.total_plays.toLocaleString(), 'PLAYS'], [String(stats.summary.longest_streak_days), 'DAY STREAK']];
      metrics.forEach(([value,label], i) => { const x=84+i*310; ctx.fillStyle='#1A1D1B'; ctx.beginPath(); ctx.roundRect(x,360,280,190,24); ctx.fill(); ctx.fillStyle='#8FB59E'; ctx.font='700 48px system-ui'; ctx.fillText(value,x+24,445); ctx.fillStyle='#A3ACA5'; ctx.font='22px system-ui'; ctx.fillText(label,x+24,500); });
      ctx.fillStyle='#E6EDE3'; ctx.font='700 38px Georgia'; ctx.fillText('TOP TRACKS',84,660);
      stats.top_tracks.slice(0,5).forEach((t,i)=>{const y=730+i*112;ctx.fillStyle='#8FB59E';ctx.font='600 28px system-ui';ctx.fillText(String(i+1),88,y);ctx.fillStyle='#E6EDE3';ctx.fillText(t.title.slice(0,36),150,y);ctx.fillStyle='#A3ACA5';ctx.font='22px system-ui';ctx.fillText(t.artist.slice(0,42),150,y+36);});
      ctx.fillStyle='#E6EDE3'; ctx.font='700 38px Georgia'; ctx.fillText('TOP ARTISTS',84,1360);
      stats.top_artists.slice(0,5).forEach((a,i)=>{const y=1430+i*70;ctx.fillStyle='#8FB59E';ctx.font='600 26px system-ui';ctx.fillText(String(i+1),88,y);ctx.fillStyle='#E6EDE3';ctx.fillText(a.artist.slice(0,42),150,y);});
      ctx.fillStyle='#6F7872';ctx.font='24px system-ui';ctx.fillText('Listen closer · minusic.vercel.app',84,1830);
      const blob = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG rendering failed')),'image/png'));
      const file=new File([blob],'minusic-your-sound.png',{type:'image/png'});
      if(navigator.share && navigator.canShare?.({files:[file]})) await navigator.share({files:[file],title:'My Minusic listening stats'});
      else {const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=file.name;a.click();URL.revokeObjectURL(url);onToast('Story card downloaded');}
    } catch (e) { if (!(e instanceof DOMException && e.name==='AbortError')) onToast("Couldn't create story card"); }
    finally {setSharingCard(false);}
  };

  const loadStats = useCallback(async (p: StatsPeriod) => {
    setLoading(true);
    try {
      const res = await api.getStats(p);
      setStats(res);
    } catch {
      onToast("Couldn't load listening stats.");
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadStats(period);
  }, [period, loadStats]);

  const handleSaveTopPlaylist = async () => {
    if (!stats || stats.top_tracks.length === 0 || savingPlaylist) return;
    setSavingPlaylist(true);
    try {
      const periodLabel = PERIOD_LABELS.find((p) => p.id === period)?.label || 'All Time';
      const pl = await api.createPlaylist(
        `My Top Songs (${periodLabel})`,
        `Your most-played tracks from Minusic (${periodLabel}).`
      );
      for (const track of stats.top_tracks) {
        await api.addTrackToPlaylist(pl.id, {
          video_id: track.video_id,
          title: track.title,
          artist: track.artist,
          album: track.album || '',
          duration: track.duration || '',
          thumbnail: track.thumbnail || '',
        });
      }
      onToast(`Saved "${pl.name}" to your library`);
      onPlaylistSaved(pl.id);
    } catch {
      onToast("Couldn't save Top Songs playlist.");
    } finally {
      setSavingPlaylist(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="space-y-5 pb-8">
        <div className="h-24 rounded-2xl bg-[#1A1D1B] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-[#1A1D1B] animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-[#1A1D1B] animate-pulse" />
      </div>
    );
  }

  if (!stats || stats.summary.total_plays === 0) {
    return (
      <div className="pb-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8FB59E]">
              PERSONAL TELEMETRY
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-[#E6EDE3]">
              Your Listening Stats
            </h1>
          </div>
          <div className="flex items-center gap-1.5 rounded-full border border-[#2C312E] bg-[#1A1D1B] p-1">
            {PERIOD_LABELS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                  period === p.id
                    ? 'bg-[#8FB59E] text-[#0B0D0C]'
                    : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#2C312E] bg-[#1A1D1B]/60 py-20 px-6 text-center">
          <Sparkles size={32} className="mb-3 text-[#8FB59E]" strokeWidth={1.5} />
          <h2 className="text-[18px] font-semibold text-[#E6EDE3]">No plays in this period yet</h2>
          <p className="mt-1.5 max-w-md text-[13px] text-[#6F7872]">
            Start listening to music and your personal Wrapped-style stats — top artists, songs,
            listening streaks, and eras — will appear here anytime you check.
          </p>
        </div>
      </div>
    );
  }

  const topSong = stats.top_tracks[0];
  const topArtist = stats.top_artists[0];
  const totalTimeBucketPlays =
    stats.time_of_day.buckets.morning +
    stats.time_of_day.buckets.afternoon +
    stats.time_of_day.buckets.evening +
    stats.time_of_day.buckets.night;

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-6 pb-8">
      {/* Header & Timeframe Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8FB59E]">
            YOUR WRAPPED · ANYTIME
          </p>
          <h1
            className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#E6EDE3]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Listening Stats
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 self-start sm:self-auto">
          <button type="button" onClick={() => void shareStoryCard()} disabled={sharingCard} className="flex h-9 items-center gap-2 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[12px] font-medium text-[#E6EDE3] hover:border-[#8FB59E]/50 disabled:opacity-50"><Share2 size={14} className="text-[#8FB59E]" />{sharingCard ? 'Preparing…' : 'Share Story Card'}</button>
          <div className="flex items-center gap-1 rounded-full border border-[#2C312E] bg-[#1A1D1B] p-1">
          {PERIOD_LABELS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`rounded-full px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-[12px] font-medium transition-colors ${
                period === p.id
                  ? 'bg-[#8FB59E] text-[#0B0D0C]'
                  : 'text-[#A3ACA5] hover:text-[#E6EDE3]'
              }`}
            >
              {p.label}
            </button>
          ))}
          </div>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-5">
          <div className="flex items-center justify-between text-[#A3ACA5]">
            <span className="text-[11px] font-medium uppercase tracking-wider">Time Listened</span>
            <Clock size={15} className="text-[#8FB59E]" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold text-[#E6EDE3]">
            {stats.summary.total_minutes.toLocaleString()}{' '}
            <span className="text-[14px] font-normal text-[#6F7872]">min</span>
          </p>
          <p className="mt-1 text-[12px] text-[#6F7872]">
            {(stats.summary.total_minutes / 60).toFixed(1)} hours · {stats.summary.total_plays} streams
          </p>
        </div>

        <div className="rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-5">
          <div className="flex items-center justify-between text-[#A3ACA5]">
            <span className="text-[11px] font-medium uppercase tracking-wider">Listening Streak</span>
            <Flame size={15} className="text-[#8FB59E]" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold text-[#E6EDE3]">
            {stats.summary.longest_streak_days}{' '}
            <span className="text-[14px] font-normal text-[#6F7872]">
              {stats.summary.longest_streak_days === 1 ? 'day' : 'days'}
            </span>
          </p>
          <p className="mt-1 text-[12px] text-[#6F7872]">
            Current streak: {stats.summary.current_streak_days}d
            {stats.peak_day ? ` · Peak: ${stats.peak_day.plays} plays` : ''}
          </p>
        </div>

        <div className="rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-5">
          <div className="flex items-center justify-between text-[#A3ACA5]">
            <span className="text-[11px] font-medium uppercase tracking-wider">Unique Music</span>
            <Music2 size={15} className="text-[#8FB59E]" />
          </div>
          <p className="mt-2 text-2xl sm:text-3xl font-semibold text-[#E6EDE3]">
            {stats.summary.unique_tracks}
            <span className="text-[14px] font-normal text-[#6F7872]"> songs</span>
          </p>
          <p className="mt-1 text-[12px] text-[#6F7872]">
            {stats.summary.unique_artists} artists · {stats.summary.unique_albums} albums
          </p>
        </div>

        <div className="rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-5">
          <div className="flex items-center justify-between text-[#A3ACA5]">
            <span className="text-[11px] font-medium uppercase tracking-wider">Listening Vibe</span>
            <Sparkles size={15} className="text-[#8FB59E]" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-semibold text-[#8FB59E] truncate">
            {stats.time_of_day.vibe_label}
          </p>
          <p className="mt-1 text-[12px] text-[#6F7872]">
            {stats.summary.new_artists} artists discovered · {stats.summary.likes_count} likes
          </p>
        </div>
      </div>

      {/* #1 Artist & #1 Song Spotlight */}
      {(topArtist || topSong) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {topArtist && (
            <button
              type="button"
              onClick={() => onOpenArtist(topArtist.artist)}
              className="group flex items-center gap-4 rounded-2xl border border-[#2C312E] bg-gradient-to-br from-[#1E2A23] to-[#1A1D1B] p-5 text-left hover:border-[#8FB59E]/50 transition-all"
            >
              {topArtist.thumbnail ? (
                <img
                  src={topArtist.thumbnail}
                  alt={topArtist.artist}
                  className="h-16 w-16 sm:h-20 sm:w-20 shrink-0 rounded-full object-cover ring-2 ring-[#8FB59E]/40"
                />
              ) : (
                <div className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-full bg-[#242825] text-[#8FB59E]">
                  <UserCheck size={24} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8FB59E]">
                  #1 Top Artist
                </span>
                <p className="mt-0.5 truncate text-xl sm:text-2xl font-semibold text-[#E6EDE3] group-hover:text-[#8FB59E] transition-colors">
                  {topArtist.artist}
                </p>
                <p className="mt-1 text-[13px] text-[#A3ACA5]">
                  {topArtist.plays} plays · {topArtist.minutes} min
                </p>
                {topArtist.top_track && (
                  <p className="mt-0.5 truncate text-[12px] text-[#6F7872]">
                    Top song: {topArtist.top_track}
                  </p>
                )}
              </div>
            </button>
          )}

          {topSong && (
            <button
              type="button"
              onClick={() => onPlayTrack(topSong, stats.top_tracks)}
              className="group flex items-center gap-4 rounded-2xl border border-[#2C312E] bg-gradient-to-br from-[#232724] to-[#1A1D1B] p-5 text-left hover:border-[#8FB59E]/50 transition-all"
            >
              <div className="relative h-16 w-16 sm:h-20 sm:w-20 shrink-0 overflow-hidden rounded-xl">
                <TrackArt
                  videoId={topSong.video_id}
                  src={topSong.thumbnail}
                  className="h-full w-full"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Play size={24} fill="currentColor" className="text-[#8FB59E]" />
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8FB59E]">
                  #1 Top Song
                </span>
                <p className="mt-0.5 truncate text-xl sm:text-2xl font-semibold text-[#E6EDE3] group-hover:text-[#8FB59E] transition-colors">
                  {topSong.title}
                </p>
                <p className="mt-1 truncate text-[13px] text-[#A3ACA5]">{topSong.artist}</p>
                <p className="mt-0.5 text-[12px] text-[#6F7872]">
                  Played {topSong.plays} times ({topSong.minutes} min)
                </p>
              </div>
            </button>
          )}
        </div>
      )}

      {/* Top Songs + Top Artists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top Songs */}
        <div className="lg:col-span-2 rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold text-[#E6EDE3]">Your Top Songs</h2>
              <p className="text-[12px] text-[#6F7872]">Click any song to play</p>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveTopPlaylist()}
              disabled={savingPlaylist}
              className="flex items-center gap-1.5 rounded-full bg-[#8FB59E] px-3.5 py-1.5 text-[12px] font-semibold text-[#0B0D0C] hover:bg-[#A6C7B3] disabled:opacity-50 transition-colors"
            >
              <ListPlus size={14} />
              <span>{savingPlaylist ? 'Saving…' : 'Save as Playlist'}</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {stats.top_tracks.map((track, idx) => (
              <button
                key={track.video_id}
                type="button"
                onClick={() => onPlayTrack(track, stats.top_tracks)}
                className="group flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-[#242825] transition-colors"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="w-5 text-center text-[12px] font-semibold text-[#6F7872] group-hover:text-[#8FB59E]">
                    {idx + 1}
                  </span>
                  <TrackArt
                    videoId={track.video_id}
                    src={track.thumbnail}
                    className="h-10 w-10 shrink-0 rounded-md"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-[#E6EDE3]">{track.title}</p>
                    <p className="truncate text-[12px] text-[#6F7872]">{track.artist}</p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[13px] font-medium text-[#8FB59E]">{track.plays} plays</p>
                  <p className="text-[11px] text-[#6F7872]">{track.minutes} min</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right Column: Top Artists + Time of Day */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-5">
            <h2 className="mb-3 text-[16px] font-semibold text-[#E6EDE3]">Top Artists</h2>
            <div className="space-y-2">
              {stats.top_artists.slice(0, 6).map((a, idx) => (
                <button
                  key={a.artist}
                  type="button"
                  onClick={() => onOpenArtist(a.artist)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[#242825] transition-colors"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-4 text-center text-[12px] font-semibold text-[#6F7872]">
                      {idx + 1}
                    </span>
                    <span className="truncate text-[13px] font-medium text-[#E6EDE3]">
                      {a.artist}
                    </span>
                  </div>
                  <span className="shrink-0 text-[12px] text-[#8FB59E]">{a.plays} plays</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-5">
            <h2 className="mb-1 text-[16px] font-semibold text-[#E6EDE3]">Listening Clock</h2>
            <p className="mb-4 text-[12px] text-[#6F7872]">When you listen most</p>
            <div className="space-y-3">
              {(
                [
                  { key: 'morning', label: 'Morning (5am–12pm)', icon: Sunrise },
                  { key: 'afternoon', label: 'Afternoon (12pm–5pm)', icon: Sun },
                  { key: 'evening', label: 'Evening (5pm–9pm)', icon: Sunset },
                  { key: 'night', label: 'Late Night (9pm–5am)', icon: Moon },
                ] as const
              ).map((slot) => {
                const count = stats.time_of_day.buckets[slot.key];
                const pct = totalTimeBucketPlays > 0 ? Math.round((count / totalTimeBucketPlays) * 100) : 0;
                const Icon = slot.icon;
                return (
                  <div key={slot.key}>
                    <div className="mb-1 flex items-center justify-between text-[12px]">
                      <span className="flex items-center gap-1.5 text-[#A3ACA5]">
                        <Icon size={13} className="text-[#8FB59E]" />
                        {slot.label}
                      </span>
                      <span className="text-[#E6EDE3] font-medium">{pct}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#242825]">
                      <div
                        className="h-full rounded-full bg-[#8FB59E]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Top Albums + Monthly Eras */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {stats.top_albums.length > 0 && (
          <div className="rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-5">
            <div className="mb-3 flex items-center gap-2">
              <Disc3 size={16} className="text-[#8FB59E]" />
              <h2 className="text-[16px] font-semibold text-[#E6EDE3]">Top Albums</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {stats.top_albums.map((alb) => (
                <div
                  key={`${alb.album}-${alb.artist}`}
                  className="flex items-center gap-3 rounded-xl bg-[#242825]/60 p-2.5"
                >
                  {alb.thumbnail ? (
                    <img
                      src={alb.thumbnail}
                      alt={alb.album}
                      className="h-11 w-11 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#2C312E] text-[#6F7872]">
                      <Disc3 size={16} />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[#E6EDE3]">{alb.album}</p>
                    <p className="truncate text-[11px] text-[#6F7872]">
                      {alb.artist} · {alb.plays} plays
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {stats.eras.length > 0 && (
          <div className="rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-5">
            <div className="mb-3 flex items-center gap-2">
              <Calendar size={16} className="text-[#8FB59E]" />
              <h2 className="text-[16px] font-semibold text-[#E6EDE3]">Listening Eras</h2>
            </div>
            <div className="space-y-2.5">
              {stats.eras.map((era) => (
                <div
                  key={era.month}
                  className="flex items-center justify-between rounded-xl bg-[#242825]/60 px-3.5 py-2.5 text-[13px]"
                >
                  <div>
                    <p className="font-semibold text-[#E6EDE3]">{era.month}</p>
                    {era.top_artist && (
                      <p className="text-[11px] text-[#6F7872]">Top artist: {era.top_artist}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="font-medium text-[#8FB59E]">{era.minutes} min</p>
                    <p className="text-[11px] text-[#6F7872]">{era.plays} plays</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
