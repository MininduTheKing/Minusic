"""YouTube Music discovery & yt-dlp audio stream resolution for Minusic."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import base64
import os
from pathlib import Path
import threading
import time
from typing import Any

import httpx
import yt_dlp
from ytmusicapi import YTMusic

_ytm = YTMusic()

# In-memory caches
_STREAM_CACHE: dict[str, dict[str, Any]] = {}
_STREAM_TTL_SECONDS = 3 * 3600  # 3 hours
_MAX_CONCURRENT = max(1, int(os.getenv("MINUSIC_MAX_CONCURRENT_EXTRACTIONS", "1")))
_STREAM_LOCK = threading.Semaphore(_MAX_CONCURRENT)
_IN_FLIGHT_LOCK = threading.Lock()
_IN_FLIGHT_EVENTS: dict[str, threading.Event] = {}

_RADIO_CACHE: dict[str, dict[str, Any]] = {}
_RADIO_TTL_SECONDS = 900  # 15 minutes

_ARTIST_MIX_CACHE: dict[str, dict[str, Any]] = {}
_ARTIST_MIX_TTL_SECONDS = 1800  # 30 minutes
_ARTIST_PROFILE_CACHE: dict[str, dict[str, Any]] = {}
_ARTIST_PROFILE_TTL_SECONDS = 1800  # 30 minutes
_ARTIST_THUMB_CACHE: dict[str, dict[str, Any]] = {}
_ARTIST_THUMB_TTL_SECONDS = 86400  # 24 hours

_DISCOVER_CACHE: dict[str, Any] = {"data": None, "expires_at": 0.0}
_DISCOVER_TTL_SECONDS = 600  # 10 minutes


def _match_ytm_track(title: str, artist: str) -> dict[str, Any] | None:
    query = f"{title} {artist}".strip()
    if not query:
        return None
    try:
        results = _ytm.search(query, filter="songs", limit=1)
        if results:
            t = normalize_track(results[0])
            if t:
                return t
        results_vid = _ytm.search(query, filter="videos", limit=1)
        if results_vid:
            return normalize_track(results_vid[0])
    except Exception:
        pass
    return None


def import_playlist_from_url(url: str) -> dict[str, Any]:
    """Parse a public Spotify or YouTube/YTM playlist URL and return title + normalized tracks."""
    import json
    import re
    from urllib.parse import parse_qs, urlparse

    raw_url = url.strip()
    parsed = urlparse(raw_url)
    host = (parsed.netloc or "").lower()

    # 1. Spotify public playlist
    if "spotify.com" in host:
        m = re.search(r"/playlist/([a-zA-Z0-9]+)", parsed.path)
        if not m:
            raise ValueError("Invalid Spotify playlist URL. Make sure it contains /playlist/...")
        sp_id = m.group(1)
        resp = httpx.get(
            f"https://open.spotify.com/embed/playlist/{sp_id}",
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=15.0,
        )
        if resp.status_code != 200:
            raise ValueError("Could not fetch Spotify playlist. Ensure it is public.")
        next_match = re.search(
            r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', resp.text
        )
        if not next_match:
            raise ValueError("Could not parse Spotify playlist data. Ensure it is public.")
        data = json.loads(next_match.group(1))
        entity = data.get("props", {}).get("pageProps", {}).get("state", {}).get("data", {}).get("entity", {})
        pl_title = entity.get("name") or "Imported Spotify Playlist"
        raw_tracks = (entity.get("trackList") or [])[:100]
        if not raw_tracks:
            raise ValueError("No tracks found in this Spotify playlist.")

        pairs = [(t.get("title", ""), t.get("subtitle", "")) for t in raw_tracks]
        with ThreadPoolExecutor(max_workers=8) as pool:
            matched = list(pool.map(lambda p: _match_ytm_track(p[0], p[1]), pairs))
        tracks = [t for t in matched if t is not None]
        return {
            "title": pl_title,
            "description": "Imported from Spotify",
            "total_found": len(raw_tracks),
            "tracks": tracks,
        }

    # 2. YouTube / YouTube Music playlist
    qs = parse_qs(parsed.query)
    list_id = (qs.get("list") or [None])[0]
    if not list_id and raw_url.startswith(("PL", "OLAK", "RDCLAK", "VL")):
        list_id = raw_url
    if not list_id:
        raise ValueError("Please paste a valid Spotify or YouTube playlist URL.")

    clean_id = list_id[2:] if list_id.startswith("VL") else list_id
    try:
        yt_pl = _ytm.get_playlist(clean_id, limit=100)
        tracks = [t for r in yt_pl.get("tracks", []) if (t := normalize_track(r)) is not None]
        if tracks:
            return {
                "title": yt_pl.get("title") or "Imported YouTube Playlist",
                "description": yt_pl.get("description") or "Imported from YouTube",
                "total_found": len(tracks),
                "tracks": tracks,
            }
    except Exception:
        pass

    # Fallback: yt-dlp flat extraction for standard YouTube playlists
    ydl_opts = {"quiet": True, "no_warnings": True, "extract_flat": True, "playlistend": 100}
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(f"https://www.youtube.com/playlist?list={clean_id}", download=False)
    entries = info.get("entries") or []
    tracks = []
    for e in entries:
        vid = e.get("id")
        if not vid:
            continue
        tracks.append(
            {
                "video_id": vid,
                "title": e.get("title") or "Untitled",
                "artist": e.get("uploader") or e.get("channel") or "YouTube",
                "album": "",
                "duration": e.get("duration_string") or "",
                "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
            }
        )
    if not tracks:
        raise ValueError("No tracks found in this YouTube playlist.")
    return {
        "title": info.get("title") or "Imported YouTube Playlist",
        "description": "Imported from YouTube",
        "total_found": len(tracks),
        "tracks": tracks,
    }


def _pick_thumbnail(thumbnails: list[dict[str, Any]] | None) -> str:
    if not thumbnails:
        return ""
    return thumbnails[-1].get("url", "")


def _join_artists(artists: list[dict[str, Any]] | None) -> str:
    if not artists:
        return "Unknown Artist"
    names = [a.get("name", "") for a in artists if a.get("name")]
    return ", ".join(names) if names else "Unknown Artist"


def normalize_track(item: dict[str, Any]) -> dict[str, Any] | None:
    video_id = item.get("videoId")
    if not video_id:
        return None
    album_obj = item.get("album")
    album_name = album_obj.get("name", "") if isinstance(album_obj, dict) else (album_obj or "")
    return {
        "video_id": video_id,
        "title": item.get("title", "Untitled"),
        "artist": _join_artists(item.get("artists")),
        "album": album_name,
        "duration": item.get("duration") or item.get("length") or "",
        "thumbnail": _pick_thumbnail(item.get("thumbnails") or item.get("thumbnail")),
    }


def get_track(video_id: str) -> dict[str, Any] | None:
    """Resolve a shared YouTube video ID to normalized track metadata."""
    song = _ytm.get_song(video_id)
    details = song.get("videoDetails") or {}
    if details.get("videoId"):
        return {
            "video_id": details["videoId"],
            "title": details.get("title") or "Untitled",
            "artist": details.get("author") or "Unknown Artist",
            "album": "",
            "duration": str(int(details.get("lengthSeconds") or 0)),
            "thumbnail": _pick_thumbnail((details.get("thumbnail") or {}).get("thumbnails")),
        }
    return normalize_track(song)


def search_music(query: str, filter_type: str = "songs", limit: int = 25) -> dict[str, Any]:
    allowed = {"songs", "albums", "playlists", "artists"}
    f = filter_type if filter_type in allowed else "songs"
    raw = _ytm.search(query, filter=f, limit=limit)

    if f == "songs":
        items = [t for r in raw if (t := normalize_track(r)) is not None]
        return {"filter": f, "items": items}

    if f == "albums":
        items = []
        for r in raw:
            if not r.get("browseId"):
                continue
            items.append(
                {
                    "browse_id": r["browseId"],
                    "title": r.get("title", "Untitled Album"),
                    "artist": _join_artists(r.get("artists")),
                    "year": r.get("year", ""),
                    "thumbnail": _pick_thumbnail(r.get("thumbnails")),
                    "type": "album",
                }
            )
        return {"filter": f, "items": items}

    if f == "playlists":
        items = []
        for r in raw:
            if not r.get("browseId"):
                continue
            items.append(
                {
                    "browse_id": r["browseId"],
                    "title": r.get("title", "Untitled Playlist"),
                    "author": r.get("author", "YouTube Music"),
                    "item_count": r.get("itemCount", ""),
                    "thumbnail": _pick_thumbnail(r.get("thumbnails")),
                    "type": "playlist",
                }
            )
        return {"filter": f, "items": items}

    # artists
    items = []
    for r in raw:
        if not r.get("browseId"):
            continue
        items.append(
            {
                "browse_id": r["browseId"],
                "name": r.get("artist", r.get("title", "Artist")),
                "subscribers": r.get("subscribers", ""),
                "thumbnail": _pick_thumbnail(r.get("thumbnails")),
                "type": "artist",
            }
        )
    return {"filter": f, "items": items}


def get_discover() -> dict[str, Any]:
    now = time.time()
    if _DISCOVER_CACHE["data"] is not None and now < _DISCOVER_CACHE["expires_at"]:
        return _DISCOVER_CACHE["data"]

    shelves: list[dict[str, Any]] = []
    try:
        home = _ytm.get_home(limit=6)
        for shelf in home:
            title = shelf.get("title", "")
            contents = shelf.get("contents", [])
            parsed_items = []
            for item in contents:
                if item.get("videoId"):
                    t = normalize_track(item)
                    if t:
                        parsed_items.append({**t, "kind": "track"})
                elif item.get("browseId"):
                    parsed_items.append(
                        {
                            "browse_id": item["browseId"],
                            "title": item.get("title", ""),
                            "subtitle": item.get("description")
                            or _join_artists(item.get("artists"))
                            or "",
                            "thumbnail": _pick_thumbnail(item.get("thumbnails")),
                            "kind": "album" if str(item["browseId"]).startswith("MPRE") else "playlist",
                        }
                    )
            if title and parsed_items:
                shelves.append({"title": title, "items": parsed_items})
    except Exception:
        shelves = []

    if not shelves:
        try:
            charts = _ytm.get_charts()
            for key, label in (("songs", "Top Songs"), ("videos", "Trending"), ("artists", "Top Artists")):
                entries = (charts.get(key) or {}).get("items", [])
                parsed_items = []
                for item in entries[:12]:
                    if item.get("videoId"):
                        t = normalize_track(item)
                        if t:
                            parsed_items.append({**t, "kind": "track"})
                    elif item.get("browseId"):
                        parsed_items.append(
                            {
                                "browse_id": item["browseId"],
                                "title": item.get("title", ""),
                                "subtitle": _join_artists(item.get("artists")),
                                "thumbnail": _pick_thumbnail(item.get("thumbnails")),
                                "kind": "playlist",
                            }
                        )
                if parsed_items:
                    shelves.append({"title": label, "items": parsed_items})
        except Exception:
            pass

    moods: list[dict[str, Any]] = []
    try:
        mood_cats = _ytm.get_mood_categories()
        # Prefer actual moods ("Moods & moments") over regional alphabetical genres
        preferred_keys = [k for k in mood_cats.keys() if "mood" in k.lower()] or list(mood_cats.keys())
        for cat_name in preferred_keys:
            for entry in mood_cats[cat_name][:12]:
                moods.append(
                    {
                        "category": cat_name,
                        "title": entry.get("title", ""),
                        "params": entry.get("params", ""),
                    }
                )
            if len(moods) >= 12:
                break
    except Exception:
        moods = []

    result = {"shelves": shelves, "moods": moods[:16]}
    _DISCOVER_CACHE["data"] = result
    _DISCOVER_CACHE["expires_at"] = now + _DISCOVER_TTL_SECONDS
    return result


def get_mood_playlists(params: str) -> list[dict[str, Any]]:
    raw = _ytm.get_mood_playlists(params)
    return [
        {
            "browse_id": r["browseId"],
            "title": r.get("title", ""),
            "subtitle": r.get("description", ""),
            "thumbnail": _pick_thumbnail(r.get("thumbnails")),
            "kind": "playlist",
        }
        for r in raw
        if r.get("browseId")
    ]


def get_ytm_playlist(browse_id: str) -> dict[str, Any]:
    clean_id = browse_id[2:] if browse_id.startswith("VL") else browse_id
    data = _ytm.get_playlist(clean_id, limit=100)
    tracks = [t for r in data.get("tracks", []) if (t := normalize_track(r)) is not None]
    return {
        "browse_id": browse_id,
        "title": data.get("title", "Playlist"),
        "description": data.get("description") or "",
        "author": (data.get("author") or {}).get("name", "YouTube Music")
        if isinstance(data.get("author"), dict)
        else "YouTube Music",
        "thumbnail": _pick_thumbnail(data.get("thumbnails")),
        "tracks": tracks,
    }


def get_ytm_album(browse_id: str) -> dict[str, Any]:
    data = _ytm.get_album(browse_id)
    album_title = data.get("title", "Album")
    thumb = _pick_thumbnail(data.get("thumbnails"))
    tracks = []
    for r in data.get("tracks", []):
        t = normalize_track(r)
        if t:
            if not t["album"]:
                t["album"] = album_title
            if not t["thumbnail"]:
                t["thumbnail"] = thumb
            tracks.append(t)
    return {
        "browse_id": browse_id,
        "title": album_title,
        "description": f"{_join_artists(data.get('artists'))} · {data.get('year', '')}".strip(" ·"),
        "author": _join_artists(data.get("artists")),
        "thumbnail": thumb,
        "tracks": tracks,
    }


def get_radio(
    video_id: str,
    limit: int = 25,
    taste_seeds: list[str] | None = None,
) -> dict[str, Any]:
    """Build a Song Radio queue influenced by the current track and user's liked/recent taste."""
    now = time.time()
    cached = _RADIO_CACHE.get(video_id)
    if cached and now < cached["expires_at"]:
        return cached["data"]

    seed_id = next((s for s in (taste_seeds or []) if s and s != video_id), None)

    def _fetch_watch(vid: str, lim: int):
        return _ytm.get_watch_playlist(videoId=vid, radio=True, limit=lim)

    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_main = pool.submit(_fetch_watch, video_id, limit)
        fut_seed = pool.submit(_fetch_watch, seed_id, 8) if seed_id else None
        watch = fut_main.result()
        seed_watch = None
        if fut_seed is not None:
            try:
                seed_watch = fut_seed.result()
            except Exception:
                seed_watch = None

    primary_tracks = [
        t for r in watch.get("tracks", []) if (t := normalize_track(r)) is not None and t["video_id"] != video_id
    ]

    taste_tracks: list[dict[str, Any]] = []
    if seed_watch:
        seen_ids = {video_id, *(t["video_id"] for t in primary_tracks)}
        for r in seed_watch.get("tracks", []):
            t = normalize_track(r)
            if t and t["video_id"] not in seen_ids:
                seen_ids.add(t["video_id"])
                taste_tracks.append(t)
                if len(taste_tracks) >= 5:
                    break

    blended: list[dict[str, Any]] = []
    t_idx = 0
    for i, track in enumerate(primary_tracks):
        blended.append(track)
        if (i + 1) % 3 == 0 and t_idx < len(taste_tracks):
            blended.append(taste_tracks[t_idx])
            t_idx += 1

    result = {
        "video_id": video_id,
        "lyrics_id": watch.get("lyrics"),
        "tracks": blended[:limit],
    }
    _RADIO_CACHE[video_id] = {"data": result, "expires_at": now + _RADIO_TTL_SECONDS}
    return result


def get_artist_mix(artist_name: str, limit: int = 25) -> dict[str, Any]:
    """Build a Spotify-style Artist Radio / Mix seeded from the artist's top songs."""
    key = artist_name.strip().lower()
    now = time.time()
    cached = _ARTIST_MIX_CACHE.get(key)
    if cached and now < cached["expires_at"]:
        return cached["data"]

    songs_raw = _ytm.search(artist_name, filter="songs", limit=8)
    seed_tracks = [t for r in songs_raw if (t := normalize_track(r)) is not None]

    radio_tracks: list[dict[str, Any]] = []
    if seed_tracks:
        try:
            watch = _ytm.get_watch_playlist(videoId=seed_tracks[0]["video_id"], radio=True, limit=limit)
            radio_tracks = [t for r in watch.get("tracks", []) if (t := normalize_track(r)) is not None]
        except Exception:
            radio_tracks = []

    seen: set[str] = set()
    merged: list[dict[str, Any]] = []
    for t in [*seed_tracks[:4], *radio_tracks]:
        if t["video_id"] not in seen:
            seen.add(t["video_id"])
            merged.append(t)
            if len(merged) >= limit:
                break

    thumb = seed_tracks[0]["thumbnail"] if seed_tracks else ""
    result = {
        "title": f"{artist_name} Mix",
        "description": f"Songs by {artist_name} and similar artists",
        "author": "Minusic Radio",
        "thumbnail": thumb,
        "tracks": merged,
    }
    _ARTIST_MIX_CACHE[key] = {"data": result, "expires_at": now + _ARTIST_MIX_TTL_SECONDS}
    return result


def get_artist_profile(browse_id: str = "", artist_name: str = "") -> dict[str, Any]:
    """Fetch a Spotify-style artist profile (banner, stats, top songs, discography, related artists, bio)."""
    clean_id = browse_id.strip()
    clean_name = artist_name.strip()
    cache_key = (clean_id or clean_name).lower()
    if not cache_key:
        raise ValueError("Artist browse_id or name is required")

    now = time.time()
    cached = _ARTIST_PROFILE_CACHE.get(cache_key)
    if cached and now < cached["expires_at"]:
        return cached["data"]

    resolved_id = clean_id
    if not resolved_id:
        found = _ytm.search(clean_name, filter="artists", limit=3)
        for item in found:
            if item.get("browseId"):
                resolved_id = item["browseId"]
                break
    if not resolved_id:
        raise ValueError(f"Artist not found: {clean_name}")

    data = _ytm.get_artist(resolved_id)
    thumbs = data.get("thumbnails") or []
    banner = thumbs[-1].get("url", "") if thumbs else ""
    avatar = thumbs[0].get("url", "") if thumbs else ""

    songs_section = data.get("songs") or {}
    top_songs = [t for r in songs_section.get("results", []) if (t := normalize_track(r)) is not None]
    if len(top_songs) < 8 and songs_section.get("browseId"):
        try:
            pl = _ytm.get_playlist(songs_section["browseId"], limit=10)
            expanded = [t for r in pl.get("tracks", []) if (t := normalize_track(r)) is not None]
            if expanded:
                seen_ids = set()
                merged_songs = []
                for t in [*top_songs, *expanded]:
                    if t["video_id"] not in seen_ids:
                        seen_ids.add(t["video_id"])
                        merged_songs.append(t)
                top_songs = merged_songs[:10]
        except Exception:
            pass

    albums = []
    for a in (data.get("albums") or {}).get("results", []):
        if not a.get("browseId"):
            continue
        albums.append(
            {
                "browse_id": a["browseId"],
                "title": a.get("title", "Album"),
                "year": str(a.get("year") or ""),
                "thumbnail": _pick_thumbnail(a.get("thumbnails")),
                "type": "Album",
            }
        )

    singles = []
    for s in (data.get("singles") or {}).get("results", []):
        if not s.get("browseId"):
            continue
        singles.append(
            {
                "browse_id": s["browseId"],
                "title": s.get("title", "Single"),
                "year": str(s.get("year") or ""),
                "thumbnail": _pick_thumbnail(s.get("thumbnails")),
                "type": s.get("type") or "Single",
            }
        )

    related_artists = []
    for rel in (data.get("related") or {}).get("results", []):
        if not rel.get("browseId"):
            continue
        related_artists.append(
            {
                "browse_id": rel["browseId"],
                "name": rel.get("title") or rel.get("artist") or "Artist",
                "subscribers": rel.get("subscribers") or "",
                "thumbnail": _pick_thumbnail(rel.get("thumbnails")),
            }
        )

    result = {
        "browse_id": data.get("channelId") or resolved_id,
        "name": data.get("name") or clean_name or "Artist",
        "description": data.get("description") or "",
        "subscribers": data.get("subscribers") or "",
        "monthly_listeners": data.get("monthlyListeners") or "",
        "views": data.get("views") or "",
        "banner": banner,
        "avatar": avatar or banner,
        "top_songs": top_songs,
        "albums": albums,
        "singles": singles,
        "related_artists": related_artists,
    }
    _ARTIST_PROFILE_CACHE[cache_key] = {"data": result, "expires_at": now + _ARTIST_PROFILE_TTL_SECONDS}
    if result["browse_id"]:
        _ARTIST_PROFILE_CACHE[result["browse_id"].lower()] = {
            "data": result,
            "expires_at": now + _ARTIST_PROFILE_TTL_SECONDS,
        }
    return result


def get_lyrics(browse_id: str) -> dict[str, Any]:
    data = _ytm.get_lyrics(browse_id)
    return {
        "lyrics": data.get("lyrics", ""),
        "source": data.get("source", ""),
    }


def _parse_lrc(lrc_text: str) -> list[dict[str, Any]]:
    import re

    lines: list[dict[str, Any]] = []
    pattern = re.compile(r"\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)")
    for raw in lrc_text.splitlines():
        m = pattern.match(raw.strip())
        if not m:
            continue
        mins = int(m.group(1))
        secs = float(m.group(2))
        text = m.group(3).strip()
        if text:
            lines.append({"time": round(mins * 60 + secs, 2), "text": text})
    return lines


def find_lyrics_fallback(title: str, artist: str) -> dict[str, Any]:
    """Fallback to lrclib.net when YouTube Music has no lyrics for a video/track."""
    try:
        resp = httpx.get(
            "https://lrclib.net/api/get",
            params={"track_name": title, "artist_name": artist},
            timeout=8.0,
        )
        if resp.status_code == 200:
            data = resp.json()
            synced_raw = data.get("syncedLyrics") or ""
            synced = _parse_lrc(synced_raw) if synced_raw else []
            text = data.get("plainLyrics") or ""
            if not text and synced:
                text = "\n".join(line["text"] for line in synced)
            if text or synced:
                return {"lyrics": text.strip(), "synced": synced, "source": "lrclib.net"}
    except Exception:
        pass
    return {"lyrics": "", "synced": [], "source": ""}


def _get_cookies_file() -> str | None:
    """Decode optional MINUSIC_YT_COOKIES_B64 env var to a local cookies.txt for cloud IPs."""
    b64 = os.getenv("MINUSIC_YT_COOKIES_B64", "").strip()
    if not b64:
        return None
    cookie_path = Path(__file__).resolve().parent.parent / "data" / "yt_cookies.txt"
    try:
        cookie_bytes = base64.b64decode(b64, validate=True)
    except Exception as exc:
        raise ValueError("MINUSIC_YT_COOKIES_B64 must contain valid base64 data") from exc
    if not cookie_bytes.startswith(b"# Netscape HTTP Cookie File"):
        raise ValueError("MINUSIC_YT_COOKIES_B64 must decode to a Netscape cookie file")

    # backend/data is a persistent Docker volume, so refreshing the container does
    # not remove the previous cookie file. Keep it synchronized with the current
    # environment value instead of only creating it once.
    if not cookie_path.exists() or cookie_path.read_bytes() != cookie_bytes:
        cookie_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = cookie_path.with_suffix(".tmp")
        tmp_path.write_bytes(cookie_bytes)
        tmp_path.replace(cookie_path)
    return str(cookie_path)


def resolve_audio_stream(video_id: str, blocking: bool = True) -> dict[str, Any] | None:
    """Resolve a direct audio-only stream URL via yt-dlp with an in-memory TTL cache."""
    now = time.time()
    cached = _STREAM_CACHE.get(video_id)
    if cached and now < cached["expires_at"]:
        return cached

    # Deduplicate concurrent extractions for the same video_id
    with _IN_FLIGHT_LOCK:
        existing_ev = _IN_FLIGHT_EVENTS.get(video_id)
        if existing_ev is None:
            my_ev = threading.Event()
            _IN_FLIGHT_EVENTS[video_id] = my_ev
            is_owner = True
        else:
            my_ev = existing_ev
            is_owner = False

    if not is_owner:
        if not blocking:
            return None
        my_ev.wait(timeout=15.0)
        cached = _STREAM_CACHE.get(video_id)
        if cached and time.time() < cached["expires_at"]:
            return cached
        # Fall through to own extraction if the previous attempt failed

    acquired = _STREAM_LOCK.acquire(blocking=blocking)
    if not acquired:
        if is_owner:
            with _IN_FLIGHT_LOCK:
                _IN_FLIGHT_EVENTS.pop(video_id, None)
            my_ev.set()
        return None
    try:
        now = time.time()
        cached = _STREAM_CACHE.get(video_id)
        if cached and now < cached["expires_at"]:
            return cached

        ydl_opts: dict[str, Any] = {
            "format": "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best",
            "quiet": True,
            "no_warnings": True,
            "noplaylist": True,
            "extract_flat": False,
            "socket_timeout": 8,
            "retries": 1,
            "js_runtimes": {"deno": {}, "node": {}},
        }
        pot_url = os.getenv("MINUSIC_POT_URL", "").strip()
        if pot_url:
            ydl_opts["extractor_args"] = {
                "youtubepot-bgutilhttp": {"base_url": [pot_url]},
            }
        cookie_file = _get_cookies_file()
        if cookie_file:
            ydl_opts["cookiefile"] = cookie_file
            # yt-dlp[default] bundles yt-dlp-ejs locally, avoiding slow GitHub fetches
        url = f"https://www.youtube.com/watch?v={video_id}"
        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=False)
        except Exception as first_exc:
            if not cookie_file and "confirm you" in str(first_exc).lower():
                existing_args = dict(ydl_opts.get("extractor_args") or {})
                existing_args["youtube"] = {"player_client": ["tv_embedded", "android_vr"]}
                fallback_opts = {**ydl_opts, "extractor_args": existing_args}
                with yt_dlp.YoutubeDL(fallback_opts) as ydl:
                    info = ydl.extract_info(url, download=False)
            else:
                raise

        stream_url = info.get("url")
        if not stream_url:
            raise RuntimeError("No audio stream URL returned by yt-dlp")

        ext = info.get("ext", "webm")
        mime_map = {
            "m4a": "audio/mp4",
            "mp4": "audio/mp4",
            "webm": "audio/webm",
            "opus": "audio/ogg",
            "ogg": "audio/ogg",
        }
        entry = {
            "url": stream_url,
            "mime_type": mime_map.get(ext, "audio/webm"),
            "http_headers": info.get("http_headers") or {},
            "expires_at": now + _STREAM_TTL_SECONDS,
        }
        _STREAM_CACHE[video_id] = entry
        return entry
    finally:
        _STREAM_LOCK.release()
        if is_owner:
            with _IN_FLIGHT_LOCK:
                _IN_FLIGHT_EVENTS.pop(video_id, None)
            my_ev.set()


def get_artist_thumbnail(artist_name: str) -> str:
    """Return a cached real artist photo URL from YouTube Music."""
    key = artist_name.strip().lower()
    if not key:
        return ""
    now = time.time()
    cached_profile = _ARTIST_PROFILE_CACHE.get(key)
    if cached_profile and now < cached_profile["expires_at"]:
        return cached_profile["data"].get("avatar", "") or ""
    cached = _ARTIST_THUMB_CACHE.get(key)
    if cached and now < cached["expires_at"]:
        return cached["url"]
    url = ""
    try:
        found = _ytm.search(artist_name.strip(), filter="artists", limit=1)
        if found:
            url = _pick_thumbnail(found[0].get("thumbnails"))
    except Exception:
        url = ""
    _ARTIST_THUMB_CACHE[key] = {"url": url, "expires_at": now + _ARTIST_THUMB_TTL_SECONDS}
    return url
