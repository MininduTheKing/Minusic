import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Home,
  Library,
  ListMusic,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search as SearchIcon,
  Share2,
  Shuffle,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, getAuthToken, setAuthToken } from './api';
import { ArtistProfileView } from './components/ArtistProfileView';
import { AuthScreen } from './components/AuthScreen';
import { CollaboratorsModal } from './components/CollaboratorsModal';
import { CreateBlendModal } from './components/CreateBlendModal';
import { CreatePlaylistModal } from './components/CreatePlaylistModal';
import { ImportPlaylistModal } from './components/ImportPlaylistModal';
import { NowPlayingModal } from './components/NowPlayingModal';
import { PlayerBar } from './components/PlayerBar';
import { ProfileAvatar } from './components/ProfileAvatar';
import { ProfileModal } from './components/ProfileModal';
import { QueueLyricsDrawer } from './components/QueueLyricsDrawer';
import { Sidebar } from './components/Sidebar';
import { StatsView } from './components/StatsView';
import { TrackArt } from './components/TrackArt';
import { TrackContextMenu } from './components/TrackContextMenu';
import { TrackTable } from './components/TrackTable';
import type {
  ActiveView,
  ArtistProfile,
  DiscoverItem,
  DiscoverShelf,
  FavoriteArtist,
  PlaybackContext,
  PlaylistDetail,
  SyncedLyricLine,
  Track,
  UserPlaylist,
  UserProfile,
} from './types';
import { getCoverTemplate } from './utils/coverArt';

const RECENT_SEARCHES_KEY = 'minusic_recent_searches';

function shuffleTracks(list: Track[]): Track[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (copy.length >= 2 && copy.every((t, idx) => t.video_id === list[idx].video_id)) {
    [copy[0], copy[1]] = [copy[1], copy[0]];
  }
  return copy;
}

export function App() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioARef = useRef<HTMLAudioElement | null>(null);
  const audioBRef = useRef<HTMLAudioElement | null>(null);
  const activeSlotRef = useRef<'A' | 'B'>('A');
  const preloadedNextIdRef = useRef<string | null>(null);
  const fadingOutAudioRef = useRef<HTMLAudioElement | null>(null);
  const crossfadingRef = useRef<{ active: boolean; rafId: number | null }>({
    active: false,
    rafId: null,
  });
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const deepLinkHandledRef = useRef(false);

  // Auth state
  const [authChecking, setAuthChecking] = useState(true);
  const [hasUsers, setHasUsers] = useState(true);
  const [googleClientId, setGoogleClientId] = useState('');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);

  // Navigation history (Spotify-style Back / Forward)
  const [navHistory, setNavHistory] = useState<ActiveView[]>([{ type: 'home' }]);
  const [navIndex, setNavIndex] = useState(0);
  const activeView = navHistory[navIndex];

  const navigate = useCallback(
    (view: ActiveView) => {
      setNavHistory((prev) => {
        const current = prev[navIndex];
        if (JSON.stringify(current) === JSON.stringify(view)) return prev;
        const next = [...prev.slice(0, navIndex + 1), view];
        setNavIndex(next.length - 1);
        return next;
      });
    },
    [navIndex]
  );

  const canGoBack = navIndex > 0;
  const canGoForward = navIndex < navHistory.length - 1;

  // Discover & History
  const [shelves, setShelves] = useState<DiscoverShelf[]>([]);
  const [recentHistory, setRecentHistory] = useState<Track[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(true);

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<'songs' | 'artists' | 'albums' | 'playlists'>('songs');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
    } catch {
      return [];
    }
  });

  // Library & Playlist Filter
  const [likes, setLikes] = useState<Track[]>([]);
  const [userPlaylists, setUserPlaylists] = useState<UserPlaylist[]>([]);
  const [artists, setArtists] = useState<FavoriteArtist[]>([]);
  const [addingArtist, setAddingArtist] = useState(false);
  const [newArtistName, setNewArtistName] = useState('');
  const [detailView, setDetailView] = useState<PlaylistDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [artistProfileData, setArtistProfileData] = useState<ArtistProfile | null>(null);
  const [artistProfileLoading, setArtistProfileLoading] = useState(false);
  const [playlistFilter, setPlaylistFilter] = useState('');

  // Modals, Context Menu & Toasts
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [blendModalOpen, setBlendModalOpen] = useState(false);
  const [collaboratorsModalOpen, setCollaboratorsModalOpen] = useState(false);
  const [pendingPlaylistTrack, setPendingPlaylistTrack] = useState<Track | null>(null);
  const [pendingQueueTracks, setPendingQueueTracks] = useState<Track[] | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    track: Track;
    x: number;
    y: number;
    onRemoveFromPlaylist?: () => void;
  } | null>(null);
  const [toast, setToast] = useState<{ msg: string; closing: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ msg, closing: false });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((cur) => (cur ? { ...cur, closing: true } : null));
      window.setTimeout(() => setToast(null), 180);
    }, 2200);
  }, []);

  // Player state (restored from localStorage on refresh/reopen, paused by default like Spotify)
  const savedSession = useMemo(() => {
    try {
      const raw = localStorage.getItem('minusic_session');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);
  const pendingResumeTimeRef = useRef<number>(savedSession?.currentTime || 0);
  const restoredUserIdRef = useRef<string | null>(null);
  const autoPlayPendingRef = useRef(false);
  const trackRetryRef = useRef<{ videoId: string; attempts: number }>({ videoId: '', attempts: 0 });
  const consecutiveErrorsRef = useRef(0);
  const unshuffledQueueRef = useRef<Track[] | null>(null);
  const activePlayRef = useRef<{
    videoId: string;
    historyId: number | null;
    recording: boolean;
    playedSeconds: number;
    lastTickMs: number | null;
    lastAudioTime: number | null;
    lastFlushedSeconds: number;
  }>({
    videoId: '',
    historyId: null,
    recording: false,
    playedSeconds: 0,
    lastTickMs: null,
    lastAudioTime: null,
    lastFlushedSeconds: 0,
  });

  const [currentTrack, setCurrentTrack] = useState<Track | null>(savedSession?.track || null);
  const [queue, setQueue] = useState<Track[]>(savedSession?.queue || []);
  const [historyStack, setHistoryStack] = useState<Track[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState<number>(savedSession?.currentTime || 0);
  const [duration, setDuration] = useState<number>(savedSession?.duration || 0);
  const [shuffle, setShuffle] = useState<boolean>(Boolean(savedSession?.shuffle));
  const [repeat, setRepeat] = useState<boolean>(Boolean(savedSession?.repeat));
  const [playbackContext, setPlaybackContext] = useState<PlaybackContext | null>(
    savedSession?.playbackContext || null
  );
  const [volume, setVolume] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('minusic_volume');
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) return parsed;
      }
    } catch {}
    return 0.85;
  });
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('minusic_muted') === 'true';
    } catch {}
    return false;
  });
  const [crossfadeSeconds, setCrossfadeSeconds] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('minusic_crossfade_seconds') || '0');
      if (Number.isFinite(saved) && saved >= 0 && saved <= 8) return Math.round(saved);
    } catch {}
    return 0;
  });
  const [autoplaySimilar, setAutoplaySimilar] = useState<boolean>(() => {
    try {
      return localStorage.getItem('minusic_autoplay_similar') !== 'false';
    } catch {}
    return true;
  });

  const getStandbyAudio = useCallback(
    () => (activeSlotRef.current === 'A' ? audioBRef.current : audioARef.current),
    []
  );

  const cancelCrossfade = useCallback(() => {
    if (crossfadingRef.current.rafId !== null) {
      window.cancelAnimationFrame(crossfadingRef.current.rafId);
    }
    crossfadingRef.current = { active: false, rafId: null };
    if (fadingOutAudioRef.current) {
      try {
        fadingOutAudioRef.current.pause();
        fadingOutAudioRef.current.removeAttribute('src');
        fadingOutAudioRef.current.load();
      } catch {}
      fadingOutAudioRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.volume = muted ? 0 : volume;
    }
  }, [muted, volume]);

  // Attach restored track src on initial mount (paused, ready to resume)
  useEffect(() => {
    if (!audioRef.current && audioARef.current) {
      audioRef.current = audioARef.current;
    }
    if (savedSession?.track && audioRef.current && !audioRef.current.src) {
      audioRef.current.src = api.streamUrl(savedSession.track.video_id);
      audioRef.current.volume = muted ? 0 : volume;
      audioRef.current.playbackRate = playbackRate;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist current track, position, queue, shuffle & repeat per user to localStorage
  useEffect(() => {
    if (!currentTrack || !currentUser) return;
    try {
      localStorage.setItem(
        `minusic_session_${currentUser.id}`,
        JSON.stringify({
          track: currentTrack,
          currentTime: Math.floor(currentTime),
          duration: Math.floor(duration),
          queue: queue.slice(0, 20),
          shuffle,
          repeat,
          playbackContext,
        })
      );
    } catch {}
  }, [currentTrack, currentUser, Math.floor(currentTime / 2), duration, queue, shuffle, repeat, playbackContext]);

  useEffect(() => {
    try {
      localStorage.setItem('minusic_volume', String(volume));
      localStorage.setItem('minusic_muted', String(muted));
    } catch {}
    if (audioRef.current && !crossfadingRef.current.active) {
      audioRef.current.volume = muted ? 0 : volume;
    }
  }, [volume, muted]);

  useEffect(() => {
    try {
      localStorage.setItem('minusic_crossfade_seconds', String(crossfadeSeconds));
    } catch {}
  }, [crossfadeSeconds]);

  useEffect(() => {
    try {
      localStorage.setItem('minusic_autoplay_similar', String(autoplaySimilar));
    } catch {}
  }, [autoplaySimilar]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Drawer (Queue / Lyrics)
  const [drawerMode, setDrawerMode] = useState<'queue' | 'lyrics' | null>(null);
  const [lyricsId, setLyricsId] = useState<string | null>(null);
  const [lyricsText, setLyricsText] = useState('');
  const [syncedLyrics, setSyncedLyrics] = useState<SyncedLyricLine[]>([]);
  const [lyricsLoading, setLyricsLoading] = useState(false);

  // Playback speed & Sleep timer
  const [playbackRate, setPlaybackRate] = useState(1);
  const [sleepEndAt, setSleepEndAt] = useState<number | null>(null);
  const [sleepMinutesLeft, setSleepMinutesLeft] = useState<number | null>(null);

  const likedIds = useMemo(() => new Set(likes.map((t) => t.video_id)), [likes]);
  const favoriteArtistNames = useMemo(
    () => new Set(artists.filter((a) => a.is_favorite).map((a) => a.name.toLowerCase())),
    [artists]
  );

  const refreshLibrary = useCallback(async (retry = true) => {
    try {
      const [likesRes, plRes, histRes, artistRes] = await Promise.all([
        api.getLikes(),
        api.getPlaylists(),
        api.getHistory(),
        api.getArtists(),
      ]);
      setLikes(likesRes.tracks);
      setUserPlaylists(plRes.playlists);
      setRecentHistory(histRes.tracks);
      setArtists(artistRes.artists);
    } catch {
      if (retry) {
        window.setTimeout(() => refreshLibrary(false), 1500);
      }
    }
  }, []);

  // Check auth status on startup
  useEffect(() => {
    let active = true;
    const initAuth = async () => {
      try {
        const status = await api.authStatus();
        if (!active) return;
        setHasUsers(status.has_users);
        setGoogleClientId(status.google_client_id || '');
        if (getAuthToken()) {
          try {
            const meRes = await api.me();
            if (active && meRes.user) {
              setCurrentUser(meRes.user);
            }
          } catch {
            setAuthToken(null);
          }
        }
      } catch {
        // Backend still starting
      } finally {
        if (active) setAuthChecking(false);
      }
    };
    initAuth();
    return () => {
      active = false;
    };
  }, []);

  // Load library & per-user restored session only when user ID changes (not on profile edits)
  const currentUserId = currentUser?.id ?? null;
  useEffect(() => {
    if (!currentUserId) {
      restoredUserIdRef.current = null;
      return;
    }
    if (restoredUserIdRef.current === currentUserId) return;
    restoredUserIdRef.current = currentUserId;

    refreshLibrary();
    try {
      const raw = localStorage.getItem(`minusic_session_${currentUserId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.track) {
          setCurrentTrack(parsed.track);
          setQueue(parsed.queue || []);
          setShuffle(Boolean(parsed.shuffle));
          setRepeat(Boolean(parsed.repeat));
          pendingResumeTimeRef.current = parsed.currentTime || 0;
          setCurrentTime(parsed.currentTime || 0);
          setDuration(parsed.duration || 0);
          if (audioRef.current && !audioRef.current.src) {
            audioRef.current.src = api.streamUrl(parsed.track.video_id);
          }
        }
      }
    } catch {}
  }, [currentUserId, refreshLibrary]);

  useEffect(() => {
    api
      .discover()
      .then((res) => {
        setShelves(res.shelves);
      })
      .catch(() => {})
      .finally(() => setDiscoverLoading(false));
  }, []);

  const handleLogout = useCallback(() => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    setAuthToken(null);
    setCurrentUser(null);
    setCurrentTrack(null);
    setQueue([]);
    setLikes([]);
    setUserPlaylists([]);
    setRecentHistory([]);
    setArtists([]);
    setNavHistory([{ type: 'home' }]);
    setNavIndex(0);
  }, []);

  // Load playlist / album detail when view changes
  useEffect(() => {
    setPlaylistFilter('');
    if (activeView.type === 'user-playlist') {
      setDetailLoading(true);
      api
        .getPlaylistDetail(activeView.id)
        .then((res) => {
          setDetailView(res);
          const ids = res.tracks.slice(0, 3).map((t) => t.video_id);
          if (ids.length > 0) api.prefetchBatch(ids);
        })
        .catch(() => setDetailView(null))
        .finally(() => setDetailLoading(false));
    } else if (activeView.type === 'shared-playlist') {
      setDetailLoading(true);
      api.getSharedPlaylist(activeView.id).then(setDetailView).catch(() => setDetailView(null))
        .finally(() => setDetailLoading(false));
    } else if (activeView.type === 'ytm-playlist') {
      setDetailLoading(true);
      api
        .ytmPlaylist(activeView.browseId)
        .then((res) => {
          setDetailView(res);
          const ids = res.tracks.slice(0, 3).map((t) => t.video_id);
          if (ids.length > 0) api.prefetchBatch(ids);
        })
        .catch(() => setDetailView(null))
        .finally(() => setDetailLoading(false));
    } else if (activeView.type === 'ytm-album') {
      setDetailLoading(true);
      api
        .ytmAlbum(activeView.browseId)
        .then((res) => {
          setDetailView(res);
          const ids = res.tracks.slice(0, 3).map((t) => t.video_id);
          if (ids.length > 0) api.prefetchBatch(ids);
        })
        .catch(() => setDetailView(null))
        .finally(() => setDetailLoading(false));
    } else if (activeView.type === 'artist-mix') {
      setDetailLoading(true);
      api
        .artistMix(activeView.artistName)
        .then((res) => {
          setDetailView(res);
          const ids = res.tracks.slice(0, 3).map((t) => t.video_id);
          if (ids.length > 0) api.prefetchBatch(ids);
        })
        .catch(() => setDetailView(null))
        .finally(() => setDetailLoading(false));
    } else if (activeView.type === 'artist-profile') {
      setDetailView(null);
      setArtistProfileLoading(true);
      api
        .artistProfile({ browseId: activeView.browseId, name: activeView.artistName })
        .then((res) => {
          setArtistProfileData(res);
          const ids = res.top_songs.slice(0, 3).map((t) => t.video_id);
          if (ids.length > 0) api.prefetchBatch(ids);
        })
        .catch(() => setArtistProfileData(null))
        .finally(() => setArtistProfileLoading(false));
    } else {
      setDetailView(null);
      setArtistProfileData(null);
    }
  }, [activeView]);

  const accumulatePlayDelta = useCallback(() => {
    const audio = audioRef.current;
    const p = activePlayRef.current;
    if (!audio || p.lastTickMs === null || p.lastAudioTime === null) return;
    const now = Date.now();
    const wallElapsed = Math.max(0, (now - p.lastTickMs) / 1000);
    const curAudioTime = audio.currentTime;
    const audioDelta = curAudioTime - p.lastAudioTime;
    const maxAllowed = wallElapsed * Math.max(1, audio.playbackRate || 1) + 1.5;
    if (audioDelta > 0 && audioDelta <= maxAllowed) {
      p.playedSeconds += audioDelta;
    }
    p.lastTickMs = now;
    p.lastAudioTime = curAudioTime;
  }, []);

  const flushPlayProgress = useCallback(
    (keepalive = false) => {
      accumulatePlayDelta();
      const p = activePlayRef.current;
      const rounded = Math.floor(p.playedSeconds);
      if (p.historyId && rounded > p.lastFlushedSeconds) {
        p.lastFlushedSeconds = rounded;
        api.updateHistoryProgress(p.historyId, rounded, keepalive).catch(() => {});
      }
    },
    [accumulatePlayDelta]
  );

  useEffect(() => {
    const onPageHide = () => flushPlayProgress(true);
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [flushPlayProgress]);

  // Play a specific track
  const startTrack = useCallback(
    async (
      track: Track,
      contextList?: Track[],
      options?: { preserveQueue?: boolean; shuffleOverride?: boolean; context?: PlaybackContext }
    ) => {
      flushPlayProgress();
      activePlayRef.current = {
        videoId: track.video_id,
        historyId: null,
        recording: true,
        playedSeconds: 0,
        lastTickMs: null,
        lastAudioTime: null,
        lastFlushedSeconds: 0,
      };

      const preserveQueue = options?.preserveQueue ?? false;
      const isShuffled = options?.shuffleOverride ?? shuffle;

      setErrorMsg(null);
      cancelCrossfade();
      preloadedNextIdRef.current = null;
      const standby = getStandbyAudio();
      if (standby) {
        try {
          standby.pause();
          standby.removeAttribute('src');
          standby.load();
        } catch {}
      }

      if (currentTrack && currentTrack.video_id !== track.video_id) {
        setHistoryStack((prev) => [currentTrack, ...prev].slice(0, 30));
      }
      setCurrentTrack(track);
      setIsAudioLoading(true);
      setIsPlaying(true);
      autoPlayPendingRef.current = true;
      trackRetryRef.current = { videoId: track.video_id, attempts: 0 };
      setCurrentTime(0);
      setDuration(0);
      pendingResumeTimeRef.current = 0;
      setLyricsText('');
      setSyncedLyrics([]);
      setLyricsId(null);

      const audio = audioRef.current;
      if (audio) {
        audio.src = api.streamUrl(track.video_id);
        audio.volume = muted ? 0 : volume;
        audio.playbackRate = playbackRate;
        audio.play().catch(() => {
          // Keep autoPlayPendingRef = true so onCanPlay can start playback when ready
        });
      }

      api
        .recordHistory(track)
        .then((res) => {
          if (activePlayRef.current.videoId === track.video_id) {
            activePlayRef.current.recording = false;
            if (res?.id) {
              activePlayRef.current.historyId = res.id;
              const rounded = Math.floor(activePlayRef.current.playedSeconds);
              if (rounded > 0) {
                activePlayRef.current.lastFlushedSeconds = rounded;
                api.updateHistoryProgress(res.id, rounded).catch(() => {});
              }
            }
          }
          api.getHistory().then((r) => setRecentHistory(r.tracks)).catch(() => {});
        })
        .catch(() => {
          if (activePlayRef.current.videoId === track.video_id) {
            activePlayRef.current.recording = false;
          }
        });

      const hasContext = Boolean(contextList && contextList.length > 0);
      if (!preserveQueue) {
        if (options?.context) {
          setPlaybackContext(options.context);
        } else if (activeView.type === 'user-playlist') {
          setPlaybackContext({
            label: detailView?.is_blend ? 'PLAYING FROM BLEND' : 'PLAYING FROM PLAYLIST',
            name: detailView?.name || detailView?.title || 'Playlist',
          });
        } else if (activeView.type === 'ytm-playlist') {
          setPlaybackContext({
            label: 'PLAYING FROM PLAYLIST',
            name: detailView?.title || detailView?.name || 'Playlist',
          });
        } else if (activeView.type === 'ytm-album') {
          setPlaybackContext({
            label: 'PLAYING FROM ALBUM',
            name: detailView?.title || 'Album',
          });
        } else if (activeView.type === 'artist-mix') {
          setPlaybackContext({
            label: 'PLAYING FROM ARTIST RADIO',
            name: activeView.artistName,
          });
        } else if (activeView.type === 'artist-profile') {
          setPlaybackContext({
            label: 'PLAYING FROM ARTIST',
            name: artistProfileData?.name || activeView.artistName || track.artist,
          });
        } else if (activeView.type === 'likes') {
          setPlaybackContext({ label: 'PLAYING FROM COLLECTION', name: 'Liked Songs' });
        } else if (activeView.type === 'stats') {
          setPlaybackContext({ label: 'PLAYING FROM STATS', name: 'Your Top Songs' });
        } else if (activeView.type === 'search') {
          setPlaybackContext({
            label: 'PLAYING FROM SEARCH',
            name: searchQuery.trim() || track.title,
          });
        } else {
          setPlaybackContext({
            label: 'PLAYING FROM RADIO',
            name: `${track.title} Radio`,
          });
        }

        if (hasContext && contextList) {
          const idx = contextList.findIndex((t) => t.video_id === track.video_id);
          if (isShuffled) {
            const others =
              idx >= 0
                ? contextList.filter((_, i) => i !== idx)
                : contextList.filter((t) => t.video_id !== track.video_id);
            unshuffledQueueRef.current = others;
            setQueue(shuffleTracks(others));
          } else {
            const upcoming = idx >= 0 ? contextList.slice(idx + 1) : contextList;
            unshuffledQueueRef.current = upcoming;
            setQueue(upcoming);
          }
        } else {
          unshuffledQueueRef.current = null;
          setQueue([]);
        }
      }

      try {
        const radioRes = await api.radio(track.video_id);
        setLyricsId(radioRes.lyrics_id);
        if (!preserveQueue && !hasContext && autoplaySimilar) {
          unshuffledQueueRef.current = radioRes.tracks;
          setQueue(isShuffled ? shuffleTracks(radioRes.tracks) : radioRes.tracks);
        }
      } catch {
        // Non-fatal
      }
    },
    [
      activeView,
      artistProfileData,
      autoplaySimilar,
      cancelCrossfade,
      currentTrack,
      detailView,
      flushPlayProgress,
      getStandbyAudio,
      muted,
      playbackRate,
      searchQuery,
      shuffle,
      volume,
    ]
  );

  useEffect(() => {
    if (deepLinkHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const trackId = params.get('track');
    const playlistId = params.get('playlist');
    if (!trackId && !playlistId) return;
    deepLinkHandledRef.current = true;
    if (playlistId) navigate({ type: 'shared-playlist', id: playlistId });
    else if (trackId) api.getTrack(trackId).then((track) => startTrack(track, [track]))
      .catch(() => showToast("Couldn't open this shared track"));
  }, [navigate, showToast, startTrack]);

  const handleTogglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (audio.paused) {
      autoPlayPendingRef.current = true;
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      cancelCrossfade();
      autoPlayPendingRef.current = false;
      audio.pause();
      setIsPlaying(false);
    }
  }, [cancelCrossfade, currentTrack]);

  const handleNext = useCallback(() => {
    if (queue.length === 0) {
      if (autoplaySimilar && currentTrack) {
        api
          .radio(currentTrack.video_id)
          .then((res) => {
            const candidates = res.tracks.filter((t) => t.video_id !== currentTrack.video_id);
            if (candidates.length === 0) {
              setIsPlaying(false);
              return;
            }
            const [first, ...rest] = candidates;
            unshuffledQueueRef.current = rest;
            setQueue(shuffle ? shuffleTracks(rest) : rest);
            startTrack(first, undefined, { preserveQueue: true });
          })
          .catch(() => setIsPlaying(false));
      } else {
        setIsPlaying(false);
      }
      return;
    }
    const [nextTrack, ...remaining] = queue;
    setQueue(remaining);
    if (unshuffledQueueRef.current) {
      unshuffledQueueRef.current = unshuffledQueueRef.current.filter(
        (t) => t.video_id !== nextTrack.video_id
      );
    }
    startTrack(nextTrack, undefined, { preserveQueue: true });
    if (remaining.length === 0 && autoplaySimilar) {
      api
        .radio(nextTrack.video_id)
        .then((res) => {
          const extra = res.tracks.filter((t) => t.video_id !== nextTrack.video_id);
          if (extra.length > 0) {
            unshuffledQueueRef.current = extra;
            setQueue(shuffle ? shuffleTracks(extra) : extra);
          }
        })
        .catch(() => {});
    }
  }, [autoplaySimilar, currentTrack, queue, shuffle, startTrack]);

  const beginSeamlessTransition = useCallback(
    (nextTrack: Track, useCrossfade: boolean) => {
      const outgoing = audioRef.current;
      const incoming = getStandbyAudio();
      if (!outgoing || !incoming) {
        handleNext();
        return;
      }

      flushPlayProgress();
      activePlayRef.current.lastTickMs = null;
      activePlayRef.current.lastAudioTime = null;

      // Swap active slot to incoming <audio>
      activeSlotRef.current = activeSlotRef.current === 'A' ? 'B' : 'A';
      audioRef.current = incoming;
      preloadedNextIdRef.current = null;

      const remaining = queue.slice(1);
      setQueue(remaining);
      if (unshuffledQueueRef.current) {
        unshuffledQueueRef.current = unshuffledQueueRef.current.filter(
          (t) => t.video_id !== nextTrack.video_id
        );
      }
      if (currentTrack && currentTrack.video_id !== nextTrack.video_id) {
        setHistoryStack((prev) => [currentTrack, ...prev].slice(0, 30));
      }

      setCurrentTrack(nextTrack);
      setIsAudioLoading(false);
      setIsPlaying(true);
      autoPlayPendingRef.current = false;
      trackRetryRef.current = { videoId: nextTrack.video_id, attempts: 0 };
      setCurrentTime(0);
      setDuration(Number.isFinite(incoming.duration) ? incoming.duration : 0);
      pendingResumeTimeRef.current = 0;
      setLyricsText('');
      setSyncedLyrics([]);
      setLyricsId(null);

      activePlayRef.current = {
        videoId: nextTrack.video_id,
        historyId: null,
        recording: true,
        playedSeconds: 0,
        lastTickMs: Date.now(),
        lastAudioTime: 0,
        lastFlushedSeconds: 0,
      };
      api
        .recordHistory(nextTrack)
        .then((res) => {
          if (activePlayRef.current.videoId === nextTrack.video_id) {
            activePlayRef.current.recording = false;
            if (res?.id) activePlayRef.current.historyId = res.id;
          }
          api.getHistory().then((r) => setRecentHistory(r.tracks)).catch(() => {});
        })
        .catch(() => {
          if (activePlayRef.current.videoId === nextTrack.video_id) {
            activePlayRef.current.recording = false;
          }
        });

      api
        .radio(nextTrack.video_id)
        .then((res) => {
          setLyricsId(res.lyrics_id);
          if (remaining.length === 0 && autoplaySimilar) {
            const extra = res.tracks.filter((t) => t.video_id !== nextTrack.video_id);
            if (extra.length > 0) {
              unshuffledQueueRef.current = extra;
              setQueue(shuffle ? shuffleTracks(extra) : extra);
            }
          }
        })
        .catch(() => {});

      const targetVol = muted ? 0 : volume;
      incoming.playbackRate = playbackRate;

      if (useCrossfade && crossfadeSeconds > 0) {
        fadingOutAudioRef.current = outgoing;
        incoming.volume = 0;
        incoming.play().catch(() => {});
        const durationMs = crossfadeSeconds * 1000;
        const startMs = performance.now();
        crossfadingRef.current = { active: true, rafId: null };

        const step = (now: number) => {
          if (!crossfadingRef.current.active) return;
          const t = Math.min(1, (now - startMs) / durationMs);
          incoming.volume = targetVol * t;
          outgoing.volume = targetVol * (1 - t);
          if (t < 1) {
            crossfadingRef.current.rafId = window.requestAnimationFrame(step);
          } else {
            crossfadingRef.current = { active: false, rafId: null };
            fadingOutAudioRef.current = null;
            try {
              outgoing.pause();
              outgoing.removeAttribute('src');
              outgoing.load();
            } catch {}
            incoming.volume = targetVol;
          }
        };
        crossfadingRef.current.rafId = window.requestAnimationFrame(step);
      } else {
        incoming.volume = targetVol;
        incoming.play().catch(() => {});
        try {
          outgoing.pause();
          outgoing.removeAttribute('src');
          outgoing.load();
        } catch {}
      }
    },
    [
      autoplaySimilar,
      crossfadeSeconds,
      currentTrack,
      flushPlayProgress,
      getStandbyAudio,
      handleNext,
      muted,
      playbackRate,
      queue,
      shuffle,
      volume,
    ]
  );

  const handlePrev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    if (historyStack.length > 0) {
      const [prevTrack, ...rest] = historyStack;
      setHistoryStack(rest);
      if (currentTrack) {
        setQueue((q) => [currentTrack, ...q]);
        if (unshuffledQueueRef.current) {
          unshuffledQueueRef.current = [currentTrack, ...unshuffledQueueRef.current];
        }
      }
      startTrack(prevTrack, undefined, { preserveQueue: true });
    }
  }, [currentTrack, historyStack, startTrack]);

  const handleToggleShuffle = useCallback(() => {
    const next = !shuffle;
    setShuffle(next);
    if (next) {
      setQueue((q) => {
        unshuffledQueueRef.current = q;
        return shuffleTracks(q);
      });
    } else {
      setQueue((q) => {
        const original = unshuffledQueueRef.current;
        if (!original || original.length === 0) return q;
        const remainingIds = new Set(q.map((t) => t.video_id));
        const restored = original.filter((t) => remainingIds.has(t.video_id));
        const restoredIds = new Set(restored.map((t) => t.video_id));
        const extras = q.filter((t) => !restoredIds.has(t.video_id));
        unshuffledQueueRef.current = null;
        return [...restored, ...extras];
      });
    }
  }, [shuffle]);

  const handleSelectQueueTrack = useCallback(
    (track: Track) => {
      const idx = queue.findIndex((t) => t.video_id === track.video_id);
      if (idx >= 0) {
        const remaining = queue.slice(idx + 1);
        setQueue(remaining);
        if (unshuffledQueueRef.current) {
          const remainingIds = new Set(remaining.map((t) => t.video_id));
          unshuffledQueueRef.current = unshuffledQueueRef.current.filter((t) =>
            remainingIds.has(t.video_id)
          );
        }
      }
      startTrack(track, undefined, { preserveQueue: true });
    },
    [queue, startTrack]
  );

  // Spotify-style global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate({ type: 'search' });
        setTimeout(() => searchInputRef.current?.focus(), 50);
        return;
      }

      if (inInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === '/') {
        e.preventDefault();
        navigate({ type: 'search' });
        setTimeout(() => searchInputRef.current?.focus(), 50);
      } else if (e.key.toLowerCase() === 'm') {
        const next = !muted;
        setMuted(next);
        if (audioRef.current) audioRef.current.volume = next ? 0 : volume;
      } else if (e.key === 'ArrowRight' && audioRef.current) {
        audioRef.current.currentTime = Math.min(duration, audioRef.current.currentTime + 5);
      } else if (e.key === 'ArrowLeft' && audioRef.current) {
        audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [duration, handleTogglePlay, muted, navigate, volume]);

  // Media Session API
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album || 'Minusic',
      artwork: currentTrack.thumbnail
        ? [{ src: currentTrack.thumbnail, sizes: '512x512', type: 'image/jpeg' }]
        : [],
    });
    navigator.mediaSession.setActionHandler('play', handleTogglePlay);
    navigator.mediaSession.setActionHandler('pause', handleTogglePlay);
    navigator.mediaSession.setActionHandler('nexttrack', handleNext);
    navigator.mediaSession.setActionHandler('previoustrack', handlePrev);
  }, [currentTrack, handleNext, handlePrev, handleTogglePlay]);

  // Sleep timer countdown
  useEffect(() => {
    if (!sleepEndAt) {
      setSleepMinutesLeft(null);
      return;
    }
    const tick = () => {
      const diffMs = sleepEndAt - Date.now();
      if (diffMs <= 0) {
        setSleepEndAt(null);
        setSleepMinutesLeft(null);
        if (audioRef.current && !audioRef.current.paused) {
          audioRef.current.pause();
          setIsPlaying(false);
        }
        showToast('Sleep timer ended');
      } else {
        setSleepMinutesLeft(Math.ceil(diffMs / 60000));
      }
    };
    tick();
    const id = window.setInterval(tick, 15000);
    return () => window.clearInterval(id);
  }, [showToast, sleepEndAt]);

  // Pre-warm top 2 recently played tracks in background after initial load
  useEffect(() => {
    if (!currentUser || recentHistory.length === 0) return;
    const ids = recentHistory.slice(0, 3).map((t) => t.video_id);
    const timer = window.setTimeout(() => {
      api.prefetchBatch(ids);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [currentUser, recentHistory]);

  // Prefetch next 4 tracks in queue 1.5s after playback starts for instant Next/Skip & smart disk cache
  useEffect(() => {
    if (!isPlaying || queue.length === 0) return;
    const nextIds = queue.slice(0, 4).map((t) => t.video_id);
    const timer = window.setTimeout(() => {
      api.prefetchBatch(nextIds, 'queue', currentUser?.id || 'default');
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isPlaying, queue, currentUser]);

  // Fetch lyrics when drawer or NowPlaying opens (also fetch synced lyrics from lrclib)
  useEffect(() => {
    if (!(drawerMode === 'lyrics' || nowPlayingOpen) || !currentTrack || (lyricsText && syncedLyrics.length > 0)) return;
    setLyricsLoading(true);
    const load = async () => {
      try {
        const fb = await api.lyricsSearch(currentTrack.title, currentTrack.artist);
        if (fb.synced && fb.synced.length > 0) {
          setSyncedLyrics(fb.synced);
          setLyricsText(fb.lyrics);
          return;
        }
        if (fb.lyrics) {
          setLyricsText(fb.lyrics);
          return;
        }
        if (lyricsId) {
          const res = await api.lyrics(lyricsId);
          setLyricsText(res.lyrics || '');
        }
      } catch {
        setLyricsText('');
      } finally {
        setLyricsLoading(false);
      }
    };
    load();
  }, [currentTrack, drawerMode, lyricsId, lyricsText, nowPlayingOpen, syncedLyrics.length]);

  const saveRecentSearch = (q: string) => {
    setRecentSearches((prev) => {
      const next = [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 6);
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const runSearch = useCallback(
    async (q: string, filter: 'songs' | 'artists' | 'albums' | 'playlists', recordRecent = false) => {
      const trimmed = q.trim();
      if (!trimmed) {
        setSearchResults([]);
        return;
      }
      if (recordRecent) saveRecentSearch(trimmed);
      setSearchLoading(true);
      try {
        const res = await api.search(trimmed, filter);
        setSearchResults(res.items);
        if (filter === 'songs' && res.items.length > 0) {
          const topIds = res.items.slice(0, 2).map((t: any) => t.video_id).filter(Boolean);
          if (topIds.length > 0) api.prefetchBatch(topIds);
        }
      } catch {
        setErrorMsg("Couldn't complete search. Try again.");
      } finally {
        setSearchLoading(false);
      }
    },
    []
  );

  // Debounced search-as-you-type
  useEffect(() => {
    if (activeView.type !== 'search') return;
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    const timer = window.setTimeout(() => {
      runSearch(trimmed, searchFilter, false);
    }, 380);
    return () => window.clearTimeout(timer);
  }, [activeView.type, runSearch, searchFilter, searchQuery]);

  const handleToggleLike = (track: Track) => {
    const wasLiked = likedIds.has(track.video_id);
    if (wasLiked) {
      setLikes((prev) => prev.filter((t) => t.video_id !== track.video_id));
      showToast('Removed from Liked Songs');
      api.unlikeTrack(track.video_id).catch(() => {
        setLikes((prev) => (prev.some((t) => t.video_id === track.video_id) ? prev : [track, ...prev]));
        showToast("Couldn't remove from Liked Songs");
      });
    } else {
      setLikes((prev) => (prev.some((t) => t.video_id === track.video_id) ? prev : [track, ...prev]));
      showToast('Saved to Liked Songs');
      api
        .likeTrack(track)
        .then((saved) => {
          setLikes((prev) => prev.map((t) => (t.video_id === track.video_id ? saved : t)));
        })
        .catch(() => {
          setLikes((prev) => prev.filter((t) => t.video_id !== track.video_id));
          showToast("Couldn't save to Liked Songs");
        });
    }
  };

  const handleCreatePlaylist = async (name: string, description: string) => {
    if (pendingQueueTracks && pendingQueueTracks.length > 0) {
      const created = await api.createPlaylist(name, description, pendingQueueTracks);
      setUserPlaylists((prev) => [created, ...prev]);
      showToast(`Saved ${pendingQueueTracks.length} tracks to "${created.name}"`);
      setPendingQueueTracks(null);
      navigate({ type: 'user-playlist', id: created.id });
      return;
    }
    const created = await api.createPlaylist(name, description);
    if (pendingPlaylistTrack) {
      await api.addTrackToPlaylist(created.id, pendingPlaylistTrack);
      showToast(`Created "${created.name}" & added "${pendingPlaylistTrack.title}"`);
      setPendingPlaylistTrack(null);
      refreshLibrary();
    } else {
      setUserPlaylists((prev) => [created, ...prev]);
      showToast(`Created "${created.name}"`);
    }
    navigate({ type: 'user-playlist', id: created.id });
  };

  const handleReorderQueue = useCallback((fromIndex: number, toIndex: number) => {
    setQueue((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const handleRemoveQueueIndex = useCallback((index: number) => {
    setQueue((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleClearQueue = useCallback(() => {
    if (!currentTrack) {
      unshuffledQueueRef.current = null;
      setQueue([]);
      showToast('Queue cleared');
      return;
    }
    const previousIds = new Set(queue.map((t) => t.video_id));
    unshuffledQueueRef.current = null;
    setQueue([]);
    api
      .radio(currentTrack.video_id)
      .then((res) => {
        const candidates = res.tracks.filter((t) => t.video_id !== currentTrack.video_id);
        const fresh = candidates.filter((t) => !previousIds.has(t.video_id));
        const nextList = fresh.length >= 4 ? fresh : candidates;
        if (nextList.length > 0) {
          unshuffledQueueRef.current = nextList;
          setQueue(shuffle ? shuffleTracks(nextList) : nextList);
          showToast('Queue refreshed with similar tracks');
        } else {
          showToast('Queue cleared');
        }
      })
      .catch(() => {
        showToast('Queue cleared');
      });
  }, [currentTrack, queue, showToast, shuffle]);

  const handleSaveQueueAsPlaylist = useCallback(() => {
    const combined: Track[] = [];
    const seen = new Set<string>();
    for (const t of [...(currentTrack ? [currentTrack] : []), ...queue]) {
      if (!seen.has(t.video_id)) {
        seen.add(t.video_id);
        combined.push(t);
      }
    }
    if (combined.length === 0) return;
    setPendingPlaylistTrack(null);
    setPendingQueueTracks(combined);
    setCreateModalOpen(true);
  }, [currentTrack, queue]);

  const handleReorderPlaylist = useCallback(
    (playlistId: string, fromIndex: number, toIndex: number) => {
      if (!detailView || fromIndex === toIndex) return;
      const prevTracks = detailView.tracks;
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prevTracks.length ||
        toIndex >= prevTracks.length
      ) {
        return;
      }
      const nextTracks = [...prevTracks];
      const [moved] = nextTracks.splice(fromIndex, 1);
      nextTracks.splice(toIndex, 0, moved);
      setDetailView((prev) => (prev ? { ...prev, tracks: nextTracks } : prev));
      api
        .reorderPlaylist(
          playlistId,
          nextTracks.map((t) => t.video_id)
        )
        .catch(() => {
          setDetailView((prev) => (prev ? { ...prev, tracks: prevTracks } : prev));
          showToast("Couldn't save playlist order");
        });
    },
    [detailView, showToast]
  );

  const openContextMenu = useCallback(
    (track: Track, x: number, y: number, onRemoveFromPlaylist?: () => void) => {
      setContextMenu({ track, x, y, onRemoveFromPlaylist });
    },
    []
  );

  const handleImportPlaylist = async (url: string, name: string) => {
    const res = await api.importPlaylist(url, name);
    setUserPlaylists((prev) => [res.playlist, ...prev]);
    navigate({ type: 'user-playlist', id: res.playlist.id });
    showToast(`Imported ${res.imported_count} tracks into "${res.playlist.name}"`);
  };

  const handleAddToPlaylist = (playlistId: string, track: Track) => {
    const pl = userPlaylists.find((p) => p.id === playlistId);
    showToast(pl ? `Added to ${pl.name}` : 'Added to playlist');
    setUserPlaylists((prev) =>
      prev.map((p) => (p.id === playlistId ? { ...p, track_count: p.track_count + 1 } : p))
    );
    api.addTrackToPlaylist(playlistId, track).catch(() => {
      setUserPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId ? { ...p, track_count: Math.max(0, p.track_count - 1) } : p
        )
      );
      showToast("Couldn't add to playlist");
    });
  };

  const handleRemoveFromPlaylist = (playlistId: string, videoId: string) => {
    const prevTracks = detailView?.tracks;
    setDetailView((prev) =>
      prev ? { ...prev, tracks: prev.tracks.filter((t) => t.video_id !== videoId) } : prev
    );
    setUserPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId ? { ...p, track_count: Math.max(0, p.track_count - 1) } : p
      )
    );
    showToast('Removed from playlist');
    api.removeTrackFromPlaylist(playlistId, videoId).catch(() => {
      if (prevTracks) {
        setDetailView((prev) => (prev ? { ...prev, tracks: prevTracks } : prev));
      }
      setUserPlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, track_count: p.track_count + 1 } : p))
      );
      showToast("Couldn't remove from playlist");
    });
  };

  const handleDeleteUserPlaylist = async (playlistId: string) => {
    await api.deletePlaylist(playlistId);
    setUserPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
    navigate({ type: 'home' });
    showToast('Playlist deleted');
  };

  const handlePlayNext = (track: Track) => {
    setQueue((prev) => [track, ...prev]);
    showToast(`Playing "${track.title}" next`);
  };

  const handleAddToQueue = (track: Track) => {
    setQueue((prev) => [...prev, track]);
    showToast(`Added "${track.title}" to queue`);
  };

  const handleToggleFollowArtist = (artistName: string, thumbnail = '') => {
    const primary = artistName.split(',')[0].trim();
    if (!primary) return;
    const key = primary.toLowerCase();
    const wasFollowed = favoriteArtistNames.has(key);
    const prevArtists = artists;

    if (wasFollowed) {
      setArtists((prev) =>
        prev.map((a) => (a.name.toLowerCase() === key ? { ...a, is_favorite: false } : a))
      );
      showToast(`Unfollowed ${primary}`);
      api.removeArtist(primary).catch(() => {
        setArtists(prevArtists);
        showToast(`Couldn't unfollow ${primary}`);
      });
    } else {
      setArtists((prev) => {
        const exists = prev.some((a) => a.name.toLowerCase() === key);
        if (exists) {
          return prev.map((a) =>
            a.name.toLowerCase() === key
              ? { ...a, is_favorite: true, thumbnail: a.thumbnail || thumbnail }
              : a
          );
        }
        return [{ name: primary, thumbnail, is_favorite: true }, ...prev];
      });
      showToast(`Following ${primary}`);
      api
        .addArtist(primary, thumbnail)
        .then((saved) => {
          setArtists((prev) => prev.map((a) => (a.name.toLowerCase() === key ? saved : a)));
        })
        .catch(() => {
          setArtists(prevArtists);
          showToast(`Couldn't follow ${primary}`);
        });
    }
  };

  const handleAddFavoriteArtist = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newArtistName.trim();
    if (!trimmed) return;
    await api.addArtist(trimmed);
    setNewArtistName('');
    setAddingArtist(false);
    refreshLibrary();
    showToast(`Added ${trimmed} to your artists`);
  };

  const openDiscoverItem = (item: DiscoverItem) => {
    if (item.kind === 'track' && item.video_id) {
      startTrack({
        video_id: item.video_id,
        title: item.title,
        artist: item.artist || item.subtitle || 'Unknown Artist',
        album: item.album || '',
        duration: item.duration || '',
        thumbnail: item.thumbnail || '',
      });
    } else if (item.browse_id) {
      navigate({
        type: item.kind === 'album' ? 'ytm-album' : 'ytm-playlist',
        browseId: item.browse_id,
      });
    }
  };

  const filterTracks = (list: Track[]) => {
    const q = playlistFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.album || '').toLowerCase().includes(q)
    );
  };

  const renderHeroBanner = (
    label: string,
    title: string,
    description: string,
    meta: string,
    tracks: Track[],
    onDelete?: () => void
  ) => (
    <div className="relative overflow-hidden rounded-2xl mb-6" style={{ background: 'var(--grad-banner)' }}>
      <img
        src="/assets/banner-leaf-pattern.svg"
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-70"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: 'var(--grad-banner-fade)' }}
      />
      <div className="relative z-10 flex flex-col items-center justify-center px-6 py-10 text-center">
        <span className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-[#E6EDE3]/80">
          {label}
        </span>
        <h1
          className="text-[36px] md:text-[52px] font-bold leading-tight tracking-[-0.02em] text-[#E6EDE3]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-xl text-[14px] text-[#E6EDE3]/80 line-clamp-2">{description}</p>
        )}
        <p className="mt-2 text-[13px] text-[#E6EDE3]/70">{meta}</p>

        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            disabled={tracks.length === 0}
            onClick={() => tracks[0] && startTrack(tracks[0], tracks)}
            aria-label="Play all"
            className="flex h-16 w-16 items-center justify-center rounded-full bg-[#8FB59E] text-[#0B0D0C] shadow-[0_8px_24px_rgba(0,0,0,0.35)] hover:bg-[#A6C7B3] hover:scale-[1.05] active:scale-[0.97] active:bg-[#6F9A82] disabled:opacity-40 transition-all duration-150"
          >
            <Play size={26} fill="currentColor" strokeWidth={1.5} className="ml-1" />
          </button>
          <button
            type="button"
            disabled={tracks.length === 0}
            onClick={() => {
              if (tracks.length === 0) return;
              setShuffle(true);
              const pick = tracks[Math.floor(Math.random() * tracks.length)];
              startTrack(pick, tracks, { shuffleOverride: true });
            }}
            aria-label="Shuffle play"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1A1D1B]/90 text-[#E6EDE3] hover:bg-[#242825] hover:scale-105 active:scale-95 disabled:opacity-40 transition-all"
          >
            <Shuffle size={18} strokeWidth={1.5} />
          </button>
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label="Delete playlist"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1A1D1B]/90 text-[#A3ACA5] hover:bg-[#242825] hover:text-[#C98A82] transition-colors"
            >
              <Trash2 size={17} strokeWidth={1.5} />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const viewKey = JSON.stringify(activeView);

  if (authChecking) {
    return (
      <div className="flex h-dvh w-screen items-center justify-center bg-[#0B0D0C]">
        <img src="/assets/minusic-mark.svg" alt="Minusic" className="h-9 w-9 animate-pulse" />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthScreen
        hasUsers={hasUsers}
        googleClientId={googleClientId}
        onAuthenticated={(u) => {
          setHasUsers(true);
          setCurrentUser(u);
        }}
      />
    );
  }

  const getAudioHandlers = (slot: 'A' | 'B') => ({
    preload: 'auto' as const,
    playsInline: true,
    onTimeUpdate: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (activeSlotRef.current !== slot) return;
      const el = e.currentTarget;
      setCurrentTime(el.currentTime);
      const p = activePlayRef.current;
      if (!el.paused && p.lastTickMs !== null) {
        accumulatePlayDelta();
        if (p.historyId && Math.floor(p.playedSeconds) - p.lastFlushedSeconds >= 10) {
          flushPlayProgress();
        }
      }
      const dur = Number.isFinite(el.duration) ? el.duration : 0;
      if (!el.paused && dur > 0 && !repeat && queue.length > 0 && !crossfadingRef.current.active) {
        const remaining = dur - el.currentTime;
        const nextTrack = queue[0];
        const standby = getStandbyAudio();
        if (remaining <= Math.max(crossfadeSeconds + 12, 16) && preloadedNextIdRef.current !== nextTrack.video_id && standby) {
          standby.src = api.streamUrl(nextTrack.video_id);
          standby.volume = 0;
          standby.playbackRate = playbackRate;
          standby.load();
          preloadedNextIdRef.current = nextTrack.video_id;
        }
        if (standby && preloadedNextIdRef.current === nextTrack.video_id && standby.readyState >= 2) {
          if (crossfadeSeconds > 0 && remaining <= crossfadeSeconds && remaining > 0.1) {
            beginSeamlessTransition(nextTrack, true);
          } else if (crossfadeSeconds === 0 && remaining <= 0.18 && remaining > 0) {
            beginSeamlessTransition(nextTrack, false);
          }
        }
      }
    },
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (activeSlotRef.current !== slot) return;
      const el = e.currentTarget;
      el.volume = muted ? 0 : volume;
      el.playbackRate = playbackRate;
      setDuration(el.duration || 0);
      if (pendingResumeTimeRef.current > 0 && el.duration > pendingResumeTimeRef.current) {
        el.currentTime = pendingResumeTimeRef.current;
        setCurrentTime(pendingResumeTimeRef.current);
        pendingResumeTimeRef.current = 0;
      }
    },
    onWaiting: () => {
      if (activeSlotRef.current !== slot) return;
      setIsAudioLoading(true);
    },
    onCanPlay: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (activeSlotRef.current !== slot) return;
      setIsAudioLoading(false);
      if (autoPlayPendingRef.current && e.currentTarget.paused) {
        e.currentTarget.play().catch(() => {});
      }
    },
    onPlay: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (activeSlotRef.current !== slot) return;
      autoPlayPendingRef.current = false;
      consecutiveErrorsRef.current = 0;
      setIsPlaying(true);
      setIsAudioLoading(false);
      const p = activePlayRef.current;
      p.lastTickMs = Date.now();
      p.lastAudioTime = e.currentTarget.currentTime;
      if (currentTrack && !p.historyId && !p.recording) {
        p.videoId = currentTrack.video_id;
        p.recording = true;
        api
          .recordHistory(currentTrack)
          .then((res) => {
            if (activePlayRef.current.videoId === currentTrack.video_id) {
              activePlayRef.current.recording = false;
              if (res?.id) {
                activePlayRef.current.historyId = res.id;
                const rounded = Math.floor(activePlayRef.current.playedSeconds);
                if (rounded > 0) {
                  activePlayRef.current.lastFlushedSeconds = rounded;
                  api.updateHistoryProgress(res.id, rounded).catch(() => {});
                }
              }
            }
          })
          .catch(() => {
            if (activePlayRef.current.videoId === currentTrack.video_id) {
              activePlayRef.current.recording = false;
            }
          });
      }
    },
    onPause: () => {
      if (activeSlotRef.current !== slot) return;
      setIsPlaying(false);
      flushPlayProgress();
      activePlayRef.current.lastTickMs = null;
      activePlayRef.current.lastAudioTime = null;
    },
    onEnded: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (activeSlotRef.current !== slot) return;
      flushPlayProgress();
      activePlayRef.current.lastTickMs = null;
      activePlayRef.current.lastAudioTime = null;
      if (repeat) {
        e.currentTarget.currentTime = 0;
        e.currentTarget.play().catch(() => {});
        return;
      }
      const nextTrack = queue[0];
      const standby = getStandbyAudio();
      if (nextTrack && standby && preloadedNextIdRef.current === nextTrack.video_id && standby.readyState >= 2) {
        beginSeamlessTransition(nextTrack, false);
      } else {
        handleNext();
      }
    },
    onSeeked: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (activeSlotRef.current !== slot) return;
      activePlayRef.current.lastAudioTime = e.currentTarget.currentTime;
      activePlayRef.current.lastTickMs = e.currentTarget.paused ? null : Date.now();
    },
    onError: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (activeSlotRef.current !== slot) {
        if (queue[0] && preloadedNextIdRef.current === queue[0].video_id) {
          preloadedNextIdRef.current = null;
        }
        return;
      }
      const audio = e.currentTarget;
      if (
        currentTrack &&
        trackRetryRef.current.videoId === currentTrack.video_id &&
        trackRetryRef.current.attempts === 0
      ) {
        trackRetryRef.current.attempts = 1;
        autoPlayPendingRef.current = true;
        setIsAudioLoading(true);
        audio.src = api.streamUrl(currentTrack.video_id, true);
        audio.play().catch(() => {});
        return;
      }
      const shouldContinue = autoPlayPendingRef.current || isPlaying;
      setIsAudioLoading(false);
      setIsPlaying(false);
      autoPlayPendingRef.current = false;
      consecutiveErrorsRef.current += 1;
      if (shouldContinue && queue.length > 0 && consecutiveErrorsRef.current < 3) {
        showToast("Couldn't load track — skipping to next");
        handleNext();
      } else if (shouldContinue) {
        consecutiveErrorsRef.current = 0;
        setErrorMsg("Couldn't load tracks right now. Please try again in a moment.");
      }
    },
  });

  return (
    <div className="flex h-dvh w-full flex-col bg-[#121413] text-[#E6EDE3] overflow-hidden">
      {/* Dual HTML5 Audio Engine (Gapless & Crossfade) */}
      <audio
        ref={(el) => {
          audioARef.current = el;
          if (activeSlotRef.current === 'A') audioRef.current = el;
        }}
        {...getAudioHandlers('A')}
      />
      <audio
        ref={(el) => {
          audioBRef.current = el;
          if (activeSlotRef.current === 'B') audioRef.current = el;
        }}
        {...getAudioHandlers('B')}
      />

      {/* Main Workspace Row */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <Sidebar
          activeView={activeView}
          onNavigate={navigate}
          playlists={userPlaylists}
          user={currentUser}
          onOpenProfile={() => setProfileModalOpen(true)}
          onOpenCreatePlaylist={() => setCreateModalOpen(true)}
          onOpenImportPlaylist={() => setImportModalOpen(true)}
          onOpenCreateBlend={() => setBlendModalOpen(true)}
        />

        {/* Scrollable Content */}
        <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden overscroll-y-contain bg-[#121413] px-4 sm:px-5 pt-5 pb-36 md:pb-28 md:px-8">
          {/* Top Navigation Bar (Spotify-style Back/Forward + Quick Search) */}
          <div className="mb-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canGoBack}
                onClick={() => canGoBack && setNavIndex((i) => i - 1)}
                aria-label="Go back"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1A1D1B] text-[#E6EDE3] hover:bg-[#242825] disabled:opacity-30 transition-all"
              >
                <ChevronLeft size={18} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                disabled={!canGoForward}
                onClick={() => canGoForward && setNavIndex((i) => i + 1)}
                aria-label="Go forward"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1A1D1B] text-[#E6EDE3] hover:bg-[#242825] disabled:opacity-30 transition-all"
              >
                <ChevronRight size={18} strokeWidth={1.5} />
              </button>
            </div>

            {activeView.type !== 'search' && (
              <button
                type="button"
                onClick={() => {
                  navigate({ type: 'search' });
                  setTimeout(() => searchInputRef.current?.focus(), 60);
                }}
                className="flex h-9 w-full max-w-xs items-center justify-between gap-2.5 rounded-full border border-[#2C312E] bg-[#1A1D1B]/80 px-4 text-[13px] text-[#6F7872] hover:border-[#8FB59E]/50 hover:text-[#A3ACA5] transition-colors"
              >
                <span className="flex items-center gap-2 truncate">
                  <SearchIcon size={15} strokeWidth={1.5} />
                  <span>Search songs, albums…</span>
                </span>
                <kbd className="hidden sm:inline rounded bg-[#242825] px-1.5 py-0.5 text-[10px] text-[#6F7872]">
                  Ctrl K
                </kbd>
              </button>
            )}

            {/* Mobile / Tablet Profile Button */}
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              title="Profile & App Password"
              aria-label="Open profile"
              className="md:hidden flex shrink-0 items-center gap-2 rounded-full border border-[#2C312E] bg-[#1A1D1B] p-1 pr-2.5 text-[12px] text-[#E6EDE3] active:scale-95 transition-transform"
            >
              <ProfileAvatar
                name={currentUser.display_name}
                avatarUrl={currentUser.avatar_url}
                size="sm"
              />
              <span className="max-w-[80px] truncate">{currentUser.display_name}</span>
            </button>
          </div>

          {errorMsg && (
            <div className="animate-pop-in mb-4 flex items-center justify-between rounded-lg border border-[#C98A82]/30 bg-[#C98A82]/10 px-4 py-2.5 text-[13px] text-[#E6EDE3]">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-[#A3ACA5] hover:text-[#E6EDE3]"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Animated View Container */}
          <div key={viewKey} className="animate-view-enter">
            {/* HOME / DISCOVER VIEW */}
            {activeView.type === 'home' && (
              <div className="space-y-8 pb-8">
                <div>
                  <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
                    Music, quietly.
                  </p>
                  <h1
                    className="mt-1 text-[32px] font-semibold text-[#E6EDE3]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Listen closer
                  </h1>
                </div>

                {/* Recently Played */}
                <section>
                  <h2
                    className="mb-3 text-[22px] font-semibold text-[#E6EDE3]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Recently played
                  </h2>
                  {recentHistory.length === 0 ? (
                    <p className="text-[13px] text-[#6F7872]">
                      Songs you play will appear here.
                    </p>
                  ) : (
                    <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-1 no-scrollbar md:grid md:grid-cols-3 lg:grid-cols-6">
                      {recentHistory.slice(0, 6).map((t) => (
                        <button
                          key={t.video_id}
                          type="button"
                          onClick={() => startTrack(t)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            openContextMenu(t, e.clientX, e.clientY);
                          }}
                          className="group w-[144px] shrink-0 snap-start md:w-auto rounded-xl bg-[#1A1D1B] p-3 text-left hover:bg-[#242825] transition-colors duration-200"
                        >
                          <div className="relative mb-2.5 aspect-square overflow-hidden rounded-lg bg-[#121413]">
                            <TrackArt
                              videoId={t.video_id}
                              src={t.thumbnail}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                            />
                            <span className="absolute bottom-2 right-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#8FB59E] text-[#0B0D0C] shadow-[0_6px_16px_rgba(0,0,0,0.45)] opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
                              <Play size={17} fill="currentColor" className="ml-0.5" />
                            </span>
                          </div>
                          <div className="truncate text-[14px] font-medium text-[#E6EDE3]">
                            {t.title}
                          </div>
                          <div className="truncate text-[12px] text-[#A3ACA5]">{t.artist}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {/* Artist Mixes & Radios (replaces generic New Releases) */}
                <section>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <h2
                      className="text-[22px] font-semibold text-[#E6EDE3]"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Artist mixes &amp; radios
                    </h2>
                    <div className="flex items-center gap-2">
                      {addingArtist ? (
                        <form onSubmit={handleAddFavoriteArtist} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            autoFocus
                            value={newArtistName}
                            onChange={(e) => setNewArtistName(e.target.value)}
                            placeholder="Artist name…"
                            className="h-8 w-40 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3 text-[12px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="h-8 rounded-full bg-[#8FB59E] px-3 text-[12px] font-medium text-[#0B0D0C] hover:bg-[#A6C7B3]"
                          >
                            Add
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddingArtist(false)}
                            aria-label="Cancel"
                            className="flex h-8 w-8 items-center justify-center rounded-full text-[#A3ACA5] hover:bg-[#242825]"
                          >
                            <X size={14} />
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAddingArtist(true)}
                          className="flex items-center gap-1 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3 py-1 text-[12px] text-[#A3ACA5] hover:border-[#8FB59E]/50 hover:text-[#E6EDE3] transition-colors"
                        >
                          <Plus size={13} />
                          <span>Add favorite artist</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {artists.length === 0 ? (
                    <p className="text-[13px] text-[#6F7872]">
                      Play a few songs or add your favorite artists above to unlock personalized artist mixes.
                    </p>
                  ) : (
                    <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-1 no-scrollbar md:grid md:grid-cols-3 lg:grid-cols-6">
                      {artists.slice(0, 6).map((artist) => (
                        <div
                          key={artist.name}
                          className="group relative w-[148px] shrink-0 snap-start md:w-auto rounded-xl bg-[#1A1D1B] p-3 text-left hover:bg-[#242825] transition-colors duration-200"
                        >
                          <button
                            type="button"
                            onClick={() => navigate({ type: 'artist-profile', artistName: artist.name })}
                            className="w-full text-left"
                          >
                            <div className="relative mb-2.5 aspect-square overflow-hidden rounded-lg bg-[#121413]">
                              <TrackArt
                                videoId={artist.name}
                                src={artist.thumbnail}
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                              />
                              <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-[#0B0D0C]/75 px-2 py-0.5 text-[10px] font-medium text-[#8FB59E] backdrop-blur-sm">
                                <Radio size={10} />
                                Mix
                              </span>
                              <span className="absolute bottom-2 right-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#8FB59E] text-[#0B0D0C] shadow-[0_6px_16px_rgba(0,0,0,0.45)] opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
                                <Play size={17} fill="currentColor" className="ml-0.5" />
                              </span>
                            </div>
                            <div className="truncate text-[14px] font-medium text-[#E6EDE3]">
                              {artist.name} Mix
                            </div>
                            <div className="truncate text-[12px] text-[#A3ACA5]">
                              {artist.is_favorite ? 'Favorite artist' : 'Based on your listening'}
                            </div>
                          </button>
                          {artist.is_favorite && (
                            <button
                              type="button"
                              onClick={() => handleToggleFollowArtist(artist.name)}
                              aria-label={`Remove ${artist.name} from favorites`}
                              className="absolute top-4 right-4 hidden group-hover:flex h-6 w-6 items-center justify-center rounded-full bg-[#0B0D0C]/75 text-[#A3ACA5] hover:text-[#E6EDE3]"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Discover Shelves (skip generic New releases when artist mixes are shown) */}
                {discoverLoading ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="rounded-xl bg-[#1A1D1B] p-3 animate-pulse">
                        <div className="mb-2.5 aspect-square rounded-lg bg-[#242825]" />
                        <div className="h-3.5 w-3/4 rounded bg-[#242825] mb-1.5" />
                        <div className="h-3 w-1/2 rounded bg-[#242825]" />
                      </div>
                    ))}
                  </div>
                ) : (
                  shelves
                    .filter((shelf) => !shelf.title.toLowerCase().includes('new release'))
                    .map((shelf) => (
                    <section key={shelf.title}>
                      <h2
                        className="mb-3 text-[22px] font-semibold text-[#E6EDE3]"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {shelf.title}
                      </h2>
                      <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-1 no-scrollbar md:grid md:grid-cols-3 lg:grid-cols-6">
                        {shelf.items.slice(0, 6).map((item, idx) => (
                          <button
                            key={`${item.video_id || item.browse_id}-${idx}`}
                            type="button"
                            onClick={() => openDiscoverItem(item)}
                            onContextMenu={(e) => {
                              if (item.kind !== 'track' || !item.video_id) return;
                              e.preventDefault();
                              openContextMenu(
                                {
                                  video_id: item.video_id,
                                  title: item.title,
                                  artist: item.artist || item.subtitle || 'Unknown Artist',
                                  album: item.album || '',
                                  duration: item.duration || '',
                                  thumbnail: item.thumbnail || '',
                                },
                                e.clientX,
                                e.clientY
                              );
                            }}
                            className="group w-[144px] shrink-0 snap-start md:w-auto rounded-xl bg-[#1A1D1B] p-3 text-left hover:bg-[#242825] transition-colors duration-200"
                          >
                            <div className="relative mb-2.5 aspect-square overflow-hidden rounded-lg bg-[#121413]">
                              <TrackArt
                                videoId={item.video_id || item.browse_id || item.title}
                                src={item.thumbnail}
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                              />
                              {item.kind === 'track' && (
                                <span className="absolute bottom-2 right-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#8FB59E] text-[#0B0D0C] shadow-[0_6px_16px_rgba(0,0,0,0.45)] opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
                                  <Play size={17} fill="currentColor" className="ml-0.5" />
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[14px] font-medium text-[#E6EDE3]">
                              {item.title}
                            </div>
                            <div className="truncate text-[12px] text-[#A3ACA5]">
                              {item.artist ||
                                item.subtitle ||
                                (item.kind === 'album' ? 'Album' : 'Playlist')}
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  ))
                )}
              </div>
            )}

            {/* SEARCH VIEW */}
            {activeView.type === 'search' && (
              <div className="space-y-6 pb-8">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runSearch(searchQuery, searchFilter, true);
                  }}
                  className="flex flex-col sm:flex-row gap-3"
                >
                  <div className="relative flex-1 max-w-xl">
                    <SearchIcon
                      size={17}
                      strokeWidth={1.5}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#6F7872]"
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      autoFocus
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search YouTube Music (audio only, no ads)…"
                      className="h-10 w-full rounded-full border border-[#2C312E] bg-[#1A1D1B]/80 pl-10 pr-4 text-[14px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none transition-colors"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(['songs', 'artists', 'albums', 'playlists'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => {
                          setSearchFilter(f);
                          if (searchQuery.trim()) runSearch(searchQuery, f, false);
                        }}
                        className={`h-9 rounded-full px-4 text-[13px] capitalize transition-all active:scale-95 ${
                          searchFilter === f
                            ? 'bg-[#8FB59E] font-medium text-[#0B0D0C]'
                            : 'bg-[#1A1D1B] text-[#A3ACA5] hover:bg-[#242825] hover:text-[#E6EDE3]'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </form>

                {/* Recent searches */}
                {!searchQuery.trim() && recentSearches.length > 0 && (
                  <div>
                    <div className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
                      Recent searches
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {recentSearches.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => {
                            setSearchQuery(q);
                            runSearch(q, searchFilter, false);
                          }}
                          className="rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3.5 py-1.5 text-[13px] text-[#A3ACA5] hover:border-[#8FB59E]/50 hover:text-[#E6EDE3] transition-colors"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {searchLoading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="h-12 rounded-lg bg-[#1A1D1B] animate-pulse" />
                    ))}
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 text-center">
                    <img
                      src="/assets/minusic-mark-currentcolor.svg"
                      alt=""
                      className="mb-4 h-12 w-12 opacity-20"
                    />
                    <p className="text-[15px] text-[#6F7872]">
                      Search for any song, artist, album, or playlist.
                    </p>
                  </div>
                ) : searchFilter === 'songs' ? (
                  <TrackTable
                    tracks={searchResults}
                    currentTrack={currentTrack}
                    isPlaying={isPlaying}
                    likedIds={likedIds}
                    onPlayTrack={(track) => startTrack(track)}
                    onTogglePlay={handleTogglePlay}
                    onToggleLike={handleToggleLike}
                    onOpenContextMenu={openContextMenu}
                    onOpenArtist={(artistName) => navigate({ type: 'artist-profile', artistName })}
                  />
                ) : searchFilter === 'artists' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                    {searchResults.map((item) => (
                      <button
                        key={item.browse_id}
                        type="button"
                        onClick={() =>
                          navigate({
                            type: 'artist-profile',
                            browseId: item.browse_id,
                            artistName: item.name,
                          })
                        }
                        className="group flex flex-col items-center rounded-xl bg-[#1A1D1B] p-4 text-center hover:bg-[#242825] transition-colors"
                      >
                        <div className="mb-3 h-24 w-24 overflow-hidden rounded-full bg-[#121413] ring-1 ring-[#2C312E]">
                          <img
                            src={item.thumbnail || getCoverTemplate(item.browse_id)}
                            alt={item.name}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
                          />
                        </div>
                        <div className="w-full truncate text-[14px] font-medium text-[#E6EDE3]">
                          {item.name}
                        </div>
                        <div className="mt-0.5 text-[12px] text-[#6F7872]">
                          {item.subscribers ? `${item.subscribers} subscribers` : 'Artist'}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                    {searchResults.map((item) => (
                      <button
                        key={item.browse_id}
                        type="button"
                        onClick={() =>
                          navigate({
                            type: searchFilter === 'albums' ? 'ytm-album' : 'ytm-playlist',
                            browseId: item.browse_id,
                          })
                        }
                        className="group rounded-xl bg-[#1A1D1B] p-3 text-left hover:bg-[#242825] transition-colors"
                      >
                        <div className="mb-2.5 aspect-square overflow-hidden rounded-lg bg-[#121413]">
                          <img
                            src={item.thumbnail || getCoverTemplate(item.browse_id)}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                        </div>
                        <div className="truncate text-[14px] font-medium text-[#E6EDE3]">
                          {item.title}
                        </div>
                        <div className="truncate text-[12px] text-[#A3ACA5]">
                          {item.artist || item.author || item.subtitle || ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* MOBILE / TABLET LIBRARY VIEW */}
            {activeView.type === 'library' && (
              <div className="space-y-7 pb-8">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-[#6F7872]">
                      Collection
                    </p>
                    <h1
                      className="mt-1 text-[30px] font-semibold text-[#E6EDE3]"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Your Library
                    </h1>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBlendModalOpen(true)}
                      className="flex h-9 items-center gap-1.5 rounded-full border border-[#8FB59E]/40 bg-[#8FB59E]/10 px-3.5 text-[13px] text-[#8FB59E] active:scale-95 transition-transform"
                    >
                      <Sparkles size={14} strokeWidth={1.5} />
                      <span>Blend</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportModalOpen(true)}
                      className="flex h-9 items-center gap-1.5 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[13px] text-[#E6EDE3] active:scale-95 transition-transform"
                    >
                      <Download size={14} strokeWidth={1.5} className="text-[#8FB59E]" />
                      <span>Import</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreateModalOpen(true)}
                      className="flex h-9 items-center gap-1.5 rounded-full bg-[#8FB59E] px-3.5 text-[13px] font-medium text-[#0B0D0C] active:scale-95 transition-transform"
                    >
                      <Plus size={15} strokeWidth={2} />
                      <span>New</span>
                    </button>
                  </div>
                </div>

                {/* Liked Songs Card */}
                <button
                  type="button"
                  onClick={() => navigate({ type: 'likes' })}
                  className="flex w-full items-center gap-4 rounded-2xl border border-[#2C312E] bg-[#1A1D1B] p-4 text-left active:bg-[#242825] transition-colors"
                >
                  <div
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-[#E6EDE3]"
                    style={{ background: 'var(--grad-banner)' }}
                  >
                    <Heart size={22} fill="currentColor" strokeWidth={1.5} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[16px] font-medium text-[#E6EDE3]">Liked Songs</div>
                    <div className="text-[13px] text-[#A3ACA5]">
                      {likes.length} {likes.length === 1 ? 'track' : 'tracks'}
                    </div>
                  </div>
                  <ChevronRight size={18} className="text-[#6F7872]" />
                </button>

                {/* Playlists */}
                <section>
                  <h2
                    className="mb-3 text-[20px] font-semibold text-[#E6EDE3]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Playlists
                  </h2>
                  {userPlaylists.length === 0 ? (
                    <p className="text-[14px] text-[#6F7872]">
                      No playlists yet. Create one or import from Spotify/YouTube.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {userPlaylists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => navigate({ type: 'user-playlist', id: pl.id })}
                          className="flex w-full items-center gap-3.5 rounded-xl bg-[#1A1D1B] p-3 text-left active:bg-[#242825] transition-colors"
                        >
                          <img
                            src={getCoverTemplate(pl.id)}
                            alt=""
                            className="h-12 w-12 shrink-0 rounded-lg object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[15px] font-medium text-[#E6EDE3]">
                              {pl.name}
                            </div>
                            <div className="text-[12px] text-[#A3ACA5]">
                              {pl.track_count} {pl.track_count === 1 ? 'track' : 'tracks'}
                            </div>
                          </div>
                          <ListMusic size={17} className="text-[#6F7872]" />
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* LIKED SONGS VIEW */}
            {activeView.type === 'likes' && (
              <div className="pb-8">
                {renderHeroBanner(
                  'COLLECTION',
                  'Liked Songs',
                  'Your saved tracks, ready whenever you are.',
                  `${likes.length} ${likes.length === 1 ? 'track' : 'tracks'}`,
                  likes
                )}
                {likes.length > 0 && (
                  <div className="mb-4 max-w-xs">
                    <input
                      type="text"
                      value={playlistFilter}
                      onChange={(e) => setPlaylistFilter(e.target.value)}
                      placeholder="Filter in Liked Songs…"
                      className="h-9 w-full rounded-full border border-[#2C312E] bg-[#1A1D1B] px-4 text-[13px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
                    />
                  </div>
                )}
                <TrackTable
                  tracks={filterTracks(likes)}
                  currentTrack={currentTrack}
                  isPlaying={isPlaying}
                  likedIds={likedIds}
                  onPlayTrack={startTrack}
                  onTogglePlay={handleTogglePlay}
                  onToggleLike={handleToggleLike}
                  onOpenContextMenu={openContextMenu}
                  onOpenArtist={(artistName) => navigate({ type: 'artist-profile', artistName })}
                />
              </div>
            )}

            {/* STATS / WRAPPED ANYTIME VIEW */}
            {activeView.type === 'stats' && (
              <StatsView
                currentUser={currentUser}
                onPlayTrack={startTrack}
                onOpenArtist={(artistName) => navigate({ type: 'artist-profile', artistName })}
                onPlaylistSaved={(playlistId) => {
                  refreshLibrary();
                  navigate({ type: 'user-playlist', id: playlistId });
                }}
                onToast={showToast}
              />
            )}

            {/* SPOTIFY-STYLE ARTIST PROFILE VIEW */}
            {activeView.type === 'artist-profile' && (
              <div className="pb-8">
                {artistProfileLoading ? (
                  <div className="space-y-4">
                    <div className="h-64 rounded-2xl bg-[#1A1D1B] animate-pulse" />
                    <div className="h-12 rounded-lg bg-[#1A1D1B] animate-pulse" />
                    <div className="h-12 rounded-lg bg-[#1A1D1B] animate-pulse" />
                  </div>
                ) : artistProfileData ? (
                  <ArtistProfileView
                    profile={artistProfileData}
                    currentTrack={currentTrack}
                    isPlaying={isPlaying}
                    likedIds={likedIds}
                    isFollowed={favoriteArtistNames.has(artistProfileData.name.toLowerCase())}
                    onPlayTrack={startTrack}
                    onShufflePlay={(tracks) => {
                      if (tracks.length === 0) return;
                      setShuffle(true);
                      const pick = tracks[Math.floor(Math.random() * tracks.length)];
                      startTrack(pick, tracks, { shuffleOverride: true });
                    }}
                    onTogglePlay={handleTogglePlay}
                    onToggleLike={handleToggleLike}
                    onOpenContextMenu={openContextMenu}
                    onToggleFollow={() =>
                      handleToggleFollowArtist(artistProfileData.name, artistProfileData.avatar)
                    }
                    onOpenRadio={() =>
                      navigate({ type: 'artist-mix', artistName: artistProfileData.name })
                    }
                    onOpenAlbum={(browseId) => navigate({ type: 'ytm-album', browseId })}
                    onOpenArtist={(browseId, name) =>
                      navigate({ type: 'artist-profile', browseId, artistName: name })
                    }
                  />
                ) : (
                  <p className="py-20 text-center text-[14px] text-[#6F7872]">
                    Couldn&apos;t load artist profile. Try again.
                  </p>
                )}
              </div>
            )}

            {/* PLAYLIST / ALBUM / ARTIST MIX DETAIL VIEW */}
            {(activeView.type === 'user-playlist' || activeView.type === 'shared-playlist' ||
              activeView.type === 'ytm-playlist' ||
              activeView.type === 'ytm-album' ||
              activeView.type === 'artist-mix') && (
              <div className="pb-8">
                {detailLoading ? (
                  <div className="space-y-4">
                    <div className="h-60 rounded-2xl bg-[#1A1D1B] animate-pulse" />
                    <div className="h-12 rounded-lg bg-[#1A1D1B] animate-pulse" />
                    <div className="h-12 rounded-lg bg-[#1A1D1B] animate-pulse" />
                  </div>
                ) : detailView ? (
                  <>
                    {renderHeroBanner(
                      activeView.type === 'ytm-album'
                        ? 'ALBUM'
                        : activeView.type === 'artist-mix'
                        ? 'ARTIST RADIO'
                        : detailView.is_blend
                        ? 'BLEND'
                        : 'PLAYLIST',
                      detailView.title || detailView.name || 'Playlist',
                      detailView.description,
                      `${detailView.owner?.display_name || detailView.author || 'You'} · ${detailView.tracks.length} tracks${
                        detailView.collaborators && detailView.collaborators.length > 0
                          ? ` · ${detailView.collaborators.length + 1} members`
                          : ''
                      }`,
                      detailView.tracks,
                      activeView.type === 'user-playlist' && detailView.is_owner !== false
                        ? () => handleDeleteUserPlaylist(activeView.id)
                        : undefined
                    )}
                    {activeView.type === 'user-playlist' && (
                      <div className="mb-4 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCollaboratorsModalOpen(true)}
                          className="flex h-9 items-center gap-2 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[12px] font-medium text-[#E6EDE3] hover:border-[#8FB59E]/50 transition-colors"
                        >
                          <Users size={14} className="text-[#8FB59E]" />
                          <span>
                            Collaborators
                            {detailView.collaborators && detailView.collaborators.length > 0
                              ? ` (${detailView.collaborators.length})`
                              : ''}
                          </span>
                        </button>
                        {detailView.is_blend && (
                          <>
                            {typeof detailView.blend_match_pct === 'number' && (
                              <span className="flex h-9 items-center gap-1.5 rounded-full bg-[#8FB59E]/15 px-3.5 text-[12px] font-semibold text-[#8FB59E]">
                                <Sparkles size={13} />
                                {detailView.blend_match_pct}% Taste Match
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const updated = await api.refreshBlend(activeView.id);
                                  setDetailView(updated);
                                  showToast('Blend refreshed with latest listens');
                                } catch {
                                  showToast("Couldn't refresh Blend");
                                }
                              }}
                              className="flex h-9 items-center gap-1.5 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[12px] text-[#A3ACA5] hover:text-[#E6EDE3] transition-colors"
                            >
                              <RefreshCw size={13} />
                              <span>Refresh Blend</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                    {activeView.type === 'user-playlist' && (
                      <button type="button" onClick={() => {
                        const url = `${window.location.origin}/?playlist=${encodeURIComponent(activeView.id)}`;
                        if (!navigator.clipboard) { showToast('Clipboard is unavailable'); return; }
                        navigator.clipboard.writeText(url).then(() => showToast('Playlist link copied'))
                          .catch(() => showToast('Could not copy playlist link'));
                      }} className="mb-4 flex h-9 items-center gap-2 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-3.5 text-[12px] text-[#E6EDE3] hover:border-[#8FB59E]/50">
                        <Share2 size={14} className="text-[#8FB59E]" /> Share
                      </button>
                    )}
                    {detailView.tracks.length > 0 && (
                      <div className="mb-4 max-w-xs">
                        <input
                          type="text"
                          value={playlistFilter}
                          onChange={(e) => setPlaylistFilter(e.target.value)}
                          placeholder="Filter tracks…"
                          className="h-9 w-full rounded-full border border-[#2C312E] bg-[#1A1D1B] px-4 text-[13px] text-[#E6EDE3] placeholder-[#6F7872] focus:border-[#8FB59E] focus:outline-none"
                        />
                      </div>
                    )}
                    <TrackTable
                      tracks={filterTracks(detailView.tracks)}
                      currentTrack={currentTrack}
                      isPlaying={isPlaying}
                      likedIds={likedIds}
                      onPlayTrack={startTrack}
                      onTogglePlay={handleTogglePlay}
                      onToggleLike={handleToggleLike}
                      onOpenContextMenu={openContextMenu}
                      onOpenArtist={(artistName) => navigate({ type: 'artist-profile', artistName })}
                      onRemoveFromPlaylist={
                        activeView.type === 'user-playlist'
                          ? (vid) => handleRemoveFromPlaylist(activeView.id, vid)
                          : undefined
                      }
                      onReorder={
                        activeView.type === 'user-playlist' && !playlistFilter.trim()
                          ? (fromIdx, toIdx) => handleReorderPlaylist(activeView.id, fromIdx, toIdx)
                          : undefined
                      }
                    />
                  </>
                ) : (
                  <p className="py-20 text-center text-[14px] text-[#6F7872]">
                    Couldn&apos;t load this playlist. Try again.
                  </p>
                )}
              </div>
            )}
          </div>
        </main>

        {/* Queue / Lyrics Drawer */}
        <QueueLyricsDrawer
          mode={drawerMode}
          currentTrack={currentTrack}
          queue={queue}
          lyrics={lyricsText}
          lyricsLoading={lyricsLoading}
          crossfadeSeconds={crossfadeSeconds}
          autoplaySimilar={autoplaySimilar}
          onCrossfadeChange={setCrossfadeSeconds}
          onToggleAutoplaySimilar={() => setAutoplaySimilar((v) => !v)}
          onReorderQueue={handleReorderQueue}
          onRemoveQueueIndex={handleRemoveQueueIndex}
          onClearQueue={handleClearQueue}
          onSaveQueueAsPlaylist={handleSaveQueueAsPlaylist}
          onClose={() => setDrawerMode(null)}
          onSelectTrack={handleSelectQueueTrack}
          onOpenContextMenu={openContextMenu}
        />
      </div>

      {/* Bottom Player Bar (Floating Mini-Player on Mobile, 88px Bar on Tablet/Desktop) */}
      <PlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        isLoading={isAudioLoading}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        muted={muted}
        shuffle={shuffle}
        repeat={repeat}
        isLiked={currentTrack ? likedIds.has(currentTrack.video_id) : false}
        showQueue={drawerMode === 'queue'}
        showLyrics={drawerMode === 'lyrics'}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={(time) => {
          if (audioRef.current) {
            audioRef.current.currentTime = time;
            setCurrentTime(time);
          }
        }}
        onVolumeChange={(v) => {
          setVolume(v);
          setMuted(v === 0);
          if (audioRef.current) audioRef.current.volume = v;
        }}
        onToggleMute={() => {
          const next = !muted;
          setMuted(next);
          if (audioRef.current) audioRef.current.volume = next ? 0 : volume;
        }}
        onToggleShuffle={handleToggleShuffle}
        onToggleRepeat={() => setRepeat((r) => !r)}
        onToggleLike={() => currentTrack && handleToggleLike(currentTrack)}
        onToggleQueue={() => setDrawerMode((m) => (m === 'queue' ? null : 'queue'))}
        onToggleLyrics={() => setDrawerMode((m) => (m === 'lyrics' ? null : 'lyrics'))}
        onExpand={() => setNowPlayingOpen(true)}
        onOpenArtist={(artistName) => navigate({ type: 'artist-profile', artistName })}
        onOpenContextMenu={openContextMenu}
      />

      {/* Mobile Floating Separate Nav Buttons */}
      <nav className="flex md:hidden fixed bottom-3 inset-x-0 z-30 items-center justify-center gap-2 px-3 pointer-events-none">
        <button
          type="button"
          onClick={() => navigate({ type: 'home' })}
          className={`pointer-events-auto flex items-center gap-1.5 rounded-full border px-3 py-2 text-[11px] sm:text-[12px] font-medium backdrop-blur-xl shadow-[0_8px_24px_rgba(0,0,0,0.55)] active:scale-95 transition-all ${
            activeView.type === 'home'
              ? 'border-[#8FB59E]/50 bg-[#1A1D1B]/90 text-[#8FB59E]'
              : 'border-[#E6EDE3]/10 bg-[#0B0D0C]/70 text-[#A3ACA5]'
          }`}
        >
          <Home size={15} strokeWidth={1.5} />
          <span>Home</span>
        </button>
        <button
          type="button"
          onClick={() => navigate({ type: 'search' })}
          className={`pointer-events-auto flex items-center gap-1.5 rounded-full border px-3 py-2 text-[11px] sm:text-[12px] font-medium backdrop-blur-xl shadow-[0_8px_24px_rgba(0,0,0,0.55)] active:scale-95 transition-all ${
            activeView.type === 'search'
              ? 'border-[#8FB59E]/50 bg-[#1A1D1B]/90 text-[#8FB59E]'
              : 'border-[#E6EDE3]/10 bg-[#0B0D0C]/70 text-[#A3ACA5]'
          }`}
        >
          <SearchIcon size={15} strokeWidth={1.5} />
          <span>Search</span>
        </button>
        <button
          type="button"
          onClick={() => navigate({ type: 'library' })}
          className={`pointer-events-auto flex items-center gap-1.5 rounded-full border px-3 py-2 text-[11px] sm:text-[12px] font-medium backdrop-blur-xl shadow-[0_8px_24px_rgba(0,0,0,0.55)] active:scale-95 transition-all ${
            activeView.type === 'library' ||
            activeView.type === 'likes' ||
            activeView.type === 'user-playlist'
              ? 'border-[#8FB59E]/50 bg-[#1A1D1B]/90 text-[#8FB59E]'
              : 'border-[#E6EDE3]/10 bg-[#0B0D0C]/70 text-[#A3ACA5]'
          }`}
        >
          <Library size={15} strokeWidth={1.5} />
          <span>Library</span>
        </button>
        <button
          type="button"
          onClick={() => navigate({ type: 'stats' })}
          className={`pointer-events-auto flex items-center gap-1.5 rounded-full border px-3 py-2 text-[11px] sm:text-[12px] font-medium backdrop-blur-xl shadow-[0_8px_24px_rgba(0,0,0,0.55)] active:scale-95 transition-all ${
            activeView.type === 'stats'
              ? 'border-[#8FB59E]/50 bg-[#1A1D1B]/90 text-[#8FB59E]'
              : 'border-[#E6EDE3]/10 bg-[#0B0D0C]/70 text-[#A3ACA5]'
          }`}
        >
          <BarChart3 size={15} strokeWidth={1.5} />
          <span>Stats</span>
        </button>
      </nav>

      {/* Modals */}
      <CreatePlaylistModal
        open={createModalOpen}
        onClose={() => {
          setCreateModalOpen(false);
          setPendingPlaylistTrack(null);
          setPendingQueueTracks(null);
        }}
        onCreate={handleCreatePlaylist}
      />

      <TrackContextMenu
        state={contextMenu}
        isLiked={contextMenu ? likedIds.has(contextMenu.track.video_id) : false}
        userPlaylists={userPlaylists}
        onClose={() => setContextMenu(null)}
        onPlayNext={handlePlayNext}
        onAddToQueue={handleAddToQueue}
        onToggleLike={handleToggleLike}
        onAddToPlaylist={handleAddToPlaylist}
        onCreatePlaylistWithTrack={(track) => {
          setPendingPlaylistTrack(track);
          setCreateModalOpen(true);
        }}
        onGoToArtistRadio={(artistName) => navigate({ type: 'artist-profile', artistName })}
        onCopyLink={(t) => {
          if (!navigator.clipboard) { showToast('Clipboard is unavailable'); return; }
          navigator.clipboard.writeText(`${window.location.origin}/?track=${encodeURIComponent(t.video_id)}`)
            .then(() => showToast('Minusic track link copied')).catch(() => showToast('Could not copy track link'));
        }}
      />

      <ImportPlaylistModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImport={handleImportPlaylist}
      />

      <CreateBlendModal
        open={blendModalOpen}
        onClose={() => setBlendModalOpen(false)}
        onCreateBlend={async (username) => {
          const created = await api.createBlend(username);
          setUserPlaylists((prev) => [created, ...prev]);
          navigate({ type: 'user-playlist', id: created.id });
          showToast(`Created "${created.name}" (${created.blend_match_pct ?? 50}% match)`);
        }}
      />

      {activeView.type === 'user-playlist' && detailView && (
        <CollaboratorsModal
          open={collaboratorsModalOpen}
          playlistName={detailView.name || detailView.title || 'Playlist'}
          isOwner={detailView.is_owner !== false}
          currentUserId={currentUser.id}
          owner={detailView.owner}
          collaborators={detailView.collaborators || []}
          onClose={() => setCollaboratorsModalOpen(false)}
          onAddCollaborator={async (username) => {
            const res = await api.addCollaborator(activeView.id, username);
            setDetailView((prev) =>
              prev
                ? {
                    ...prev,
                    collaborators: [...(prev.collaborators || []), res.collaborator],
                  }
                : prev
            );
            refreshLibrary();
            showToast(`Added @${res.collaborator.username} as collaborator`);
          }}
          onRemoveCollaborator={async (targetUserId) => {
            await api.removeCollaborator(activeView.id, targetUserId);
            if (targetUserId === currentUser.id) {
              setCollaboratorsModalOpen(false);
              refreshLibrary();
              navigate({ type: 'home' });
              showToast('Left playlist');
            } else {
              setDetailView((prev) =>
                prev
                  ? {
                      ...prev,
                      collaborators: (prev.collaborators || []).filter((c) => c.id !== targetUserId),
                    }
                  : prev
              );
              refreshLibrary();
              showToast('Collaborator removed');
            }
          }}
        />
      )}

      <ProfileModal
        open={profileModalOpen}
        user={currentUser}
        likesCount={likes.length}
        playlistsCount={userPlaylists.length}
        onClose={() => setProfileModalOpen(false)}
        onUserUpdated={(u) => setCurrentUser(u)}
        onLogout={handleLogout}
      />

      <NowPlayingModal
        open={nowPlayingOpen}
        track={currentTrack}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        shuffle={shuffle}
        repeat={repeat}
        isLiked={currentTrack ? likedIds.has(currentTrack.video_id) : false}
        lyrics={lyricsText}
        syncedLyrics={syncedLyrics}
        lyricsLoading={lyricsLoading}
        queue={queue}
        userPlaylists={userPlaylists}
        playbackRate={playbackRate}
        sleepMinutesLeft={sleepMinutesLeft}
        volume={volume}
        muted={muted}
        playbackContext={playbackContext}
        crossfadeSeconds={crossfadeSeconds}
        autoplaySimilar={autoplaySimilar}
        onCrossfadeChange={setCrossfadeSeconds}
        onToggleAutoplaySimilar={() => setAutoplaySimilar((v) => !v)}
        onReorderQueue={handleReorderQueue}
        onRemoveQueueIndex={handleRemoveQueueIndex}
        onClearQueue={handleClearQueue}
        onSaveQueueAsPlaylist={handleSaveQueueAsPlaylist}
        isArtistFollowed={
          currentTrack
            ? favoriteArtistNames.has(currentTrack.artist.split(',')[0].trim().toLowerCase())
            : false
        }
        onClose={() => setNowPlayingOpen(false)}
        onToggleFollowArtist={() =>
          currentTrack && handleToggleFollowArtist(currentTrack.artist, currentTrack.thumbnail || '')
        }
        onOpenArtist={(artistName) => {
          setNowPlayingOpen(false);
          navigate({ type: 'artist-profile', artistName });
        }}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={(time) => {
          if (audioRef.current) {
            audioRef.current.currentTime = time;
            setCurrentTime(time);
          }
        }}
        onVolumeChange={(v) => {
          setVolume(v);
          setMuted(v === 0);
          if (audioRef.current) audioRef.current.volume = v;
        }}
        onToggleMute={() => {
          const next = !muted;
          setMuted(next);
          if (audioRef.current) audioRef.current.volume = next ? 0 : volume;
        }}
        onToggleShuffle={handleToggleShuffle}
        onToggleRepeat={() => setRepeat((r) => !r)}
        onToggleLike={() => currentTrack && handleToggleLike(currentTrack)}
        onSelectQueueTrack={handleSelectQueueTrack}
        onAddToPlaylist={handleAddToPlaylist}
        onChangePlaybackRate={(rate) => {
          setPlaybackRate(rate);
          if (audioRef.current) audioRef.current.playbackRate = rate;
          showToast(`Speed set to ${rate}x`);
        }}
        onSetSleepTimer={(mins) => {
          if (mins === null) {
            setSleepEndAt(null);
            setSleepMinutesLeft(null);
            showToast('Sleep timer off');
          } else {
            setSleepEndAt(Date.now() + mins * 60000);
            setSleepMinutesLeft(mins);
            showToast(`Sleep timer: ${mins} min`);
          }
        }}
        onCopyLink={(t) => {
          if (!navigator.clipboard) { showToast('Clipboard is unavailable'); return; }
          navigator.clipboard.writeText(`${window.location.origin}/?track=${encodeURIComponent(t.video_id)}`)
            .then(() => showToast('Minusic track link copied')).catch(() => showToast('Could not copy track link'));
        }}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#2C312E] bg-[#1A1D1B] px-5 py-2 text-[13px] font-medium text-[#E6EDE3] shadow-[0_8px_24px_rgba(0,0,0,0.45)] ${
            toast.closing ? 'animate-toast-out' : 'animate-toast-in'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;
