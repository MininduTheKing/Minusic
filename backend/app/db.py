"""SQLite + optional Turso (libSQL HTTP) persistence for Minusic multi-user personal libraries."""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import os
from pathlib import Path
import sqlite3
from typing import Any
import uuid

import httpx

DB_PATH = Path(os.getenv("MINUSIC_DB_PATH", Path(__file__).resolve().parent.parent / "data" / "minusic.db"))

AVATAR_COLORS = ["#8FB59E", "#6B98A0", "#CBB27A", "#A6C7B3", "#C98A82"]


def _turso_config() -> tuple[str, str] | None:
    url = os.getenv("MINUSIC_TURSO_URL", "").strip()
    token = os.getenv("MINUSIC_TURSO_TOKEN", "").strip()
    if not url or not token:
        return None
    if url.startswith("libsql://"):
        url = "https://" + url[len("libsql://") :]
    return url.rstrip("/") + "/v2/pipeline", token


def _encode_arg(val: Any) -> dict[str, Any]:
    if val is None:
        return {"type": "null"}
    if isinstance(val, bool):
        return {"type": "integer", "value": str(int(val))}
    if isinstance(val, int):
        return {"type": "integer", "value": str(val)}
    if isinstance(val, float):
        return {"type": "float", "value": val}
    return {"type": "text", "value": str(val)}


def _decode_cell(cell: dict[str, Any]) -> Any:
    t = cell.get("type")
    if t == "null":
        return None
    val = cell.get("value")
    if t == "integer" and val is not None:
        return int(val)
    if t == "float" and val is not None:
        return float(val)
    return val


class _TursoCursor:
    def __init__(self, rows: list[dict[str, Any]], rowcount: int = 0) -> None:
        self._rows = rows
        self.rowcount = rowcount

    def fetchone(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[dict[str, Any]]:
        return self._rows


class _TursoConnection:
    """Minimal sqlite3-compatible wrapper over Turso's /v2/pipeline HTTP API."""

    def __init__(self, pipeline_url: str, token: str) -> None:
        self._url = pipeline_url
        self._client = httpx.Client(
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            timeout=15.0,
        )

    def _run_batch(self, stmts: list[tuple[str, tuple[Any, ...]]]) -> list[_TursoCursor]:
        requests: list[dict[str, Any]] = [
            {
                "type": "execute",
                "stmt": {"sql": sql, "args": [_encode_arg(a) for a in params]},
            }
            for sql, params in stmts
        ]
        requests.append({"type": "close"})
        resp = self._client.post(self._url, json={"requests": requests})
        resp.raise_for_status()
        data = resp.json()
        cursors: list[_TursoCursor] = []
        for item in data.get("results", []):
            if item.get("type") == "error":
                raise RuntimeError(item.get("error", {}).get("message", "Turso query error"))
            exec_res = (item.get("response") or {}).get("result")
            if not exec_res:
                continue
            cols = [c["name"] for c in exec_res.get("cols", [])]
            parsed_rows = [
                {cols[i]: _decode_cell(cell) for i, cell in enumerate(row)}
                for row in exec_res.get("rows", [])
            ]
            cursors.append(_TursoCursor(parsed_rows, int(exec_res.get("affected_row_count", 0))))
        return cursors

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> _TursoCursor:
        return self._run_batch([(sql, params)])[0]

    def executescript(self, script: str) -> None:
        stmts = [(s.strip(), ()) for s in script.split(";") if s.strip()]
        if stmts:
            self._run_batch(stmts)

    def commit(self) -> None:
        pass

    def close(self) -> None:
        self._client.close()


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def get_conn():
    turso = _turso_config()
    if turso:
        conn = _TursoConnection(turso[0], turso[1])
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()
        return

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def _column_exists(conn: sqlite3.Connection, table: str, column: str) -> bool:
    cols = [r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()]
    return column in cols


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                avatar_color TEXT NOT NULL,
                email TEXT DEFAULT '',
                google_sub TEXT DEFAULT '',
                avatar_url TEXT DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS playlists (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL DEFAULT 'default',
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS playlist_tracks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                playlist_id TEXT NOT NULL,
                video_id TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT DEFAULT '',
                duration TEXT DEFAULT '',
                thumbnail TEXT DEFAULT '',
                position INTEGER NOT NULL,
                added_at TEXT NOT NULL,
                FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
                UNIQUE(playlist_id, video_id)
            );

            CREATE TABLE IF NOT EXISTS play_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL DEFAULT 'default',
                video_id TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT DEFAULT '',
                duration TEXT DEFAULT '',
                thumbnail TEXT DEFAULT '',
                played_at TEXT NOT NULL
            );
            """
        )

        # Migrate liked_songs to composite (user_id, video_id) primary key if needed
        likes_exists = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='liked_songs'"
        ).fetchone()
        if not likes_exists:
            conn.execute(
                """
                CREATE TABLE liked_songs (
                    user_id TEXT NOT NULL DEFAULT 'default',
                    video_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    artist TEXT NOT NULL,
                    album TEXT DEFAULT '',
                    duration TEXT DEFAULT '',
                    thumbnail TEXT DEFAULT '',
                    liked_at TEXT NOT NULL,
                    PRIMARY KEY (user_id, video_id)
                )
                """
            )
        elif not _column_exists(conn, "liked_songs", "user_id"):
            conn.executescript(
                """
                ALTER TABLE liked_songs RENAME TO liked_songs_old;
                CREATE TABLE liked_songs (
                    user_id TEXT NOT NULL DEFAULT 'default',
                    video_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    artist TEXT NOT NULL,
                    album TEXT DEFAULT '',
                    duration TEXT DEFAULT '',
                    thumbnail TEXT DEFAULT '',
                    liked_at TEXT NOT NULL,
                    PRIMARY KEY (user_id, video_id)
                );
                INSERT INTO liked_songs (user_id, video_id, title, artist, album, duration, thumbnail, liked_at)
                SELECT 'default', video_id, title, artist, album, duration, thumbnail, liked_at FROM liked_songs_old;
                DROP TABLE liked_songs_old;
                """
            )

        # Migrate favorite_artists to composite (user_id, name) primary key if needed
        fav_exists = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='favorite_artists'"
        ).fetchone()
        if not fav_exists:
            conn.execute(
                """
                CREATE TABLE favorite_artists (
                    user_id TEXT NOT NULL DEFAULT 'default',
                    name TEXT NOT NULL,
                    thumbnail TEXT DEFAULT '',
                    added_at TEXT NOT NULL,
                    PRIMARY KEY (user_id, name)
                )
                """
            )
        elif not _column_exists(conn, "favorite_artists", "user_id"):
            conn.executescript(
                """
                ALTER TABLE favorite_artists RENAME TO favorite_artists_old;
                CREATE TABLE favorite_artists (
                    user_id TEXT NOT NULL DEFAULT 'default',
                    name TEXT NOT NULL,
                    thumbnail TEXT DEFAULT '',
                    added_at TEXT NOT NULL,
                    PRIMARY KEY (user_id, name)
                );
                INSERT INTO favorite_artists (user_id, name, thumbnail, added_at)
                SELECT 'default', name, thumbnail, added_at FROM favorite_artists_old;
                DROP TABLE favorite_artists_old;
                """
            )

        # Add user_id / google columns if upgrading from earlier schema
        if not _column_exists(conn, "playlists", "user_id"):
            conn.execute("ALTER TABLE playlists ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default'")
        if not _column_exists(conn, "play_history", "user_id"):
            conn.execute("ALTER TABLE play_history ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default'")
        if not _column_exists(conn, "users", "email"):
            conn.execute("ALTER TABLE users ADD COLUMN email TEXT DEFAULT ''")
        if not _column_exists(conn, "users", "google_sub"):
            conn.execute("ALTER TABLE users ADD COLUMN google_sub TEXT DEFAULT ''")
        if not _column_exists(conn, "users", "avatar_url"):
            conn.execute("ALTER TABLE users ADD COLUMN avatar_url TEXT DEFAULT ''")


# --- Users ---


def count_users() -> int:
    with get_conn() as conn:
        row = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()
        return int(row["cnt"] if row else 0)


def create_user(username: str, display_name: str, password_hash: str) -> dict[str, Any]:
    clean_user = username.strip().lower()
    clean_display = display_name.strip() or clean_user
    uid = str(uuid.uuid4())[:10]
    now = _now_iso()
    color = AVATAR_COLORS[sum(ord(c) for c in clean_user) % len(AVATAR_COLORS)]

    with get_conn() as conn:
        cnt_row = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()
        is_first = int(cnt_row["cnt"] if cnt_row else 0) == 0
        conn.execute(
            """
            INSERT INTO users (id, username, display_name, password_hash, avatar_color, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (uid, clean_user, clean_display, password_hash, color, now),
        )
        # Claim any pre-account library data for the very first registered user
        if is_first:
            for tbl in ("liked_songs", "playlists", "play_history", "favorite_artists"):
                conn.execute(f"UPDATE {tbl} SET user_id = ? WHERE user_id = 'default'", (uid,))

    return {
        "id": uid,
        "username": clean_user,
        "display_name": clean_display,
        "avatar_color": color,
        "created_at": now,
    }


def get_user_by_username(username: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id, username, display_name, password_hash, avatar_color, created_at FROM users WHERE username = ?",
            (username.strip().lower(),),
        ).fetchone()
        return dict(row) if row else None


def get_user_by_id(user_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id, username, display_name, password_hash, avatar_color, email, avatar_url, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        if not row:
            return None
        d = dict(row)
        has_pw = bool(d.pop("password_hash", ""))
        return {**d, "has_password": has_pw}


def update_user_password(user_id: str, new_password_hash: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (new_password_hash, user_id),
        )
        return cur.rowcount > 0


def update_user_profile(
    user_id: str, display_name: str | None = None, username: str | None = None
) -> dict[str, Any] | None:
    with get_conn() as conn:
        if username is not None:
            clean_user = username.strip().lower()
            existing = conn.execute(
                "SELECT id FROM users WHERE username = ? AND id != ?",
                (clean_user, user_id),
            ).fetchone()
            if existing:
                raise ValueError("That username is already taken.")
            conn.execute("UPDATE users SET username = ? WHERE id = ?", (clean_user, user_id))
        if display_name is not None and display_name.strip():
            conn.execute(
                "UPDATE users SET display_name = ? WHERE id = ?",
                (display_name.strip(), user_id),
            )
    return get_user_by_id(user_id)


def get_user_password_hash(user_id: str) -> str:
    with get_conn() as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user_id,)).fetchone()
        return row["password_hash"] if row else ""


def get_or_create_google_user(
    google_sub: str, email: str, display_name: str, avatar_url: str = ""
) -> dict[str, Any]:
    clean_email = email.strip().lower()
    with get_conn() as conn:
        existing = conn.execute(
            "SELECT id, username, display_name, avatar_color, email, avatar_url, created_at FROM users WHERE google_sub = ? OR (email != '' AND email = ?)",
            (google_sub, clean_email),
        ).fetchone()
        if existing:
            conn.execute(
                "UPDATE users SET google_sub = ?, email = ?, avatar_url = CASE WHEN ? != '' THEN ? ELSE avatar_url END WHERE id = ?",
                (google_sub, clean_email, avatar_url, avatar_url, existing["id"]),
            )
            return get_user_by_id(existing["id"]) or dict(existing)

        base_username = (clean_email.split("@")[0] if "@" in clean_email else "user").replace(" ", "")
        candidate = base_username or "user"
        suffix = 1
        while conn.execute("SELECT 1 FROM users WHERE username = ?", (candidate,)).fetchone():
            suffix += 1
            candidate = f"{base_username}{suffix}"

        uid = str(uuid.uuid4())[:10]
        now = _now_iso()
        color = AVATAR_COLORS[sum(ord(c) for c in candidate) % len(AVATAR_COLORS)]
        cnt_row = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()
        is_first = int(cnt_row["cnt"] if cnt_row else 0) == 0
        conn.execute(
            """
            INSERT INTO users (id, username, display_name, password_hash, avatar_color, email, google_sub, avatar_url, created_at)
            VALUES (?, ?, ?, '', ?, ?, ?, ?, ?)
            """,
            (uid, candidate, display_name.strip() or candidate, color, clean_email, google_sub, avatar_url, now),
        )
        if is_first:
            for tbl in ("liked_songs", "playlists", "play_history", "favorite_artists"):
                conn.execute(f"UPDATE {tbl} SET user_id = ? WHERE user_id = 'default'", (uid,))

        return {
            "id": uid,
            "username": candidate,
            "display_name": display_name.strip() or candidate,
            "avatar_color": color,
            "email": clean_email,
            "avatar_url": avatar_url,
            "has_password": False,
            "created_at": now,
        }


# --- Likes ---


def list_likes(user_id: str = "default") -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT video_id, title, artist, album, duration, thumbnail, liked_at
            FROM liked_songs
            WHERE user_id = ?
            ORDER BY liked_at DESC
            """,
            (user_id,),
        ).fetchall()
        return [dict(r) for r in rows]


def add_like(track: dict[str, Any], user_id: str = "default") -> dict[str, Any]:
    now = _now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO liked_songs (user_id, video_id, title, artist, album, duration, thumbnail, liked_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, video_id) DO UPDATE SET
                title=excluded.title,
                artist=excluded.artist,
                album=excluded.album,
                duration=excluded.duration,
                thumbnail=excluded.thumbnail,
                liked_at=excluded.liked_at
            """,
            (
                user_id,
                track["video_id"],
                track["title"],
                track["artist"],
                track.get("album", ""),
                track.get("duration", ""),
                track.get("thumbnail", ""),
                now,
            ),
        )
    return {**track, "liked_at": now}


def remove_like(video_id: str, user_id: str = "default") -> bool:
    with get_conn() as conn:
        cur = conn.execute(
            "DELETE FROM liked_songs WHERE user_id = ? AND video_id = ?", (user_id, video_id)
        )
        return cur.rowcount > 0


# --- Playlists ---


def list_playlists(user_id: str = "default") -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT p.id, p.name, p.description, p.created_at, COUNT(pt.id) AS track_count
            FROM playlists p
            LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
            WHERE p.user_id = ?
            GROUP BY p.id
            ORDER BY p.created_at DESC
            """,
            (user_id,),
        ).fetchall()
        return [dict(r) for r in rows]


def create_playlist(name: str, description: str = "", user_id: str = "default") -> dict[str, Any]:
    pid = str(uuid.uuid4())[:8]
    now = _now_iso()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO playlists (id, user_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)",
            (pid, user_id, name.strip(), description.strip(), now),
        )
    return {
        "id": pid,
        "name": name.strip(),
        "description": description.strip(),
        "created_at": now,
        "track_count": 0,
    }


def get_playlist(playlist_id: str, user_id: str = "default") -> dict[str, Any] | None:
    with get_conn() as conn:
        pl = conn.execute(
            "SELECT id, name, description, created_at FROM playlists WHERE id = ? AND user_id = ?",
            (playlist_id, user_id),
        ).fetchone()
        if not pl:
            return None
        tracks = conn.execute(
            """
            SELECT video_id, title, artist, album, duration, thumbnail, position, added_at
            FROM playlist_tracks
            WHERE playlist_id = ?
            ORDER BY position ASC, id ASC
            """,
            (playlist_id,),
        ).fetchall()
        return {**dict(pl), "tracks": [dict(t) for t in tracks]}


def delete_playlist(playlist_id: str, user_id: str = "default") -> bool:
    with get_conn() as conn:
        cur = conn.execute(
            "DELETE FROM playlists WHERE id = ? AND user_id = ?", (playlist_id, user_id)
        )
        return cur.rowcount > 0


def add_track_to_playlist(playlist_id: str, track: dict[str, Any], user_id: str = "default") -> bool:
    now = _now_iso()
    with get_conn() as conn:
        pl = conn.execute(
            "SELECT id FROM playlists WHERE id = ? AND user_id = ?", (playlist_id, user_id)
        ).fetchone()
        if not pl:
            return False
        max_pos_row = conn.execute(
            "SELECT COALESCE(MAX(position), 0) AS m FROM playlist_tracks WHERE playlist_id = ?",
            (playlist_id,),
        ).fetchone()
        max_pos = max_pos_row["m"] if max_pos_row else 0
        conn.execute(
            """
            INSERT INTO playlist_tracks (playlist_id, video_id, title, artist, album, duration, thumbnail, position, added_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(playlist_id, video_id) DO NOTHING
            """,
            (
                playlist_id,
                track["video_id"],
                track["title"],
                track["artist"],
                track.get("album", ""),
                track.get("duration", ""),
                track.get("thumbnail", ""),
                max_pos + 1,
                now,
            ),
        )
        return True


def remove_track_from_playlist(playlist_id: str, video_id: str, user_id: str = "default") -> bool:
    with get_conn() as conn:
        pl = conn.execute(
            "SELECT id FROM playlists WHERE id = ? AND user_id = ?", (playlist_id, user_id)
        ).fetchone()
        if not pl:
            return False
        cur = conn.execute(
            "DELETE FROM playlist_tracks WHERE playlist_id = ? AND video_id = ?", (playlist_id, video_id)
        )
        return cur.rowcount > 0


# --- Play History ---


def record_history(track: dict[str, Any], user_id: str = "default") -> None:
    now = _now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO play_history (user_id, video_id, title, artist, album, duration, thumbnail, played_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                track["video_id"],
                track["title"],
                track["artist"],
                track.get("album", ""),
                track.get("duration", ""),
                track.get("thumbnail", ""),
                now,
            ),
        )


def get_recent_history(limit: int = 12, user_id: str = "default") -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT video_id, title, artist, album, duration, thumbnail, MAX(played_at) AS played_at
            FROM play_history
            WHERE user_id = ?
            GROUP BY video_id
            ORDER BY played_at DESC
            LIMIT ?
            """,
            (user_id, limit),
        ).fetchall()
        return [dict(r) for r in rows]


# --- Favorite & Top Artists ---


def add_favorite_artist(name: str, thumbnail: str = "", user_id: str = "default") -> dict[str, Any]:
    clean = name.strip()
    now = _now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO favorite_artists (user_id, name, thumbnail, added_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, name) DO UPDATE SET
                thumbnail=CASE WHEN excluded.thumbnail != '' THEN excluded.thumbnail ELSE favorite_artists.thumbnail END,
                added_at=excluded.added_at
            """,
            (user_id, clean, thumbnail, now),
        )
    return {"name": clean, "thumbnail": thumbnail, "added_at": now, "is_favorite": True}


def remove_favorite_artist(name: str, user_id: str = "default") -> bool:
    with get_conn() as conn:
        cur = conn.execute(
            "DELETE FROM favorite_artists WHERE user_id = ? AND LOWER(name) = LOWER(?)",
            (user_id, name.strip()),
        )
        return cur.rowcount > 0


def get_top_artists(limit: int = 8, user_id: str = "default") -> list[dict[str, Any]]:
    """Combine explicit favorite artists with top artists inferred from user's likes & play history."""
    with get_conn() as conn:
        favs = conn.execute(
            "SELECT name, thumbnail FROM favorite_artists WHERE user_id = ? ORDER BY added_at DESC",
            (user_id,),
        ).fetchall()
        result: list[dict[str, Any]] = []
        seen: set[str] = set()
        for r in favs:
            key = r["name"].lower()
            if key not in seen:
                seen.add(key)
                result.append({"name": r["name"], "thumbnail": r["thumbnail"] or "", "is_favorite": True})

        if len(result) < limit:
            inferred = conn.execute(
                """
                SELECT artist AS name, MAX(thumbnail) AS thumbnail,
                       COUNT(*) AS plays, MAX(ts) AS last_ts
                FROM (
                    SELECT artist, thumbnail, liked_at AS ts FROM liked_songs WHERE user_id = ?
                    UNION ALL
                    SELECT artist, thumbnail, played_at AS ts FROM play_history WHERE user_id = ?
                )
                WHERE artist != '' AND artist != 'Unknown Artist'
                GROUP BY LOWER(artist)
                ORDER BY plays DESC, last_ts DESC
                LIMIT ?
                """,
                (user_id, user_id, limit * 2),
            ).fetchall()
            for r in inferred:
                primary = r["name"].split(",")[0].strip()
                key = primary.lower()
                if primary and key not in seen:
                    seen.add(key)
                    result.append({"name": primary, "thumbnail": r["thumbnail"] or "", "is_favorite": False})
                    if len(result) >= limit:
                        break
        return result[:limit]
