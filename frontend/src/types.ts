export interface Track {
  video_id: string;
  title: string;
  artist: string;
  album?: string;
  duration?: string;
  thumbnail?: string;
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

export interface UserPlaylist {
  id: string;
  name: string;
  description: string;
  created_at: string;
  track_count: number;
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
  tracks: Track[];
}

export type ActiveView =
  | { type: 'home' }
  | { type: 'search' }
  | { type: 'library' }
  | { type: 'likes' }
  | { type: 'user-playlist'; id: string }
  | { type: 'ytm-playlist'; browseId: string }
  | { type: 'ytm-album'; browseId: string }
  | { type: 'artist-mix'; artistName: string };
