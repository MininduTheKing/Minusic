"""SQLite + optional Turso (libSQL HTTP) persistence for Minusic multi-user personal libraries."""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sqlite3
import threading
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


_TURSO_CLIENT_LOCK = threading.Lock()
_TURSO_CLIENTS: dict[tuple[str, str], httpx.Client] = {}


def _get_turso_client(pipeline_url: str, token: str) -> httpx.Client:
    key = (pipeline_url, token)
    client = _TURSO_CLIENTS.get(key)
    if client is not None:
        return client
    with _TURSO_CLIENT_LOCK:
        client = _TURSO_CLIENTS.get(key)
        if client is None:
            client = httpx.Client(
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                timeout=15.0,
                limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
            )
            _TURSO_CLIENTS[key] = client
        return client


class _TursoConnection:
    """Minimal sqlite3-compatible wrapper over Turso's /v2/pipeline HTTP API."""

    def __init__(self, pipeline_url: str, token: str) -> None:
        self._url = pipeline_url
        self._client = _get_turso_client(pipeline_url, token)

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
        pass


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
                created_at TEXT NOT NULL,
                is_blend INTEGER NOT NULL DEFAULT 0,
                blend_match_pct INTEGER DEFAULT NULL
            );

            CREATE TABLE IF NOT EXISTS playlist_collaborators (
                playlist_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                added_at TEXT NOT NULL,
                PRIMARY KEY (playlist_id, user_id)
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
                added_by TEXT DEFAULT '',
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
                played_at TEXT NOT NULL,
                played_seconds INTEGER DEFAULT NULL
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
        if not _column_exists(conn, "playlists", "is_blend"):
            conn.execute("ALTER TABLE playlists ADD COLUMN is_blend INTEGER NOT NULL DEFAULT 0")
        if not _column_exists(conn, "playlists", "blend_match_pct"):
            conn.execute("ALTER TABLE playlists ADD COLUMN blend_match_pct INTEGER DEFAULT NULL")
        if not _column_exists(conn, "playlist_tracks", "added_by"):
            conn.execute("ALTER TABLE playlist_tracks ADD COLUMN added_by TEXT DEFAULT ''")
        if not _column_exists(conn, "play_history", "user_id"):
            conn.execute("ALTER TABLE play_history ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default'")
        if not _column_exists(conn, "play_history", "played_seconds"):
            conn.execute("ALTER TABLE play_history ADD COLUMN played_seconds INTEGER DEFAULT NULL")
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


def _can_access_playlist(conn: Any, playlist_id: str, user_id: str) -> dict[str, Any] | None:
    pl = conn.execute(
        """
        SELECT id, user_id, name, description, created_at,
               COALESCE(is_blend, 0) AS is_blend, blend_match_pct
        FROM playlists
        WHERE id = ?
        """,
        (playlist_id,),
    ).fetchone()
    if not pl:
        return None
    if pl["user_id"] == user_id:
        return dict(pl)
    collab = conn.execute(
        "SELECT 1 FROM playlist_collaborators WHERE playlist_id = ? AND user_id = ?",
        (playlist_id, user_id),
    ).fetchone()
    return dict(pl) if collab else None


def list_playlists(user_id: str = "default") -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT p.id, p.user_id, p.name, p.description, p.created_at,
                   COALESCE(p.is_blend, 0) AS is_blend,
                   p.blend_match_pct,
                   u.username AS owner_username,
                   u.display_name AS owner_display_name,
                   COUNT(DISTINCT pt.id) AS track_count,
                   COUNT(DISTINCT pc_all.user_id) AS collaborators_count
            FROM playlists p
            LEFT JOIN users u ON u.id = p.user_id
            LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
            LEFT JOIN playlist_collaborators pc_all ON pc_all.playlist_id = p.id
            WHERE p.user_id = ?
               OR EXISTS (
                   SELECT 1 FROM playlist_collaborators pc_me
                   WHERE pc_me.playlist_id = p.id AND pc_me.user_id = ?
               )
            GROUP BY p.id
            ORDER BY p.created_at DESC
            """,
            (user_id, user_id),
        ).fetchall()
        result = []
        for r in rows:
            d = dict(r)
            d["is_owner"] = d["user_id"] == user_id
            d["is_collaborator"] = not d["is_owner"]
            d["is_blend"] = bool(d["is_blend"])
            result.append(d)
        return result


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
        "is_owner": True,
        "is_collaborator": False,
        "is_blend": False,
        "blend_match_pct": None,
        "collaborators_count": 0,
    }


def get_playlist(playlist_id: str, user_id: str = "default") -> dict[str, Any] | None:
    with get_conn() as conn:
        pl = _can_access_playlist(conn, playlist_id, user_id)
        if not pl:
            return None
        owner_row = conn.execute(
            "SELECT id, username, display_name, avatar_color, avatar_url FROM users WHERE id = ?",
            (pl["user_id"],),
        ).fetchone()
        collab_rows = conn.execute(
            """
            SELECT u.id, u.username, u.display_name, u.avatar_color, u.avatar_url, pc.added_at
            FROM playlist_collaborators pc
            JOIN users u ON u.id = pc.user_id
            WHERE pc.playlist_id = ?
            ORDER BY pc.added_at ASC
            """,
            (playlist_id,),
        ).fetchall()
        tracks = conn.execute(
            """
            SELECT video_id, title, artist, album, duration, thumbnail, position, added_at, added_by
            FROM playlist_tracks
            WHERE playlist_id = ?
            ORDER BY position ASC, id ASC
            """,
            (playlist_id,),
        ).fetchall()
        return {
            "id": pl["id"],
            "name": pl["name"],
            "description": pl["description"],
            "created_at": pl["created_at"],
            "is_owner": pl["user_id"] == user_id,
            "is_collaborator": pl["user_id"] != user_id,
            "is_blend": bool(pl["is_blend"]),
            "blend_match_pct": pl["blend_match_pct"],
            "owner": dict(owner_row) if owner_row else {"id": pl["user_id"], "username": "you", "display_name": "You"},
            "collaborators": [dict(c) for c in collab_rows],
            "tracks": [dict(t) for t in tracks],
        }


def get_shared_playlist(playlist_id: str) -> dict[str, Any] | None:
    """Return only the playlist content explicitly addressed by a share link."""
    with get_conn() as conn:
        pl = conn.execute(
            "SELECT id, name, description FROM playlists WHERE id = ?", (playlist_id,)
        ).fetchone()
        if not pl:
            return None
        tracks = conn.execute(
            """SELECT video_id, title, artist, album, duration, thumbnail
               FROM playlist_tracks WHERE playlist_id = ? ORDER BY position ASC, id ASC""",
            (playlist_id,),
        ).fetchall()
        return {"id": pl["id"], "name": pl["name"], "title": pl["name"],
                "description": pl["description"], "author": "Shared by a Minusic listener",
                "tracks": [dict(t) for t in tracks]}


def delete_playlist(playlist_id: str, user_id: str = "default") -> bool:
    with get_conn() as conn:
        exists = conn.execute(
            "SELECT id FROM playlists WHERE id = ? AND user_id = ?", (playlist_id, user_id)
        ).fetchone()
        if not exists:
            return False
        conn.execute("DELETE FROM playlist_collaborators WHERE playlist_id = ?", (playlist_id,))
        conn.execute("DELETE FROM playlist_tracks WHERE playlist_id = ?", (playlist_id,))
        cur = conn.execute("DELETE FROM playlists WHERE id = ? AND user_id = ?", (playlist_id, user_id))
        return cur.rowcount > 0


def add_track_to_playlist(playlist_id: str, track: dict[str, Any], user_id: str = "default") -> bool:
    now = _now_iso()
    with get_conn() as conn:
        pl = _can_access_playlist(conn, playlist_id, user_id)
        if not pl:
            return False
        user_row = conn.execute("SELECT display_name, username FROM users WHERE id = ?", (user_id,)).fetchone()
        added_by = (user_row["display_name"] or user_row["username"]) if user_row else ""
        max_pos_row = conn.execute(
            "SELECT COALESCE(MAX(position), 0) AS m FROM playlist_tracks WHERE playlist_id = ?",
            (playlist_id,),
        ).fetchone()
        max_pos = max_pos_row["m"] if max_pos_row else 0
        conn.execute(
            """
            INSERT INTO playlist_tracks (playlist_id, video_id, title, artist, album, duration, thumbnail, position, added_at, added_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                added_by,
            ),
        )
        return True


def remove_track_from_playlist(playlist_id: str, video_id: str, user_id: str = "default") -> bool:
    with get_conn() as conn:
        pl = _can_access_playlist(conn, playlist_id, user_id)
        if not pl:
            return False
        cur = conn.execute(
            "DELETE FROM playlist_tracks WHERE playlist_id = ? AND video_id = ?", (playlist_id, video_id)
        )
        return cur.rowcount > 0


def reorder_playlist_tracks(playlist_id: str, video_ids: list[str], user_id: str = "default") -> bool:
    clean_ids = [v for v in dict.fromkeys(video_ids) if v]
    with get_conn() as conn:
        pl = _can_access_playlist(conn, playlist_id, user_id)
        if not pl:
            return False
        existing_rows = conn.execute(
            "SELECT video_id FROM playlist_tracks WHERE playlist_id = ? ORDER BY position ASC, added_at ASC",
            (playlist_id,),
        ).fetchall()
        existing_order = [r["video_id"] for r in existing_rows]
        existing_set = set(existing_order)
        new_order = [vid for vid in clean_ids if vid in existing_set]
        seen = set(new_order)
        for vid in existing_order:
            if vid not in seen:
                new_order.append(vid)
        for pos, vid in enumerate(new_order, start=1):
            conn.execute(
                "UPDATE playlist_tracks SET position = ? WHERE playlist_id = ? AND video_id = ?",
                (pos, playlist_id, vid),
            )
        return True


def add_tracks_to_playlist_batch(
    playlist_id: str, tracks: list[dict[str, Any]], user_id: str = "default"
) -> int:
    if not tracks:
        return 0
    now = _now_iso()
    with get_conn() as conn:
        pl = _can_access_playlist(conn, playlist_id, user_id)
        if not pl:
            return 0
        user_row = conn.execute("SELECT display_name, username FROM users WHERE id = ?", (user_id,)).fetchone()
        added_by = (user_row["display_name"] or user_row["username"]) if user_row else ""
        max_pos_row = conn.execute(
            "SELECT COALESCE(MAX(position), 0) AS m FROM playlist_tracks WHERE playlist_id = ?",
            (playlist_id,),
        ).fetchone()
        pos = int(max_pos_row["m"] or 0)
        added = 0
        for track in tracks:
            vid = track.get("video_id")
            if not vid:
                continue
            pos += 1
            cur = conn.execute(
                """
                INSERT INTO playlist_tracks (playlist_id, video_id, title, artist, album, duration, thumbnail, position, added_at, added_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(playlist_id, video_id) DO NOTHING
                """,
                (
                    playlist_id,
                    vid,
                    track["title"],
                    track["artist"],
                    track.get("album", ""),
                    track.get("duration", ""),
                    track.get("thumbnail", ""),
                    pos,
                    now,
                    added_by,
                ),
            )
            if cur.rowcount > 0:
                added += 1
        return added


def add_playlist_collaborator(
    playlist_id: str, owner_user_id: str, target_username: str
) -> dict[str, Any]:
    clean_user = target_username.strip().lstrip("@").lower()
    if not clean_user:
        raise ValueError("Username is required.")
    now = _now_iso()
    with get_conn() as conn:
        pl = conn.execute(
            "SELECT id, user_id FROM playlists WHERE id = ? AND user_id = ?",
            (playlist_id, owner_user_id),
        ).fetchone()
        if not pl:
            raise PermissionError("Only the playlist owner can add collaborators.")
        target = conn.execute(
            "SELECT id, username, display_name, avatar_color, avatar_url FROM users WHERE LOWER(username) = ?",
            (clean_user,),
        ).fetchone()
        if not target:
            raise LookupError(f"User @{clean_user} not found.")
        if target["id"] == owner_user_id:
            raise ValueError("You are already the owner of this playlist.")
        conn.execute(
            """
            INSERT INTO playlist_collaborators (playlist_id, user_id, added_at)
            VALUES (?, ?, ?)
            ON CONFLICT(playlist_id, user_id) DO NOTHING
            """,
            (playlist_id, target["id"], now),
        )
        return {**dict(target), "added_at": now}


def remove_playlist_collaborator(
    playlist_id: str, actor_user_id: str, target_user_id: str
) -> bool:
    with get_conn() as conn:
        pl = conn.execute("SELECT user_id FROM playlists WHERE id = ?", (playlist_id,)).fetchone()
        if not pl:
            return False
        if pl["user_id"] != actor_user_id and actor_user_id != target_user_id:
            raise PermissionError("Not allowed to remove this collaborator.")
        cur = conn.execute(
            "DELETE FROM playlist_collaborators WHERE playlist_id = ? AND user_id = ?",
            (playlist_id, target_user_id),
        )
        return cur.rowcount > 0


def _user_blend_pool(conn: Any, user_id: str) -> tuple[list[dict[str, Any]], set[str], set[str]]:
    top_plays = conn.execute(
        """
        SELECT video_id, MAX(title) AS title, MAX(artist) AS artist,
               MAX(album) AS album, MAX(duration) AS duration, MAX(thumbnail) AS thumbnail,
               COUNT(*) AS plays
        FROM play_history
        WHERE user_id = ?
        GROUP BY video_id
        ORDER BY plays DESC, MAX(played_at) DESC
        LIMIT 30
        """,
        (user_id,),
    ).fetchall()
    liked = conn.execute(
        """
        SELECT video_id, title, artist, album, duration, thumbnail
        FROM liked_songs
        WHERE user_id = ?
        ORDER BY liked_at DESC
        LIMIT 30
        """,
        (user_id,),
    ).fetchall()

    seen: set[str] = set()
    tracks: list[dict[str, Any]] = []
    artists: set[str] = set()
    for r in [*top_plays, *liked]:
        vid = r["video_id"]
        if vid not in seen:
            seen.add(vid)
            tracks.append(dict(r))
        for part in (r["artist"] or "").split(","):
            a = part.strip().lower()
            if a and a != "unknown artist":
                artists.add(a)
    return tracks, seen, artists


def _compute_blend_tracks_and_match(
    conn: Any, member_ids: list[str]
) -> tuple[list[dict[str, Any]], int]:
    pools: list[tuple[str, str, list[dict[str, Any]], set[str], set[str]]] = []
    for uid in member_ids:
        u = conn.execute("SELECT id, display_name, username FROM users WHERE id = ?", (uid,)).fetchone()
        label = (u["display_name"] or u["username"]) if u else uid
        tracks, vids, arts = _user_blend_pool(conn, uid)
        pools.append((uid, label, tracks, vids, arts))

    # Compute taste match % across member pairs
    match_scores: list[float] = []
    for i in range(len(pools)):
        for j in range(i + 1, len(pools)):
            _, _, _, vids_a, arts_a = pools[i]
            _, _, _, vids_b, arts_b = pools[j]
            if not (vids_a or arts_a) or not (vids_b or arts_b):
                match_scores.append(50.0)
                continue
            vid_union = vids_a | vids_b
            art_union = arts_a | arts_b
            vid_overlap = len(vids_a & vids_b) / len(vid_union) if vid_union else 0.0
            art_overlap = len(arts_a & arts_b) / len(art_union) if art_union else 0.0
            raw = 25.0 + (art_overlap * 55.0) + (vid_overlap * 45.0)
            match_scores.append(min(99.0, max(18.0, raw)))

    match_pct = round(sum(match_scores) / len(match_scores)) if match_scores else 50

    # Shared tracks first, then round-robin interleave from each member
    all_vids_counts: dict[str, int] = {}
    for _, _, _, vids, _ in pools:
        for v in vids:
            all_vids_counts[v] = all_vids_counts.get(v, 0) + 1

    blended: list[dict[str, Any]] = []
    used: set[str] = set()

    for _, _, tracks, _, _ in pools:
        for t in tracks:
            if all_vids_counts.get(t["video_id"], 0) > 1 and t["video_id"] not in used:
                used.add(t["video_id"])
                blended.append({**t, "added_by": "Shared taste"})

    max_len = max((len(p[2]) for p in pools), default=0)
    for idx in range(max_len):
        for _, label, tracks, _, _ in pools:
            if idx < len(tracks):
                t = tracks[idx]
                if t["video_id"] not in used:
                    used.add(t["video_id"])
                    blended.append({**t, "added_by": label})
                    if len(blended) >= 30:
                        return blended, match_pct
    return blended[:30], match_pct


def create_blend(owner_user_id: str, target_username: str) -> dict[str, Any]:
    clean_user = target_username.strip().lstrip("@").lower()
    if not clean_user:
        raise ValueError("Friend's username is required.")
    now = _now_iso()
    with get_conn() as conn:
        owner = conn.execute(
            "SELECT id, username, display_name FROM users WHERE id = ?", (owner_user_id,)
        ).fetchone()
        if not owner:
            raise LookupError("Account not found.")
        target = conn.execute(
            "SELECT id, username, display_name FROM users WHERE LOWER(username) = ?",
            (clean_user,),
        ).fetchone()
        if not target:
            raise LookupError(f"User @{clean_user} not found.")
        if target["id"] == owner_user_id:
            raise ValueError("Enter a friend's username to create a Blend.")

        blended_tracks, match_pct = _compute_blend_tracks_and_match(conn, [owner_user_id, target["id"]])
        name_a = (owner["display_name"] or owner["username"]).split()[0]
        name_b = (target["display_name"] or target["username"]).split()[0]
        pid = str(uuid.uuid4())[:8]
        title = f"{name_a} + {name_b} Blend"
        desc = f"{match_pct}% taste match · Personalized mix of {owner['display_name']} & {target['display_name']}"

        conn.execute(
            """
            INSERT INTO playlists (id, user_id, name, description, created_at, is_blend, blend_match_pct)
            VALUES (?, ?, ?, ?, ?, 1, ?)
            """,
            (pid, owner_user_id, title, desc, now, match_pct),
        )
        conn.execute(
            "INSERT INTO playlist_collaborators (playlist_id, user_id, added_at) VALUES (?, ?, ?)",
            (pid, target["id"], now),
        )
        for pos, t in enumerate(blended_tracks, start=1):
            conn.execute(
                """
                INSERT INTO playlist_tracks
                (playlist_id, video_id, title, artist, album, duration, thumbnail, position, added_at, added_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    pid,
                    t["video_id"],
                    t["title"],
                    t["artist"],
                    t.get("album", ""),
                    t.get("duration", ""),
                    t.get("thumbnail", ""),
                    pos,
                    now,
                    t.get("added_by", ""),
                ),
            )
    return {
        "id": pid,
        "name": title,
        "description": desc,
        "created_at": now,
        "track_count": len(blended_tracks),
        "is_owner": True,
        "is_collaborator": False,
        "is_blend": True,
        "blend_match_pct": match_pct,
        "collaborators_count": 1,
    }


def refresh_blend(playlist_id: str, actor_user_id: str) -> dict[str, Any] | None:
    now = _now_iso()
    with get_conn() as conn:
        pl = _can_access_playlist(conn, playlist_id, actor_user_id)
        if not pl or not pl.get("is_blend"):
            return None
        collab_rows = conn.execute(
            "SELECT user_id FROM playlist_collaborators WHERE playlist_id = ? ORDER BY added_at ASC",
            (playlist_id,),
        ).fetchall()
        member_ids = [pl["user_id"], *[r["user_id"] for r in collab_rows]]
        blended_tracks, match_pct = _compute_blend_tracks_and_match(conn, member_ids)
        conn.execute(
            "UPDATE playlists SET blend_match_pct = ? WHERE id = ?",
            (match_pct, playlist_id),
        )
        conn.execute("DELETE FROM playlist_tracks WHERE playlist_id = ?", (playlist_id,))
        for pos, t in enumerate(blended_tracks, start=1):
            conn.execute(
                """
                INSERT INTO playlist_tracks
                (playlist_id, video_id, title, artist, album, duration, thumbnail, position, added_at, added_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    playlist_id,
                    t["video_id"],
                    t["title"],
                    t["artist"],
                    t.get("album", ""),
                    t.get("duration", ""),
                    t.get("thumbnail", ""),
                    pos,
                    now,
                    t.get("added_by", ""),
                ),
            )
    return get_playlist(playlist_id, actor_user_id)


# --- Play History ---


def record_history(track: dict[str, Any], user_id: str = "default") -> int:
    now = _now_iso()
    with get_conn() as conn:
        row = conn.execute(
            """
            INSERT INTO play_history (user_id, video_id, title, artist, album, duration, thumbnail, played_at, played_seconds)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
            RETURNING id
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
        ).fetchone()
        return int(row["id"]) if row else 0


def update_history_progress(history_id: int, played_seconds: int, user_id: str = "default") -> bool:
    clamped = max(0, min(int(played_seconds), 86400))
    with get_conn() as conn:
        cur = conn.execute(
            """
            UPDATE play_history
            SET played_seconds = CASE
                WHEN played_seconds IS NULL OR played_seconds < ? THEN ?
                ELSE played_seconds
            END
            WHERE id = ? AND user_id = ?
            """,
            (clamped, clamped, history_id, user_id),
        )
        return cur.rowcount > 0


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


# --- Admin Analytics & User Management ---


def _iso_days_ago(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()


def admin_overview() -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    cutoff_24h = (now - timedelta(hours=24)).isoformat()
    cutoff_7d = (now - timedelta(days=7)).isoformat()
    cutoff_30d = (now - timedelta(days=30)).isoformat()
    cutoff_14d = (now - timedelta(days=13)).strftime("%Y-%m-%d")

    with get_conn() as conn:
        user_rows = conn.execute(
            "SELECT id, google_sub, created_at FROM users"
        ).fetchall()
        total_users = len(user_rows)
        google_users = sum(1 for u in user_rows if (u["google_sub"] or "").strip())
        password_users = total_users - google_users
        new_users_7d = sum(1 for u in user_rows if (u["created_at"] or "") >= cutoff_7d)
        new_users_30d = sum(1 for u in user_rows if (u["created_at"] or "") >= cutoff_30d)

        total_plays = conn.execute("SELECT COUNT(*) AS c FROM play_history").fetchone()["c"]
        plays_24h = conn.execute(
            "SELECT COUNT(*) AS c FROM play_history WHERE played_at >= ?", (cutoff_24h,)
        ).fetchone()["c"]
        plays_7d = conn.execute(
            "SELECT COUNT(*) AS c FROM play_history WHERE played_at >= ?", (cutoff_7d,)
        ).fetchone()["c"]

        dau = conn.execute(
            "SELECT COUNT(DISTINCT user_id) AS c FROM play_history WHERE played_at >= ?", (cutoff_24h,)
        ).fetchone()["c"]
        wau = conn.execute(
            "SELECT COUNT(DISTINCT user_id) AS c FROM play_history WHERE played_at >= ?", (cutoff_7d,)
        ).fetchone()["c"]
        mau = conn.execute(
            "SELECT COUNT(DISTINCT user_id) AS c FROM play_history WHERE played_at >= ?", (cutoff_30d,)
        ).fetchone()["c"]

        total_playlists = conn.execute("SELECT COUNT(*) AS c FROM playlists").fetchone()["c"]
        total_playlist_tracks = conn.execute("SELECT COUNT(*) AS c FROM playlist_tracks").fetchone()["c"]
        total_likes = conn.execute("SELECT COUNT(*) AS c FROM liked_songs").fetchone()["c"]
        total_favorite_artists = conn.execute("SELECT COUNT(*) AS c FROM favorite_artists").fetchone()["c"]

        daily_plays_rows = conn.execute(
            """
            SELECT SUBSTR(played_at, 1, 10) AS day,
                   COUNT(*) AS plays,
                   COUNT(DISTINCT user_id) AS active_users
            FROM play_history
            WHERE SUBSTR(played_at, 1, 10) >= ?
            GROUP BY day
            """,
            (cutoff_14d,),
        ).fetchall()
        daily_plays_map = {r["day"]: {"plays": r["plays"], "active_users": r["active_users"]} for r in daily_plays_rows}

        daily_signups_map: dict[str, int] = {}
        for u in user_rows:
            day = (u["created_at"] or "")[:10]
            if day >= cutoff_14d:
                daily_signups_map[day] = daily_signups_map.get(day, 0) + 1

        daily_activity: list[dict[str, Any]] = []
        for i in range(13, -1, -1):
            day = (now - timedelta(days=i)).strftime("%Y-%m-%d")
            entry = daily_plays_map.get(day, {"plays": 0, "active_users": 0})
            daily_activity.append(
                {
                    "date": day,
                    "plays": entry["plays"],
                    "active_users": entry["active_users"],
                    "signups": daily_signups_map.get(day, 0),
                }
            )

    return {
        "users": {
            "total": total_users,
            "google": google_users,
            "password": password_users,
            "new_7d": new_users_7d,
            "new_30d": new_users_30d,
            "dau": dau,
            "wau": wau,
            "mau": mau,
        },
        "streams": {
            "total": total_plays,
            "last_24h": plays_24h,
            "last_7d": plays_7d,
        },
        "library": {
            "playlists": total_playlists,
            "playlist_tracks": total_playlist_tracks,
            "likes": total_likes,
            "favorite_artists": total_favorite_artists,
        },
        "storage_mode": "turso" if _turso_config() else "sqlite",
        "daily_activity": daily_activity,
    }


def admin_list_users(search: str = "", sort: str = "recent") -> list[dict[str, Any]]:
    with get_conn() as conn:
        users = conn.execute(
            """
            SELECT id, username, display_name, email, google_sub, avatar_color, avatar_url, created_at
            FROM users
            ORDER BY created_at DESC
            """
        ).fetchall()

        plays_rows = conn.execute(
            "SELECT user_id, COUNT(*) AS c, MAX(played_at) AS last_at FROM play_history GROUP BY user_id"
        ).fetchall()
        likes_rows = conn.execute(
            "SELECT user_id, COUNT(*) AS c FROM liked_songs GROUP BY user_id"
        ).fetchall()
        pl_rows = conn.execute(
            "SELECT user_id, COUNT(*) AS c FROM playlists GROUP BY user_id"
        ).fetchall()
        art_rows = conn.execute(
            "SELECT user_id, COUNT(*) AS c FROM favorite_artists GROUP BY user_id"
        ).fetchall()

    plays_map = {r["user_id"]: (r["c"], r["last_at"]) for r in plays_rows}
    likes_map = {r["user_id"]: r["c"] for r in likes_rows}
    pl_map = {r["user_id"]: r["c"] for r in pl_rows}
    art_map = {r["user_id"]: r["c"] for r in art_rows}

    q = search.strip().lower()
    items: list[dict[str, Any]] = []
    for u in users:
        uid = u["id"]
        if q:
            hay = f"{u['username']} {u['display_name']} {u['email'] or ''}".lower()
            if q not in hay:
                continue
        plays_count, last_active = plays_map.get(uid, (0, None))
        items.append(
            {
                "id": uid,
                "username": u["username"],
                "display_name": u["display_name"],
                "email": u["email"] or "",
                "auth_method": "google" if (u["google_sub"] or "").strip() else "password",
                "avatar_color": u["avatar_color"],
                "avatar_url": u["avatar_url"] or "",
                "created_at": u["created_at"],
                "last_active_at": last_active or u["created_at"],
                "plays_count": plays_count,
                "likes_count": likes_map.get(uid, 0),
                "playlists_count": pl_map.get(uid, 0),
                "favorite_artists_count": art_map.get(uid, 0),
            }
        )

    if sort == "plays":
        items.sort(key=lambda x: x["plays_count"], reverse=True)
    elif sort == "active":
        items.sort(key=lambda x: x["last_active_at"] or "", reverse=True)
    elif sort == "name":
        items.sort(key=lambda x: (x["display_name"] or x["username"]).lower())
    else:
        items.sort(key=lambda x: x["created_at"] or "", reverse=True)

    return items


def admin_get_user_detail(user_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        u = conn.execute(
            """
            SELECT id, username, display_name, email, google_sub, avatar_color, avatar_url, created_at
            FROM users WHERE id = ?
            """,
            (user_id,),
        ).fetchone()
        if not u:
            return None

        plays_count_row = conn.execute(
            "SELECT COUNT(*) AS c, MAX(played_at) AS last_at FROM play_history WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        likes_count = conn.execute(
            "SELECT COUNT(*) AS c FROM liked_songs WHERE user_id = ?",
            (user_id,),
        ).fetchone()["c"]
        recent_plays = conn.execute(
            """
            SELECT video_id, title, artist, album, duration, thumbnail, played_at
            FROM play_history
            WHERE user_id = ?
            ORDER BY played_at DESC
            LIMIT 30
            """,
            (user_id,),
        ).fetchall()
        playlists = conn.execute(
            """
            SELECT p.id, p.name, p.description, p.created_at, COUNT(pt.video_id) AS track_count
            FROM playlists p
            LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
            WHERE p.user_id = ?
            GROUP BY p.id
            ORDER BY p.created_at DESC
            """,
            (user_id,),
        ).fetchall()
        fav_artists = conn.execute(
            "SELECT name, thumbnail, added_at FROM favorite_artists WHERE user_id = ? ORDER BY added_at DESC",
            (user_id,),
        ).fetchall()

    return {
        "user": {
            "id": u["id"],
            "username": u["username"],
            "display_name": u["display_name"],
            "email": u["email"] or "",
            "auth_method": "google" if (u["google_sub"] or "").strip() else "password",
            "avatar_color": u["avatar_color"],
            "avatar_url": u["avatar_url"] or "",
            "created_at": u["created_at"],
            "last_active_at": plays_count_row["last_at"] or u["created_at"],
            "plays_count": plays_count_row["c"],
            "likes_count": likes_count,
            "playlists_count": len(playlists),
            "favorite_artists_count": len(fav_artists),
        },
        "recent_plays": [dict(r) for r in recent_plays],
        "playlists": [dict(p) for p in playlists],
        "favorite_artists": [dict(a) for a in fav_artists],
    }


def admin_delete_user(user_id: str) -> bool:
    with get_conn() as conn:
        exists = conn.execute("SELECT id FROM users WHERE id = ?", (user_id,)).fetchone()
        if not exists:
            return False
        pl_rows = conn.execute("SELECT id FROM playlists WHERE user_id = ?", (user_id,)).fetchall()
        for pl in pl_rows:
            conn.execute("DELETE FROM playlist_tracks WHERE playlist_id = ?", (pl["id"],))
        conn.execute("DELETE FROM playlists WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM liked_songs WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM play_history WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM favorite_artists WHERE user_id = ?", (user_id,))
        cur = conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
        return cur.rowcount > 0


def admin_recent_activity(limit: int = 80, user_id: str | None = None, search: str = "") -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    with get_conn() as conn:
        if user_id:
            plays = conn.execute(
                """
                SELECT ph.id, ph.user_id, ph.video_id, ph.title, ph.artist, ph.thumbnail, ph.played_at,
                       u.username, u.display_name, u.avatar_color
                FROM play_history ph
                LEFT JOIN users u ON u.id = ph.user_id
                WHERE ph.user_id = ?
                ORDER BY ph.played_at DESC
                LIMIT ?
                """,
                (user_id, limit),
            ).fetchall()
            pls = conn.execute(
                """
                SELECT p.id, p.user_id, p.name, p.created_at,
                       u.username, u.display_name, u.avatar_color
                FROM playlists p
                LEFT JOIN users u ON u.id = p.user_id
                WHERE p.user_id = ?
                ORDER BY p.created_at DESC
                LIMIT 20
                """,
                (user_id,),
            ).fetchall()
            signups = conn.execute(
                "SELECT id, username, display_name, avatar_color, google_sub, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchall()
        else:
            plays = conn.execute(
                """
                SELECT ph.id, ph.user_id, ph.video_id, ph.title, ph.artist, ph.thumbnail, ph.played_at,
                       u.username, u.display_name, u.avatar_color
                FROM play_history ph
                LEFT JOIN users u ON u.id = ph.user_id
                ORDER BY ph.played_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            pls = conn.execute(
                """
                SELECT p.id, p.user_id, p.name, p.created_at,
                       u.username, u.display_name, u.avatar_color
                FROM playlists p
                LEFT JOIN users u ON u.id = p.user_id
                ORDER BY p.created_at DESC
                LIMIT 30
                """
            ).fetchall()
            signups = conn.execute(
                """
                SELECT id, username, display_name, avatar_color, google_sub, created_at
                FROM users
                ORDER BY created_at DESC
                LIMIT 30
                """
            ).fetchall()

    for r in plays:
        events.append(
            {
                "id": f"play-{r['id']}",
                "type": "play",
                "timestamp": r["played_at"],
                "user_id": r["user_id"],
                "username": r["username"] or r["user_id"],
                "display_name": r["display_name"] or r["username"] or r["user_id"],
                "avatar_color": r["avatar_color"] or "#8FB59E",
                "title": r["title"],
                "subtitle": r["artist"],
                "thumbnail": r["thumbnail"] or "",
                "video_id": r["video_id"],
            }
        )
    for p in pls:
        events.append(
            {
                "id": f"playlist-{p['id']}",
                "type": "playlist_created",
                "timestamp": p["created_at"],
                "user_id": p["user_id"],
                "username": p["username"] or p["user_id"],
                "display_name": p["display_name"] or p["username"] or p["user_id"],
                "avatar_color": p["avatar_color"] or "#8FB59E",
                "title": p["name"],
                "subtitle": "Created playlist",
                "thumbnail": "",
            }
        )
    for u in signups:
        events.append(
            {
                "id": f"signup-{u['id']}",
                "type": "signup",
                "timestamp": u["created_at"],
                "user_id": u["id"],
                "username": u["username"],
                "display_name": u["display_name"],
                "avatar_color": u["avatar_color"] or "#8FB59E",
                "title": f"Joined via {'Google' if (u['google_sub'] or '').strip() else 'Password'}",
                "subtitle": f"@{u['username']}",
                "thumbnail": "",
            }
        )

    q = search.strip().lower()
    if q:
        events = [
            e
            for e in events
            if q in f"{e['username']} {e['display_name']} {e['title']} {e['subtitle']} {e['type']}".lower()
        ]

    events.sort(key=lambda e: e["timestamp"] or "", reverse=True)
    return events[:limit]


def admin_top_content(limit: int = 12) -> dict[str, Any]:
    with get_conn() as conn:
        top_tracks = conn.execute(
            """
            SELECT video_id, MAX(title) AS title, MAX(artist) AS artist, MAX(thumbnail) AS thumbnail,
                   COUNT(*) AS plays, COUNT(DISTINCT user_id) AS unique_listeners,
                   MAX(played_at) AS last_played_at
            FROM play_history
            GROUP BY video_id
            ORDER BY plays DESC, last_played_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()

        top_artists = conn.execute(
            """
            SELECT MAX(artist) AS artist, MAX(thumbnail) AS thumbnail,
                   COUNT(*) AS plays, COUNT(DISTINCT user_id) AS unique_listeners
            FROM play_history
            WHERE artist != '' AND artist != 'Unknown Artist'
            GROUP BY LOWER(artist)
            ORDER BY plays DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()

        top_playlists = conn.execute(
            """
            SELECT p.id, p.name, p.user_id, p.created_at,
                   u.username AS owner_username, u.display_name AS owner_display_name,
                   COUNT(pt.video_id) AS track_count
            FROM playlists p
            LEFT JOIN users u ON u.id = p.user_id
            LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
            GROUP BY p.id
            ORDER BY track_count DESC, p.created_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()

    return {
        "top_tracks": [dict(r) for r in top_tracks],
        "top_artists": [dict(r) for r in top_artists],
        "top_playlists": [dict(r) for r in top_playlists],
    }


def admin_lookup_tracks_metadata(video_ids: list[str]) -> dict[str, dict[str, Any]]:
    if not video_ids:
        return {}
    clean_ids = [v for v in dict.fromkeys(video_ids) if v]
    if not clean_ids:
        return {}
    placeholders = ",".join("?" for _ in clean_ids)
    meta: dict[str, dict[str, Any]] = {}
    with get_conn() as conn:
        play_rows = conn.execute(
            f"""
            SELECT video_id, COUNT(*) AS play_count, MAX(played_at) AS last_played
            FROM play_history
            WHERE video_id IN ({placeholders})
            GROUP BY video_id
            """,
            tuple(clean_ids),
        ).fetchall()
        play_map = {r["video_id"]: int(r["play_count"] or 0) for r in play_rows}
        for tbl in ("play_history", "liked_songs", "playlist_tracks"):
            rows = conn.execute(
                f"""
                SELECT video_id, MAX(title) AS title, MAX(artist) AS artist, MAX(thumbnail) AS thumbnail
                FROM {tbl}
                WHERE video_id IN ({placeholders})
                GROUP BY video_id
                """,
                tuple(clean_ids),
            ).fetchall()
            for r in rows:
                vid = r["video_id"]
                if vid not in meta:
                    meta[vid] = {
                        "title": r["title"] or vid,
                        "artist": r["artist"] or "",
                        "thumbnail": r["thumbnail"] or "",
                        "play_count": play_map.get(vid, 0),
                    }
        for vid in clean_ids:
            if vid in meta and "play_count" not in meta[vid]:
                meta[vid]["play_count"] = play_map.get(vid, 0)
    return meta


def get_smart_cache_candidates(
    most_played_limit: int = 20,
    top_artists_limit: int = 6,
    per_artist_limit: int = 4,
    repeat_days: int = 14,
    repeat_limit: int = 20,
) -> dict[str, list[dict[str, Any]]]:
    """Return track candidates that deserve to stay in the smart LRU audio cache."""
    cutoff = (datetime.now(timezone.utc) - timedelta(days=repeat_days)).isoformat()
    with get_conn() as conn:
        # 1. Most played songs overall
        most_played_rows = conn.execute(
            """
            SELECT video_id, COUNT(*) AS play_count, MAX(played_at) AS last_played
            FROM play_history
            GROUP BY video_id
            HAVING COUNT(*) >= 2
            ORDER BY play_count DESC, last_played DESC
            LIMIT ?
            """,
            (most_played_limit,),
        ).fetchall()
        if len(most_played_rows) < 5:
            most_played_rows = conn.execute(
                """
                SELECT video_id, COUNT(*) AS play_count, MAX(played_at) AS last_played
                FROM play_history
                GROUP BY video_id
                ORDER BY play_count DESC, last_played DESC
                LIMIT ?
                """,
                (min(10, most_played_limit),),
            ).fetchall()

        # 2. Top songs from the most played artists
        top_artist_rows = conn.execute(
            """
            SELECT LOWER(TRIM(artist)) AS artist_key, MAX(artist) AS artist, COUNT(*) AS artist_plays
            FROM play_history
            WHERE TRIM(artist) != ''
            GROUP BY artist_key
            ORDER BY artist_plays DESC
            LIMIT ?
            """,
            (top_artists_limit,),
        ).fetchall()
        top_artist_tracks: list[dict[str, Any]] = []
        seen_artist_vids: set[str] = set()
        for arow in top_artist_rows:
            akey = arow["artist_key"]
            songs = conn.execute(
                """
                SELECT video_id, MAX(artist) AS artist, COUNT(*) AS play_count, MAX(played_at) AS last_played
                FROM play_history
                WHERE LOWER(TRIM(artist)) = ?
                GROUP BY video_id
                ORDER BY play_count DESC, last_played DESC
                LIMIT ?
                """,
                (akey, per_artist_limit),
            ).fetchall()
            for s in songs:
                vid = s["video_id"]
                if vid not in seen_artist_vids:
                    seen_artist_vids.add(vid)
                    top_artist_tracks.append(
                        {
                            "video_id": vid,
                            "artist": s["artist"] or arow["artist"],
                            "play_count": int(s["play_count"] or 0),
                        }
                    )
            if len(songs) < per_artist_limit:
                liked = conn.execute(
                    """
                    SELECT video_id, MAX(artist) AS artist
                    FROM liked_songs
                    WHERE LOWER(TRIM(artist)) = ?
                    GROUP BY video_id
                    LIMIT ?
                    """,
                    (akey, per_artist_limit - len(songs)),
                ).fetchall()
                for lk in liked:
                    vid = lk["video_id"]
                    if vid not in seen_artist_vids:
                        seen_artist_vids.add(vid)
                        top_artist_tracks.append(
                            {
                                "video_id": vid,
                                "artist": lk["artist"] or arow["artist"],
                                "play_count": 0,
                            }
                        )

        # 3. Recently played in-repeat songs (played >= 2 times in the repeat window)
        repeat_rows = conn.execute(
            """
            SELECT video_id, COUNT(*) AS play_count, MAX(played_at) AS last_played
            FROM play_history
            WHERE played_at >= ?
            GROUP BY video_id
            HAVING COUNT(*) >= 2
            ORDER BY play_count DESC, last_played DESC
            LIMIT ?
            """,
            (cutoff, repeat_limit),
        ).fetchall()

    return {
        "most_played": [
            {"video_id": r["video_id"], "play_count": int(r["play_count"] or 0)}
            for r in most_played_rows
        ],
        "top_artist": top_artist_tracks,
        "recent_repeat": [
            {
                "video_id": r["video_id"],
                "play_count": int(r["play_count"] or 0),
                "last_played": r["last_played"],
            }
            for r in repeat_rows
        ],
    }


def _parse_duration_seconds(raw: str | None) -> int:
    if not raw:
        return 210
    parts = raw.strip().split(":")
    try:
        nums = [int(p) for p in parts]
        if len(nums) == 2:
            return nums[0] * 60 + nums[1]
        if len(nums) == 3:
            return nums[0] * 3600 + nums[1] * 60 + nums[2]
    except ValueError:
        pass
    return 210


def get_user_listening_stats(user_id: str = "default", period: str = "all") -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    cutoff = ""
    if period == "7d":
        cutoff = (now - timedelta(days=7)).isoformat()
    elif period == "30d":
        cutoff = (now - timedelta(days=30)).isoformat()
    elif period == "year":
        cutoff = f"{now.year}-01-01T00:00:00"

    with get_conn() as conn:
        if cutoff:
            rows = conn.execute(
                """
                SELECT video_id, title, artist, album, duration, thumbnail, played_at, played_seconds
                FROM play_history
                WHERE user_id = ? AND played_at >= ?
                ORDER BY played_at ASC
                """,
                (user_id, cutoff),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT video_id, title, artist, album, duration, thumbnail, played_at, played_seconds
                FROM play_history
                WHERE user_id = ?
                ORDER BY played_at ASC
                """,
                (user_id,),
            ).fetchall()

        all_artists_before: set[str] = set()
        if period != "all":
            prev_rows = conn.execute(
                "SELECT DISTINCT LOWER(artist) AS a FROM play_history WHERE user_id = ? AND played_at < ?",
                (user_id, cutoff),
            ).fetchall()
            for r in prev_rows:
                for part in (r["a"] or "").split(","):
                    p = part.strip()
                    if p and p != "unknown artist":
                        all_artists_before.add(p)

        likes_count = conn.execute(
            "SELECT COUNT(*) AS c FROM liked_songs WHERE user_id = ?", (user_id,)
        ).fetchone()["c"]
        playlists_count = conn.execute(
            "SELECT COUNT(*) AS c FROM playlists WHERE user_id = ?", (user_id,)
        ).fetchone()["c"]
        favorite_artists_count = conn.execute(
            "SELECT COUNT(*) AS c FROM favorite_artists WHERE user_id = ?", (user_id,)
        ).fetchone()["c"]

    total_seconds = 0
    track_map: dict[str, dict[str, Any]] = {}
    artist_map: dict[str, dict[str, Any]] = {}
    album_map: dict[str, dict[str, Any]] = {}
    day_map: dict[str, dict[str, int]] = {}
    month_map: dict[str, dict[str, Any]] = {}
    time_buckets = {"morning": 0, "afternoon": 0, "evening": 0, "night": 0}
    period_artists: set[str] = set()

    for r in rows:
        played_sec = r["played_seconds"]
        sec = int(played_sec) if played_sec is not None else _parse_duration_seconds(r["duration"])
        total_seconds += sec
        vid = r["video_id"]
        title = r["title"] or "Unknown Track"
        artist = r["artist"] or "Unknown Artist"
        album = (r["album"] or "").strip()
        thumb = r["thumbnail"] or ""
        played_at = r["played_at"] or ""

        # Track aggregation
        if vid not in track_map:
            track_map[vid] = {
                "video_id": vid,
                "title": title,
                "artist": artist,
                "album": album,
                "duration": r["duration"] or "",
                "thumbnail": thumb,
                "plays": 0,
                "seconds": 0,
                "first_played_at": played_at,
            }
        track_map[vid]["plays"] += 1
        track_map[vid]["seconds"] += sec
        if thumb and not track_map[vid]["thumbnail"]:
            track_map[vid]["thumbnail"] = thumb

        # Artist aggregation (credit every comma-separated artist on the track)
        track_artists: list[str] = []
        seen_track_artists: set[str] = set()
        for part in artist.split(","):
            name = part.strip()
            if name and name != "Unknown Artist" and name.lower() not in seen_track_artists:
                seen_track_artists.add(name.lower())
                track_artists.append(name)
        if not track_artists and artist and artist != "Unknown Artist":
            track_artists = [artist]
        primary_artist = track_artists[0] if track_artists else artist
        akey = primary_artist.lower()

        for a_name in track_artists:
            a_key = a_name.lower()
            period_artists.add(a_key)
            if a_key not in artist_map:
                artist_map[a_key] = {
                    "artist": a_name,
                    "thumbnail": thumb,
                    "plays": 0,
                    "seconds": 0,
                    "tracks": {},
                }
            artist_map[a_key]["plays"] += 1
            artist_map[a_key]["seconds"] += sec
            artist_map[a_key]["tracks"][title] = artist_map[a_key]["tracks"].get(title, 0) + 1
            if thumb and not artist_map[a_key]["thumbnail"]:
                artist_map[a_key]["thumbnail"] = thumb

        # Album aggregation
        if album:
            alb_key = f"{album.lower()}::{akey}"
            if alb_key not in album_map:
                album_map[alb_key] = {
                    "album": album,
                    "artist": primary_artist,
                    "thumbnail": thumb,
                    "plays": 0,
                }
            album_map[alb_key]["plays"] += 1

        # Day & Month & Hour aggregation
        if len(played_at) >= 10:
            day = played_at[:10]
            if day not in day_map:
                day_map[day] = {"plays": 0, "seconds": 0}
            day_map[day]["plays"] += 1
            day_map[day]["seconds"] += sec

            month = played_at[:7]
            if month not in month_map:
                month_map[month] = {"month": month, "plays": 0, "seconds": 0, "artists": {}}
            month_map[month]["plays"] += 1
            month_map[month]["seconds"] += sec
            for a_name in track_artists:
                month_map[month]["artists"][a_name] = (
                    month_map[month]["artists"].get(a_name, 0) + 1
                )

        if len(played_at) >= 13:
            try:
                hour = int(played_at[11:13])
                if 5 <= hour < 12:
                    time_buckets["morning"] += 1
                elif 12 <= hour < 17:
                    time_buckets["afternoon"] += 1
                elif 17 <= hour < 21:
                    time_buckets["evening"] += 1
                else:
                    time_buckets["night"] += 1
            except ValueError:
                pass

    # Streaks
    sorted_days = sorted(day_map.keys())
    longest_streak = 0
    current_run = 0
    prev_date = None
    for d in sorted_days:
        dt = datetime.strptime(d, "%Y-%m-%d").date()
        if prev_date and (dt - prev_date).days == 1:
            current_run += 1
        else:
            current_run = 1
        if current_run > longest_streak:
            longest_streak = current_run
        prev_date = dt

    active_streak = 0
    if sorted_days:
        today = now.date()
        last_dt = datetime.strptime(sorted_days[-1], "%Y-%m-%d").date()
        if (today - last_dt).days <= 1:
            active_streak = 1
            for i in range(len(sorted_days) - 2, -1, -1):
                dt_cur = datetime.strptime(sorted_days[i + 1], "%Y-%m-%d").date()
                dt_prev = datetime.strptime(sorted_days[i], "%Y-%m-%d").date()
                if (dt_cur - dt_prev).days == 1:
                    active_streak += 1
                else:
                    break

    peak_day = None
    if day_map:
        best_day, best_stats = max(day_map.items(), key=lambda kv: (kv[1]["plays"], kv[1]["seconds"]))
        peak_day = {
            "date": best_day,
            "plays": best_stats["plays"],
            "minutes": max(1, round(best_stats["seconds"] / 60)),
        }

    top_tracks = sorted(track_map.values(), key=lambda t: (t["plays"], t["seconds"]), reverse=True)[:10]
    for t in top_tracks:
        t["minutes"] = max(1, round(t.pop("seconds") / 60))

    top_artists_raw = sorted(artist_map.values(), key=lambda a: (a["plays"], a["seconds"]), reverse=True)[:8]
    top_artists = []
    for a in top_artists_raw:
        top_track_name = max(a["tracks"].items(), key=lambda kv: kv[1])[0] if a["tracks"] else ""
        top_artists.append(
            {
                "artist": a["artist"],
                "thumbnail": a["thumbnail"],
                "plays": a["plays"],
                "minutes": max(1, round(a["seconds"] / 60)),
                "top_track": top_track_name,
            }
        )

    top_albums = sorted(album_map.values(), key=lambda a: a["plays"], reverse=True)[:6]

    eras = []
    for m in sorted(month_map.keys())[-6:]:
        entry = month_map[m]
        top_art = max(entry["artists"].items(), key=lambda kv: kv[1])[0] if entry["artists"] else ""
        eras.append(
            {
                "month": m,
                "plays": entry["plays"],
                "minutes": max(1, round(entry["seconds"] / 60)),
                "top_artist": top_art,
            }
        )

    total_plays = len(rows)
    dominant_bucket = max(time_buckets.items(), key=lambda kv: kv[1])[0] if total_plays > 0 else "evening"
    vibe_labels = {
        "morning": "Morning Listener",
        "afternoon": "Afternoon Groover",
        "evening": "Evening Unwinder",
        "night": "Night Owl",
    }

    new_artists_count = len(period_artists - all_artists_before) if period != "all" else len(period_artists)

    return {
        "period": period,
        "summary": {
            "total_plays": total_plays,
            "total_minutes": round(total_seconds / 60),
            "unique_tracks": len(track_map),
            "unique_artists": len(artist_map),
            "unique_albums": len(album_map),
            "new_artists": new_artists_count,
            "longest_streak_days": longest_streak,
            "current_streak_days": active_streak,
            "likes_count": likes_count,
            "playlists_count": playlists_count,
            "favorite_artists_count": favorite_artists_count,
        },
        "peak_day": peak_day,
        "top_tracks": top_tracks,
        "top_artists": top_artists,
        "top_albums": top_albums,
        "time_of_day": {
            "buckets": time_buckets,
            "vibe_label": vibe_labels[dominant_bucket],
        },
        "eras": eras,
    }
