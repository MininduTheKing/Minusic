export interface Track {
  video_id: string;
  title: string;
  artist: string;
  album?: string;
  duration?: string;
  thumbnail?: string;
  added_by?: string;
}

export interface SyncedLyricLine {
  time: number;
  text: string;
}

export interface DiscoverItem {
  kind: 'track' | 'album' | 'playlist';
  video_id?: string;
  browse_id?: string;
  title: string;
  artist?: string;
  subtitle?: string;
  album?: string;
  duration?: string;
  thumbnail?: string;
}

export interface DiscoverShelf {
  title: string;
  items: DiscoverItem[];
}

export interface MoodItem {
  category: string;
  title: string;
  params: string;
}

export interface PlaylistCollaborator {
  id: string;
  username: string;
  display_name: string;
  avatar_color: string;
  avatar_url?: string;
  added_at?: string;
}

export interface UserPlaylist {
  id: string;
  name: string;
  description: string;
  created_at: string;
  track_count: number;
  is_owner?: boolean;
  is_collaborator?: boolean;
  is_blend?: boolean;
  blend_match_pct?: number | null;
  collaborators_count?: number;
  owner_username?: string;
  owner_display_name?: string;
}

export interface FavoriteArtist {
  name: string;
  thumbnail: string;
  is_favorite: boolean;
}

export interface UserProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_color: string;
  avatar_url?: string;
  email?: string;
  has_password?: boolean;
}

export interface PlaylistDetail {
  id?: string;
  browse_id?: string;
  title?: string;
  name?: string;
  description: string;
  author?: string;
  thumbnail?: string;
  is_owner?: boolean;
  is_collaborator?: boolean;
  is_blend?: boolean;
  blend_match_pct?: number | null;
  owner?: PlaylistCollaborator;
  collaborators?: PlaylistCollaborator[];
  tracks: Track[];
}

export interface AdminCacheItem {
  video_id: string;
  title: string;
  artist: string;
  thumbnail: string;
  play_count?: number;
  size_bytes: number;
  content_type: string;
  last_accessed: string;
  deserving?: boolean;
  reasons?: string[];
  score?: number;
}

export interface AdminCacheSyncStats {
  last_checked_at: number | null;
  deserving_count: number;
  retained: number;
  evicted_unused: number;
  evicted_capacity: number;
  warmed: number;
}

export interface AdminCacheResponse {
  items: AdminCacheItem[];
  total_bytes: number;
  max_bytes: number;
  sync_stats?: AdminCacheSyncStats;
}

export interface PlaybackContext {
  label: string;
  name: string;
}

export type ActiveView =
  | { type: 'home' }
  | { type: 'search' }
  | { type: 'library' }
  | { type: 'likes' }
  | { type: 'user-playlist'; id: string }
  | { type: 'shared-playlist'; id: string }
  | { type: 'ytm-playlist'; browseId: string }
  | { type: 'ytm-album'; browseId: string }
  | { type: 'artist-mix'; artistName: string }
  | { type: 'artist-profile'; browseId?: string; artistName?: string }
  | { type: 'stats' };

export interface ArtistRelease {
  browse_id: string;
  title: string;
  year: string;
  thumbnail: string;
  type: string;
}

export interface RelatedArtist {
  browse_id: string;
  name: string;
  subscribers: string;
  thumbnail: string;
}

export interface ArtistProfile {
  browse_id: string;
  name: string;
  description: string;
  subscribers: string;
  monthly_listeners: string;
  views: string;
  banner: string;
  avatar: string;
  top_songs: Track[];
  albums: ArtistRelease[];
  singles: ArtistRelease[];
  related_artists: RelatedArtist[];
}

export type StatsPeriod = '7d' | '30d' | 'year' | 'all';

export interface UserListeningStats {
  period: StatsPeriod;
  summary: {
    total_plays: number;
    total_minutes: number;
    unique_tracks: number;
    unique_artists: number;
    unique_albums: number;
    new_artists: number;
    longest_streak_days: number;
    current_streak_days: number;
    likes_count: number;
    playlists_count: number;
    favorite_artists_count: number;
  };
  peak_day: {
    date: string;
    plays: number;
    minutes: number;
  } | null;
  top_tracks: (Track & {
    plays: number;
    minutes: number;
    first_played_at: string;
  })[];
  top_artists: {
    artist: string;
    thumbnail: string;
    plays: number;
    minutes: number;
    top_track: string;
  }[];
  top_albums: {
    album: string;
    artist: string;
    thumbnail: string;
    plays: number;
  }[];
  time_of_day: {
    buckets: {
      morning: number;
      afternoon: number;
      evening: number;
      night: number;
    };
    vibe_label: string;
  };
  eras: {
    month: string;
    plays: number;
    minutes: number;
    top_artist: string;
  }[];
}

export interface AdminOverview {
  users: {
    total: number;
    google: number;
    password: number;
    new_7d: number;
    new_30d: number;
    dau: number;
    wau: number;
    mau: number;
  };
  streams: {
    total: number;
    last_24h: number;
    last_7d: number;
  };
  library: {
    playlists: number;
    playlist_tracks: number;
    likes: number;
    favorite_artists: number;
  };
  storage_mode: 'turso' | 'sqlite';
  daily_activity: {
    date: string;
    plays: number;
    active_users: number;
    signups: number;
  }[];
  runtime: {
    google_oauth_enabled: boolean;
    yt_cookies_configured: boolean;
    max_concurrent_extractions: string;
  };
}

export interface AdminUserSummary {
  id: string;
  username: string;
  display_name: string;
  email: string;
  auth_method: 'google' | 'password';
  avatar_color: string;
  avatar_url: string;
  created_at: string;
  last_active_at: string;
  plays_count: number;
  likes_count: number;
  playlists_count: number;
  favorite_artists_count: number;
}

export interface AdminUserDetail {
  user: AdminUserSummary;
  recent_plays: (Track & { played_at: string })[];
  playlists: UserPlaylist[];
  favorite_artists: { name: string; thumbnail: string; added_at: string }[];
}

export interface AdminActivityEvent {
  id: string;
  type: 'play' | 'playlist_created' | 'signup';
  timestamp: string;
  user_id: string;
  username: string;
  display_name: string;
  avatar_color: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  video_id?: string;
}

export interface AdminAnalytics {
  top_tracks: {
    video_id: string;
    title: string;
    artist: string;
    thumbnail: string;
    plays: number;
    unique_listeners: number;
    last_played_at: string;
  }[];
  top_artists: {
    artist: string;
    thumbnail: string;
    plays: number;
    unique_listeners: number;
  }[];
  top_playlists: {
    id: string;
    name: string;
    user_id: string;
    created_at: string;
    owner_username: string | null;
    owner_display_name: string | null;
    track_count: number;
  }[];
}
