"""FastAPI backend for Minusic."""

from __future__ import annotations

from contextlib import asynccontextmanager
import asyncio
import os
from pathlib import Path
import threading
from typing import Any

import anyio
from dotenv import load_dotenv
import httpx

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import audio_cache, auth, db, ytmusic_service

_http_client: httpx.AsyncClient | None = None


def run_smart_cache_cycle(warm_limit: int = 5) -> dict[str, Any]:
    """Evaluate LRU audio cache retention, remove unused undeserving songs, and warm top candidates."""
    candidates = db.get_smart_cache_candidates()
    deserving = audio_cache.compute_deserving_tracks(candidates)
    audio_cache.reconcile_cache(deserving)

    warmed = 0
    if warm_limit > 0:
        import time

        ranked = sorted(deserving.items(), key=lambda kv: int(kv[1]["score"]), reverse=True)
        for vid, _ in ranked:
            if warmed >= warm_limit:
                break
            if audio_cache.is_cached(vid):
                continue
            try:
                info = ytmusic_service.resolve_audio_stream(vid, False)
                if info and audio_cache.cache_stream_to_disk(vid, info):
                    warmed += 1
                    time.sleep(2.5)
            except Exception as exc:
                msg = str(exc)
                print(f"[smart_cache] failed warming {vid}: {msg}", flush=True)
                if "confirm you" in msg.lower() or "not a bot" in msg.lower():
                    # Stop this cycle immediately instead of hammering YouTube during a bot-check
                    break
                continue
    audio_cache.record_warmed_count(warmed)
    return audio_cache.get_last_sync_stats()


async def _smart_cache_maintenance_loop() -> None:
    await asyncio.sleep(15)
    while True:
        try:
            await anyio.to_thread.run_sync(run_smart_cache_cycle, 4)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            print(f"[smart_cache] maintenance error: {exc}", flush=True)
        await asyncio.sleep(audio_cache.CHECK_INTERVAL_SECONDS)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _http_client
    db.init_db()
    _http_client = httpx.AsyncClient(
        follow_redirects=True,
        timeout=30.0,
        limits=httpx.Limits(max_connections=40, max_keepalive_connections=20),
    )
    threading.Thread(target=lambda: ytmusic_service.get_discover(), daemon=True).start()
    cache_task = asyncio.create_task(_smart_cache_maintenance_loop())
    try:
        yield
    finally:
        cache_task.cancel()
        try:
            await cache_task
        except asyncio.CancelledError:
            pass
        await _http_client.aclose()
        _http_client = None


app = FastAPI(title="Minusic API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TrackPayload(BaseModel):
    video_id: str
    title: str
    artist: str
    album: str = ""
    duration: str = ""
    thumbnail: str = ""


class PlaylistCreate(BaseModel):
    name: str
    description: str = ""
    tracks: list[TrackPayload] = Field(default_factory=list)


class PlaylistReorderPayload(BaseModel):
    video_ids: list[str]


class ImportPlaylistPayload(BaseModel):
    url: str
    name: str = ""


class ArtistPayload(BaseModel):
    name: str
    thumbnail: str = ""


class RegisterPayload(BaseModel):
    username: str
    display_name: str = ""
    password: str


class LoginPayload(BaseModel):
    username: str
    password: str


class GoogleAuthPayload(BaseModel):
    credential: str


class SetPasswordPayload(BaseModel):
    new_password: str
    current_password: str = ""


class UpdateProfilePayload(BaseModel):
    display_name: str | None = None
    username: str | None = None


class PrefetchBatchPayload(BaseModel):
    video_ids: list[str]
    source: str = "general"
    owner: str = "default"


def _get_google_client_id() -> str:
    return os.getenv("MINUSIC_GOOGLE_CLIENT_ID", "").strip()


def get_current_user_id(authorization: str | None = Header(default=None)) -> str:
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        data = auth.verify_token(token)
        if data and data.get("uid"):
            user = db.get_user_by_id(data["uid"])
            if user:
                return user["id"]
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    if db.count_users() == 0:
        return "default"
    raise HTTPException(status_code=401, detail="Please sign in to access your library.")


def get_current_admin(authorization: str | None = Header(default=None)) -> str:
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        data = auth.verify_admin_token(token)
        if data and data.get("usr"):
            return str(data["usr"])
    raise HTTPException(status_code=401, detail="Admin authentication required.")


class AdminLoginPayload(BaseModel):
    username: str
    password: str


class AdminResetPasswordPayload(BaseModel):
    new_password: str = Field(..., min_length=6, max_length=128)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "app": "minusic"}


# --- Auth ---


@app.get("/api/auth/status")
def auth_status() -> dict[str, Any]:
    return {
        "has_users": db.count_users() > 0,
        "google_client_id": _get_google_client_id(),
    }


@app.post("/api/auth/google")
async def google_login(payload: GoogleAuthPayload) -> dict[str, Any]:
    client_id = _get_google_client_id()
    if not client_id:
        raise HTTPException(
            status_code=501,
            detail="Google Sign-In is not configured yet. Set MINUSIC_GOOGLE_CLIENT_ID on the server.",
        )

    client = _http_client or httpx.AsyncClient(timeout=10.0)
    owns_client = _http_client is None
    try:
        resp = await client.get(
            "https://oauth2.googleapis.com/tokeninfo",
            params={"id_token": payload.credential},
        )
    finally:
        if owns_client:
            await client.aclose()

    if resp.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid Google token.")

    info = resp.json()
    if info.get("aud") != client_id:
        raise HTTPException(status_code=401, detail="Google token audience mismatch.")
    if str(info.get("email_verified", "")).lower() != "true":
        raise HTTPException(status_code=401, detail="Google email is not verified.")

    user = db.get_or_create_google_user(
        google_sub=info["sub"],
        email=info.get("email", ""),
        display_name=info.get("name", "") or info.get("email", ""),
        avatar_url=info.get("picture", ""),
    )
    token = auth.create_token(user["id"], user["username"])
    return {"token": token, "user": user}


@app.post("/api/auth/register")
def register(payload: RegisterPayload) -> dict[str, Any]:
    username = payload.username.strip().lower()
    if len(username) < 2 or " " in username:
        raise HTTPException(status_code=400, detail="Username must be at least 2 characters with no spaces.")
    if len(payload.password) < 4:
        raise HTTPException(status_code=400, detail="Password must be at least 4 characters.")
    if db.get_user_by_username(username):
        raise HTTPException(status_code=409, detail="That username is already taken.")
    user = db.create_user(username, payload.display_name or username, auth.hash_password(payload.password))
    token = auth.create_token(user["id"], user["username"])
    return {"token": token, "user": user}


@app.post("/api/auth/login")
def login(payload: LoginPayload) -> dict[str, Any]:
    row = db.get_user_by_username(payload.username)
    if not row or not auth.verify_password(payload.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid username or password.")
    user = {k: v for k, v in row.items() if k != "password_hash"}
    token = auth.create_token(user["id"], user["username"])
    return {"token": token, "user": user}


@app.get("/api/auth/me")
def me(user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    if user_id == "default":
        return {"user": None}
    user = db.get_user_by_id(user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User not found.")
    return {"user": user}


@app.post("/api/auth/password")
def set_app_password(
    payload: SetPasswordPayload, user_id: str = Depends(get_current_user_id)
) -> dict[str, Any]:
    if user_id == "default":
        raise HTTPException(status_code=401, detail="Please sign in first.")
    if len(payload.new_password) < 4:
        raise HTTPException(status_code=400, detail="App password must be at least 4 characters.")

    existing_hash = db.get_user_password_hash(user_id)
    if existing_hash:
        if not payload.current_password or not auth.verify_password(
            payload.current_password, existing_hash
        ):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")

    db.update_user_password(user_id, auth.hash_password(payload.new_password))
    return {"updated": True, "user": db.get_user_by_id(user_id)}


@app.patch("/api/auth/profile")
def update_profile(
    payload: UpdateProfilePayload, user_id: str = Depends(get_current_user_id)
) -> dict[str, Any]:
    if user_id == "default":
        raise HTTPException(status_code=401, detail="Please sign in first.")
    clean_user = None
    if payload.username is not None:
        clean_user = payload.username.strip().lower()
        if len(clean_user) < 2 or " " in clean_user:
            raise HTTPException(
                status_code=400, detail="Username must be at least 2 characters with no spaces."
            )
    if payload.display_name is not None and not payload.display_name.strip():
        raise HTTPException(status_code=400, detail="Display name cannot be empty.")
    try:
        user = db.update_user_profile(
            user_id, display_name=payload.display_name, username=clean_user
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"user": user}


# --- Discovery & Search ---


@app.get("/api/discover")
def discover() -> dict[str, Any]:
    return ytmusic_service.get_discover()


@app.get("/api/moods/{params}")
def mood_playlists(params: str) -> dict[str, Any]:
    return {"items": ytmusic_service.get_mood_playlists(params)}


@app.get("/api/search")
def search(
    q: str = Query(..., min_length=1),
    filter: str = Query("songs"),
    limit: int = Query(25, ge=1, le=50),
) -> dict[str, Any]:
    return ytmusic_service.search_music(q, filter_type=filter, limit=limit)


@app.get("/api/ytm/playlist/{browse_id}")
def ytm_playlist(browse_id: str) -> dict[str, Any]:
    try:
        return ytmusic_service.get_ytm_playlist(browse_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Couldn't load this playlist: {exc}") from exc


@app.get("/api/ytm/album/{browse_id}")
def ytm_album(browse_id: str) -> dict[str, Any]:
    try:
        return ytmusic_service.get_ytm_album(browse_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Couldn't load this album: {exc}") from exc


@app.get("/api/radio/{video_id}")
def radio(video_id: str, authorization: str | None = Header(default=None)) -> dict[str, Any]:
    try:
        uid = "default"
        if authorization and authorization.lower().startswith("bearer "):
            data = auth.verify_token(authorization.split(" ", 1)[1].strip())
            if data and data.get("uid"):
                uid = data["uid"]
        likes = db.list_likes(user_id=uid)
        history = db.get_recent_history(limit=6, user_id=uid)
        seeds: list[str] = []
        for item in [*likes[:4], *history[:4]]:
            vid = item.get("video_id")
            if vid and vid != video_id and vid not in seeds:
                seeds.append(vid)
        return ytmusic_service.get_radio(video_id, taste_seeds=seeds[:2])
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Couldn't load radio: {exc}") from exc


@app.get("/api/track/{video_id}")
def get_track(video_id: str) -> dict[str, Any]:
    try:
        track = ytmusic_service.get_track(video_id)
        if not track:
            raise HTTPException(status_code=404, detail="Track not found")
        return track
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Couldn't load track: {exc}") from exc


@app.get("/api/lyrics/{browse_id}")
def lyrics(browse_id: str) -> dict[str, Any]:
    try:
        return ytmusic_service.get_lyrics(browse_id)
    except Exception as exc:
        raise HTTPException(status_code=404, detail=f"Lyrics unavailable: {exc}") from exc


@app.get("/api/lyrics-search")
def lyrics_search(title: str = Query(...), artist: str = Query("")) -> dict[str, Any]:
    return ytmusic_service.find_lyrics_fallback(title=title, artist=artist)


# --- Audio Streaming Proxy (supports HTTP Range for instant seeking) ---


@app.post("/api/prefetch/{video_id}")
async def prefetch_audio(video_id: str) -> dict[str, bool]:
    try:
        res = await anyio.to_thread.run_sync(ytmusic_service.resolve_audio_stream, video_id, False)
        return {"prefetched": bool(res)}
    except Exception:
        return {"prefetched": False}


@app.post("/api/prefetch-batch")
async def prefetch_batch(payload: PrefetchBatchPayload) -> dict[str, int]:
    """Warm up to 5 uncached tracks (and disk-cache upcoming 3-4 queue tracks) in parallel."""
    is_queue = payload.source == "queue"
    if is_queue:
        audio_cache.register_upcoming_queue(payload.video_ids[:4], owner_key=payload.owner or "default")
    targets = [
        vid
        for vid in payload.video_ids[:5]
        if vid and (vid not in ytmusic_service._STREAM_CACHE or (is_queue and not audio_cache.is_cached(vid)))
    ]
    if not targets:
        return {"warmed": 0}
    warmed = 0

    def _warm_sync(vid: str) -> bool:
        res = ytmusic_service.resolve_audio_stream(vid, False)
        if not res:
            return False
        if is_queue and not audio_cache.is_cached(vid):
            audio_cache.cache_stream_to_disk(vid, res)
        return True

    async def _warm_one(vid: str) -> None:
        nonlocal warmed
        try:
            ok = await anyio.to_thread.run_sync(_warm_sync, vid)
            if ok:
                warmed += 1
        except Exception:
            pass

    async with anyio.create_task_group() as tg:
        for vid in targets:
            tg.start_soon(_warm_one, vid)
    return {"warmed": warmed}


def _parse_byte_range(range_header: str, total_size: int) -> tuple[int, int] | None:
    if not range_header or not range_header.startswith("bytes="):
        return None
    spec = range_header[len("bytes=") :].split(",")[0].strip()
    if "-" not in spec:
        return None
    start_s, end_s = spec.split("-", 1)
    try:
        if not start_s:
            suffix = int(end_s)
            if suffix <= 0:
                return None
            start = max(0, total_size - suffix)
            end = total_size - 1
        else:
            start = int(start_s)
            end = int(end_s) if end_s else total_size - 1
            end = min(end, total_size - 1)
        if start < 0 or start > end or start >= total_size:
            return None
        return start, end
    except ValueError:
        return None


@app.get("/api/stream/{video_id}")
async def stream_audio(
    video_id: str,
    request: Request,
    refresh: int = Query(default=0),
):
    range_header = request.headers.get("range")
    if not refresh:
        cached = audio_cache.get_cached_audio(video_id)
        if cached:
            file_path, ctype, total_size = cached
            parsed_range = _parse_byte_range(range_header, total_size) if range_header else None
            if parsed_range:
                start, end = parsed_range
                length = end - start + 1
                headers = {
                    "Accept-Ranges": "bytes",
                    "Content-Length": str(length),
                    "Content-Range": f"bytes {start}-{end}/{total_size}",
                    "Cache-Control": "no-store",
                    "X-Minusic-Cache": "HIT",
                }
                return StreamingResponse(
                    audio_cache.iter_file_range(file_path, start, end),
                    status_code=206,
                    headers=headers,
                    media_type=ctype,
                )
            headers = {
                "Accept-Ranges": "bytes",
                "Content-Length": str(total_size),
                "Cache-Control": "no-store",
                "X-Minusic-Cache": "HIT",
            }
            return StreamingResponse(
                audio_cache.iter_file_range(file_path, 0, total_size - 1),
                status_code=200,
                headers=headers,
                media_type=ctype,
            )

    if refresh:
        ytmusic_service._STREAM_CACHE.pop(video_id, None)
    try:
        stream_info = await anyio.to_thread.run_sync(ytmusic_service.resolve_audio_stream, video_id)
    except Exception as exc:
        print(f"[stream_audio] yt-dlp failed for {video_id}: {exc}", flush=True)
        raise HTTPException(status_code=502, detail=f"Couldn't resolve audio stream: {exc}") from exc

    client = _http_client or httpx.AsyncClient(follow_redirects=True, timeout=30.0)
    owns_client = _http_client is None

    async def _open_upstream(info: dict[str, Any]):
        hdrs = dict(info.get("http_headers") or {})
        if range_header:
            hdrs["Range"] = range_header
        req = client.build_request("GET", info["url"], headers=hdrs)
        return await client.send(req, stream=True)

    upstream_resp = None
    try:
        upstream_resp = await _open_upstream(stream_info)
    except Exception:
        upstream_resp = None

    # If cached URL expired early or upstream dropped connection, clear cache and retry once
    if upstream_resp is None or upstream_resp.status_code in (403, 410) or upstream_resp.status_code >= 500:
        if upstream_resp is not None:
            await upstream_resp.aclose()
        ytmusic_service._STREAM_CACHE.pop(video_id, None)
        try:
            stream_info = await anyio.to_thread.run_sync(ytmusic_service.resolve_audio_stream, video_id)
            upstream_resp = await _open_upstream(stream_info)
        except Exception as exc:
            if owns_client:
                await client.aclose()
            raise HTTPException(status_code=502, detail=f"Audio upstream error: {exc}") from exc

    if upstream_resp.status_code >= 400:
        await upstream_resp.aclose()
        if owns_client:
            await client.aclose()
        raise HTTPException(status_code=502, detail="Audio upstream returned an error")

    resp_headers: dict[str, str] = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "X-Minusic-Cache": "MISS",
    }
    for h in ("content-length", "content-range"):
        if h in upstream_resp.headers:
            resp_headers[h.title()] = upstream_resp.headers[h]

    content_type = upstream_resp.headers.get("content-type", stream_info["mime_type"])
    is_full_from_start = (
        not range_header or range_header.strip().lower() in ("bytes=0-", "bytes=0-end")
    ) and (
        upstream_resp.status_code == 200
        or (upstream_resp.headers.get("content-range", "").startswith("bytes 0-"))
    )
    expected_total: int | None = None
    if upstream_resp.status_code == 200 and upstream_resp.headers.get("content-length"):
        try:
            expected_total = int(upstream_resp.headers["content-length"])
        except ValueError:
            expected_total = None
    elif "/" in upstream_resp.headers.get("content-range", ""):
        try:
            expected_total = int(upstream_resp.headers["content-range"].split("/")[-1])
        except ValueError:
            expected_total = None

    tmp_path = audio_cache.begin_write(video_id) if is_full_from_start else None

    async def body_iterator():
        tmp_file = tmp_path.open("wb") if tmp_path else None
        completed = False
        try:
            async for chunk in upstream_resp.aiter_bytes(chunk_size=131072):
                if tmp_file is not None:
                    tmp_file.write(chunk)
                yield chunk
            completed = True
        finally:
            if tmp_file is not None:
                tmp_file.close()
            if tmp_path is not None:
                if completed:
                    audio_cache.commit_write(video_id, tmp_path, content_type, expected_total)
                else:
                    audio_cache.abort_write(video_id, tmp_path)
            await upstream_resp.aclose()
            if owns_client:
                await client.aclose()

    return StreamingResponse(
        body_iterator(),
        status_code=upstream_resp.status_code,
        headers=resp_headers,
        media_type=content_type,
    )


# --- Personal Library (SQLite, scoped per user) ---


@app.get("/api/library/likes")
def get_likes(user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    return {"tracks": db.list_likes(user_id=user_id)}


@app.post("/api/library/likes")
def like_track(track: TrackPayload, user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    return db.add_like(track.model_dump(), user_id=user_id)


@app.delete("/api/library/likes/{video_id}")
def unlike_track(video_id: str, user_id: str = Depends(get_current_user_id)) -> dict[str, bool]:
    return {"removed": db.remove_like(video_id, user_id=user_id)}


@app.get("/api/library/playlists")
def get_playlists(user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    return {"playlists": db.list_playlists(user_id=user_id)}


@app.post("/api/library/playlists")
def create_playlist(payload: PlaylistCreate, user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    if not payload.name.strip():
        raise HTTPException(status_code=400, detail="Playlist name cannot be empty")
    pl = db.create_playlist(payload.name, payload.description, user_id=user_id)
    if payload.tracks:
        added = db.add_tracks_to_playlist_batch(
            pl["id"], [t.model_dump() for t in payload.tracks], user_id=user_id
        )
        pl["track_count"] = added
    return pl


@app.post("/api/library/import")
def import_playlist(payload: ImportPlaylistPayload, user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    try:
        imported = ytmusic_service.import_playlist_from_url(payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Couldn't import playlist: {exc}") from exc

    name = payload.name.strip() or imported["title"]
    pl = db.create_playlist(name, imported["description"], user_id=user_id)
    for track in imported["tracks"]:
        db.add_track_to_playlist(pl["id"], track, user_id=user_id)
    pl["track_count"] = len(imported["tracks"])
    return {
        "playlist": pl,
        "imported_count": len(imported["tracks"]),
        "total_found": imported["total_found"],
    }


@app.get("/api/library/playlists/{playlist_id}")
def get_playlist_detail(playlist_id: str, user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    pl = db.get_playlist(playlist_id, user_id=user_id)
    if not pl:
        raise HTTPException(status_code=404, detail="Playlist not found")
    return pl


@app.get("/api/shared/playlists/{playlist_id}")
def get_shared_playlist(playlist_id: str) -> dict[str, Any]:
    pl = db.get_shared_playlist(playlist_id)
    if not pl:
        raise HTTPException(status_code=404, detail="Shared playlist not found")
    return pl


@app.delete("/api/library/playlists/{playlist_id}")
def delete_playlist(playlist_id: str, user_id: str = Depends(get_current_user_id)) -> dict[str, bool]:
    if not db.delete_playlist(playlist_id, user_id=user_id):
        raise HTTPException(status_code=404, detail="Playlist not found")
    return {"deleted": True}


@app.post("/api/library/playlists/{playlist_id}/tracks")
def add_playlist_track(
    playlist_id: str, track: TrackPayload, user_id: str = Depends(get_current_user_id)
) -> dict[str, bool]:
    if not db.add_track_to_playlist(playlist_id, track.model_dump(), user_id=user_id):
        raise HTTPException(status_code=404, detail="Playlist not found")
    return {"added": True}


@app.delete("/api/library/playlists/{playlist_id}/tracks/{video_id}")
def remove_playlist_track(
    playlist_id: str, video_id: str, user_id: str = Depends(get_current_user_id)
) -> dict[str, bool]:
    return {"removed": db.remove_track_from_playlist(playlist_id, video_id, user_id=user_id)}


@app.put("/api/library/playlists/{playlist_id}/reorder")
def reorder_playlist_tracks(
    playlist_id: str,
    payload: PlaylistReorderPayload,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, bool]:
    if not db.reorder_playlist_tracks(playlist_id, payload.video_ids, user_id=user_id):
        raise HTTPException(status_code=404, detail="Playlist not found")
    return {"ok": True}


class CollaboratorPayload(BaseModel):
    username: str


@app.post("/api/library/playlists/{playlist_id}/collaborators")
def add_collaborator(
    playlist_id: str,
    payload: CollaboratorPayload,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    if user_id == "default":
        raise HTTPException(status_code=401, detail="Please sign in first.")
    try:
        collab = db.add_playlist_collaborator(playlist_id, user_id, payload.username)
        return {"collaborator": collab}
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.delete("/api/library/playlists/{playlist_id}/collaborators/{target_user_id}")
def remove_collaborator(
    playlist_id: str,
    target_user_id: str,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, bool]:
    if user_id == "default":
        raise HTTPException(status_code=401, detail="Please sign in first.")
    try:
        removed = db.remove_playlist_collaborator(playlist_id, user_id, target_user_id)
        if not removed:
            raise HTTPException(status_code=404, detail="Collaborator not found")
        return {"removed": True}
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@app.post("/api/library/blends")
def create_blend(
    payload: CollaboratorPayload,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    if user_id == "default":
        raise HTTPException(status_code=401, detail="Please sign in first.")
    try:
        return db.create_blend(user_id, payload.username)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/library/blends/{playlist_id}/refresh")
def refresh_blend(
    playlist_id: str,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    if user_id == "default":
        raise HTTPException(status_code=401, detail="Please sign in first.")
    res = db.refresh_blend(playlist_id, user_id)
    if not res:
        raise HTTPException(status_code=404, detail="Blend not found")
    return res


@app.get("/api/library/history")
def get_history(user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    return {"tracks": db.get_recent_history(user_id=user_id)}


class HistoryProgressPayload(BaseModel):
    played_seconds: int = Field(..., ge=0, le=86400)


@app.post("/api/library/history")
def post_history(track: TrackPayload, user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    history_id = db.record_history(track.model_dump(), user_id=user_id)
    return {"recorded": True, "id": history_id}


@app.patch("/api/library/history/{history_id}")
def patch_history_progress(
    history_id: int,
    payload: HistoryProgressPayload,
    user_id: str = Depends(get_current_user_id),
) -> dict[str, bool]:
    updated = db.update_history_progress(history_id, payload.played_seconds, user_id=user_id)
    return {"updated": updated}


@app.get("/api/library/stats")
def get_listening_stats(
    period: str = Query(default="all", pattern="^(all|7d|30d|year)$"),
    user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    stats = db.get_user_listening_stats(user_id=user_id, period=period)
    if stats.get("top_artists"):
        top = stats["top_artists"][0]
        artist_photo = ytmusic_service.get_artist_thumbnail(top["artist"])
        if artist_photo:
            top["thumbnail"] = artist_photo
    return stats


# --- Favorite Artists & Artist Mixes ---


@app.get("/api/library/artists")
def get_artists(user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    return {"artists": db.get_top_artists(limit=8, user_id=user_id)}


@app.post("/api/library/artists")
def add_artist(payload: ArtistPayload, user_id: str = Depends(get_current_user_id)) -> dict[str, Any]:
    if not payload.name.strip():
        raise HTTPException(status_code=400, detail="Artist name cannot be empty")
    return db.add_favorite_artist(payload.name, payload.thumbnail, user_id=user_id)


@app.delete("/api/library/artists/{artist_name}")
def remove_artist(artist_name: str, user_id: str = Depends(get_current_user_id)) -> dict[str, bool]:
    return {"removed": db.remove_favorite_artist(artist_name, user_id=user_id)}


@app.get("/api/artist")
def artist_profile(
    browse_id: str = Query(default=""),
    name: str = Query(default=""),
) -> dict[str, Any]:
    if not browse_id.strip() and not name.strip():
        raise HTTPException(status_code=400, detail="Provide browse_id or name")
    try:
        return ytmusic_service.get_artist_profile(browse_id=browse_id, artist_name=name)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Couldn't load artist profile: {exc}") from exc


@app.get("/api/artist-mix/{artist_name}")
def artist_mix(artist_name: str) -> dict[str, Any]:
    try:
        return ytmusic_service.get_artist_mix(artist_name)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Couldn't load artist mix: {exc}") from exc


# --- Admin Dashboard ---


@app.post("/api/admin/login")
def admin_login(payload: AdminLoginPayload) -> dict[str, Any]:
    ok, err = auth.verify_admin_credentials(payload.username, payload.password)
    if not ok:
        status = 503 if "not configured" in err.lower() else 401
        raise HTTPException(status_code=status, detail=err)
    username = payload.username.strip() or "admin"
    return {
        "token": auth.create_admin_token(username),
        "admin": {"username": username},
    }


@app.get("/api/admin/me")
def admin_me(admin_user: str = Depends(get_current_admin)) -> dict[str, Any]:
    return {"admin": {"username": admin_user}}


@app.get("/api/admin/overview")
def admin_overview(_admin: str = Depends(get_current_admin)) -> dict[str, Any]:
    data = db.admin_overview()
    data["runtime"] = {
        "google_oauth_enabled": bool(_get_google_client_id()),
        "yt_cookies_configured": bool(os.getenv("MINUSIC_YT_COOKIES_B64", "").strip()),
        "max_concurrent_extractions": os.getenv("MINUSIC_MAX_CONCURRENT_EXTRACTIONS", "1"),
    }
    return data


@app.get("/api/admin/users")
def admin_users(
    q: str = Query(default=""),
    sort: str = Query(default="recent"),
    _admin: str = Depends(get_current_admin),
) -> dict[str, Any]:
    users = db.admin_list_users(search=q, sort=sort)
    return {"users": users, "total": len(users)}


@app.get("/api/admin/users/{user_id}")
def admin_user_detail(user_id: str, _admin: str = Depends(get_current_admin)) -> dict[str, Any]:
    detail = db.admin_get_user_detail(user_id)
    if not detail:
        raise HTTPException(status_code=404, detail="User not found.")
    return detail


@app.post("/api/admin/users/{user_id}/reset-password")
def admin_reset_password(
    user_id: str,
    payload: AdminResetPasswordPayload,
    _admin: str = Depends(get_current_admin),
) -> dict[str, Any]:
    user = db.get_user_by_id(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    db.update_user_password(user_id, auth.hash_password(payload.new_password))
    return {"ok": True}


@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(user_id: str, _admin: str = Depends(get_current_admin)) -> dict[str, Any]:
    deleted = db.admin_delete_user(user_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="User not found.")
    return {"ok": True}


@app.get("/api/admin/activity")
def admin_activity(
    limit: int = Query(default=80, ge=1, le=200),
    user_id: str | None = Query(default=None),
    q: str = Query(default=""),
    _admin: str = Depends(get_current_admin),
) -> dict[str, Any]:
    events = db.admin_recent_activity(limit=limit, user_id=user_id, search=q)
    return {"events": events}


@app.get("/api/admin/analytics")
def admin_analytics(
    limit: int = Query(default=12, ge=1, le=50),
    _admin: str = Depends(get_current_admin),
) -> dict[str, Any]:
    return db.admin_top_content(limit=limit)


@app.get("/api/admin/cache")
def admin_audio_cache(_admin: str = Depends(get_current_admin)) -> dict[str, Any]:
    from datetime import datetime, timezone

    if audio_cache.get_last_sync_stats().get("last_checked_at") is None:
        candidates = db.get_smart_cache_candidates()
        deserving = audio_cache.compute_deserving_tracks(candidates)
        audio_cache.reconcile_cache(deserving)

    raw = audio_cache.list_cached_items()
    items = raw["items"]
    vids = [str(it["video_id"]) for it in items]
    meta_map = db.admin_lookup_tracks_metadata(vids)
    enriched = []
    for it in items:
        vid = str(it["video_id"])
        m = meta_map.get(vid, {})
        ts = datetime.fromtimestamp(float(it["last_accessed"]), tz=timezone.utc).isoformat()
        enriched.append(
            {
                "video_id": vid,
                "title": m.get("title", vid),
                "artist": m.get("artist", ""),
                "thumbnail": m.get("thumbnail", ""),
                "play_count": m.get("play_count", 0),
                "size_bytes": it["size_bytes"],
                "content_type": it["content_type"],
                "last_accessed": ts,
                "deserving": bool(it.get("deserving")),
                "reasons": list(it.get("reasons") or []),
                "score": int(it.get("score") or 0),
            }
        )
    return {
        "items": enriched,
        "total_bytes": raw["total_bytes"],
        "max_bytes": raw["max_bytes"],
        "sync_stats": raw.get("sync_stats"),
    }


@app.post("/api/admin/cache/sync")
async def admin_sync_audio_cache(_admin: str = Depends(get_current_admin)) -> dict[str, Any]:
    stats = await anyio.to_thread.run_sync(run_smart_cache_cycle, 30)
    return {"stats": stats}


@app.delete("/api/admin/cache/{video_id}")
def admin_delete_cache_item(video_id: str, _admin: str = Depends(get_current_admin)) -> dict[str, bool]:
    deleted = audio_cache.delete_cached_item(video_id)
    return {"deleted": deleted}
