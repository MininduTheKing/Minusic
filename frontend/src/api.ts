import type {
  AdminActivityEvent,
  AdminAnalytics,
  AdminCacheResponse,
  AdminOverview,
  AdminUserDetail,
  AdminUserSummary,
  ArtistProfile,
  PlaylistCollaborator,
  DiscoverShelf,
  FavoriteArtist,
  MoodItem,
  PlaylistDetail,
  SyncedLyricLine,
  Track,
  UserListeningStats,
  UserPlaylist,
  UserProfile,
} from './types';

const TOKEN_KEY = 'minusic_auth_token';
const ADMIN_TOKEN_KEY = 'minusic_admin_token';
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; app: string }>('/api/health'),

  authStatus: () => request<{ has_users: boolean; google_client_id: string }>('/api/auth/status'),
  googleLogin: (credential: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),
  register: (username: string, display_name: string, password: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, display_name, password }),
    }),
  login: (username: string, password: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  me: () => request<{ user: UserProfile | null }>('/api/auth/me'),
  setAppPassword: (new_password: string, current_password = '') =>
    request<{ updated: boolean; user: UserProfile }>('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({ new_password, current_password }),
    }),
  updateProfile: (payload: { display_name?: string; username?: string }) =>
    request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  discover: () =>
    request<{ shelves: DiscoverShelf[]; moods: MoodItem[] }>('/api/discover'),

  moodPlaylists: (params: string) =>
    request<{ items: Array<{ browse_id: string; title: string; subtitle: string; thumbnail: string; kind: 'playlist' }> }>(
      `/api/moods/${encodeURIComponent(params)}`
    ),

  search: (q: string, filter: 'songs' | 'artists' | 'albums' | 'playlists' = 'songs') =>
    request<{ filter: string; items: any[] }>(
      `/api/search?q=${encodeURIComponent(q)}&filter=${filter}&limit=25`
    ),

  ytmPlaylist: (browseId: string) =>
    request<PlaylistDetail>(`/api/ytm/playlist/${encodeURIComponent(browseId)}`),

  ytmAlbum: (browseId: string) =>
    request<PlaylistDetail>(`/api/ytm/album/${encodeURIComponent(browseId)}`),

  radio: (videoId: string) =>
    request<{ video_id: string; lyrics_id: string | null; tracks: Track[] }>(
      `/api/radio/${encodeURIComponent(videoId)}`
    ),

  getTrack: (videoId: string) => request<Track>(`/api/track/${encodeURIComponent(videoId)}`),
  getSharedPlaylist: (playlistId: string) =>
    request<PlaylistDetail>(`/api/shared/playlists/${encodeURIComponent(playlistId)}`),

  lyrics: (browseId: string) =>
    request<{ lyrics: string; source: string }>(`/api/lyrics/${encodeURIComponent(browseId)}`),

  lyricsSearch: (title: string, artist: string) =>
    request<{ lyrics: string; synced: SyncedLyricLine[]; source: string }>(
      `/api/lyrics-search?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`
    ),

  streamUrl: (videoId: string, refresh = false) =>
    `${API_BASE}/api/stream/${encodeURIComponent(videoId)}${refresh ? '?refresh=1' : ''}`,

  prefetch: (videoId: string) =>
    fetch(`${API_BASE}/api/prefetch/${encodeURIComponent(videoId)}`, { method: 'POST' }).catch(() => {}),

  prefetchBatch: (videoIds: string[], source: 'general' | 'queue' = 'general', owner = 'default') =>
    fetch(`${API_BASE}/api/prefetch-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_ids: videoIds.slice(0, 5), source, owner }),
    }).catch(() => {}),

  // Library
  getLikes: () => request<{ tracks: Track[] }>('/api/library/likes'),
  likeTrack: (track: Track) =>
    request<Track>('/api/library/likes', { method: 'POST', body: JSON.stringify(track) }),
  unlikeTrack: (videoId: string) =>
    request<{ removed: boolean }>(`/api/library/likes/${encodeURIComponent(videoId)}`, { method: 'DELETE' }),

  getPlaylists: () => request<{ playlists: UserPlaylist[] }>('/api/library/playlists'),
  createPlaylist: (name: string, description = '', tracks: Track[] = []) =>
    request<UserPlaylist>('/api/library/playlists', {
      method: 'POST',
      body: JSON.stringify({ name, description, tracks }),
    }),
  importPlaylist: (url: string, name = '') =>
    request<{ playlist: UserPlaylist; imported_count: number; total_found: number }>(
      '/api/library/import',
      {
        method: 'POST',
        body: JSON.stringify({ url, name }),
      }
    ),
  getPlaylistDetail: (id: string) =>
    request<PlaylistDetail>(`/api/library/playlists/${encodeURIComponent(id)}`),
  deletePlaylist: (id: string) =>
    request<{ deleted: boolean }>(`/api/library/playlists/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addTrackToPlaylist: (id: string, track: Track) =>
    request<{ added: boolean }>(`/api/library/playlists/${encodeURIComponent(id)}/tracks`, {
      method: 'POST',
      body: JSON.stringify(track),
    }),
  removeTrackFromPlaylist: (id: string, videoId: string) =>
    request<{ removed: boolean }>(
      `/api/library/playlists/${encodeURIComponent(id)}/tracks/${encodeURIComponent(videoId)}`,
      { method: 'DELETE' }
    ),
  reorderPlaylist: (id: string, videoIds: string[]) =>
    request<{ ok: boolean }>(`/api/library/playlists/${encodeURIComponent(id)}/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ video_ids: videoIds }),
    }),
  addCollaborator: (playlistId: string, username: string) =>
    request<{ collaborator: PlaylistCollaborator }>(
      `/api/library/playlists/${encodeURIComponent(playlistId)}/collaborators`,
      {
        method: 'POST',
        body: JSON.stringify({ username }),
      }
    ),
  removeCollaborator: (playlistId: string, targetUserId: string) =>
    request<{ removed: boolean }>(
      `/api/library/playlists/${encodeURIComponent(playlistId)}/collaborators/${encodeURIComponent(targetUserId)}`,
      { method: 'DELETE' }
    ),
  createBlend: (username: string) =>
    request<UserPlaylist>('/api/library/blends', {
      method: 'POST',
      body: JSON.stringify({ username }),
    }),
  refreshBlend: (playlistId: string) =>
    request<PlaylistDetail>(`/api/library/blends/${encodeURIComponent(playlistId)}/refresh`, {
      method: 'POST',
    }),

  getHistory: () => request<{ tracks: Track[] }>('/api/library/history'),
  recordHistory: (track: Track) =>
    request<{ recorded: boolean; id: number }>('/api/library/history', {
      method: 'POST',
      body: JSON.stringify(track),
    }),
  updateHistoryProgress: (historyId: number, played_seconds: number, keepalive = false) =>
    request<{ updated: boolean }>(`/api/library/history/${historyId}`, {
      method: 'PATCH',
      body: JSON.stringify({ played_seconds }),
      keepalive,
    }),
  getStats: (period: '7d' | '30d' | 'year' | 'all' = 'all') =>
    request<UserListeningStats>(`/api/library/stats?period=${encodeURIComponent(period)}`),

  getArtists: () => request<{ artists: FavoriteArtist[] }>('/api/library/artists'),
  addArtist: (name: string, thumbnail = '') =>
    request<FavoriteArtist>('/api/library/artists', {
      method: 'POST',
      body: JSON.stringify({ name, thumbnail }),
    }),
  removeArtist: (name: string) =>
    request<{ removed: boolean }>(`/api/library/artists/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),
  artistMix: (artistName: string) =>
    request<PlaylistDetail>(`/api/artist-mix/${encodeURIComponent(artistName)}`),
  artistProfile: (params: { browseId?: string; name?: string }) => {
    const qs = new URLSearchParams();
    if (params.browseId) qs.set('browse_id', params.browseId);
    if (params.name) qs.set('name', params.name);
    return request<ArtistProfile>(`/api/artist?${qs}`);
  },
};

export function getAdminToken(): string | null {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {}
}

async function adminRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getAdminToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let detail = text || `Request failed (${res.status})`;
    try {
      const parsed = JSON.parse(text);
      if (parsed?.detail) detail = parsed.detail;
    } catch {}
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const adminApi = {
  login: (username: string, password: string) =>
    adminRequest<{ token: string; admin: { username: string } }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  me: () => adminRequest<{ admin: { username: string } }>('/api/admin/me'),
  overview: () => adminRequest<AdminOverview>('/api/admin/overview'),
  users: (q = '', sort = 'recent') =>
    adminRequest<{ users: AdminUserSummary[]; total: number }>(
      `/api/admin/users?q=${encodeURIComponent(q)}&sort=${encodeURIComponent(sort)}`
    ),
  userDetail: (userId: string) =>
    adminRequest<AdminUserDetail>(`/api/admin/users/${encodeURIComponent(userId)}`),
  resetUserPassword: (userId: string, new_password: string) =>
    adminRequest<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(userId)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ new_password }),
    }),
  deleteUser: (userId: string) =>
    adminRequest<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    }),
  activity: (limit = 80, userId?: string, q = '') => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (userId) params.set('user_id', userId);
    if (q) params.set('q', q);
    return adminRequest<{ events: AdminActivityEvent[] }>(`/api/admin/activity?${params}`);
  },
  analytics: (limit = 12) =>
    adminRequest<AdminAnalytics>(`/api/admin/analytics?limit=${limit}`),
  cache: () => adminRequest<AdminCacheResponse>('/api/admin/cache'),
  syncCache: () =>
    adminRequest<{ stats: NonNullable<AdminCacheResponse['sync_stats']> }>('/api/admin/cache/sync', {
      method: 'POST',
    }),
  deleteCacheItem: (videoId: string) =>
    adminRequest<{ deleted: boolean }>(`/api/admin/cache/${encodeURIComponent(videoId)}`, {
      method: 'DELETE',
    }),
};
