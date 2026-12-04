"""LRU disk cache for resolved audio streams on the backend."""

from __future__ import annotations

import json
import os
from pathlib import Path
import threading
import time
from typing import Any, Iterator

import httpx

CACHE_DIR = Path(
    os.getenv("MINUSIC_AUDIO_CACHE_DIR", Path(__file__).resolve().parent.parent / "data" / "audio_cache")
)
MAX_CACHE_BYTES = max(64, int(os.getenv("MINUSIC_AUDIO_CACHE_MAX_MB", "5120"))) * 1024 * 1024
UNUSED_GRACE_SECONDS = max(60, int(os.getenv("MINUSIC_CACHE_UNUSED_GRACE_SECONDS", str(6 * 3600))))
CHECK_INTERVAL_SECONDS = max(30, int(os.getenv("MINUSIC_CACHE_CHECK_INTERVAL_SECONDS", "300")))

_CACHE_LOCK = threading.Lock()
_IN_PROGRESS: set[str] = set()
_USER_QUEUES: dict[str, tuple[float, list[str]]] = {}
_LAST_DESERVING_MAP: dict[str, dict[str, Any]] = {}
_LAST_SYNC_STATS: dict[str, Any] = {
    "last_checked_at": None,
    "deserving_count": 0,
    "retained": 0,
    "evicted_unused": 0,
    "evicted_capacity": 0,
    "warmed": 0,
}


def register_upcoming_queue(
    video_ids: list[str],
    owner_key: str = "default",
    ttl_seconds: float = 3600.0,
) -> list[str]:
    """Record the upcoming 3-4 queue tracks for an owner and return all active queue IDs."""
    clean = [v for v in dict.fromkeys(video_ids) if v][:4]
    now = time.time()
    with _CACHE_LOCK:
        _USER_QUEUES[owner_key] = (now + ttl_seconds, clean)
        return _collect_active_queues_locked(now)


def _collect_active_queues_locked(now: float) -> list[str]:
    expired = [k for k, (exp, _) in _USER_QUEUES.items() if exp <= now]
    for k in expired:
        _USER_QUEUES.pop(k, None)
    merged: list[str] = []
    seen: set[str] = set()
    for _, vids in _USER_QUEUES.values():
        for v in vids:
            if v not in seen:
                seen.add(v)
                merged.append(v)
    return merged


def get_active_upcoming_queue() -> list[str]:
    now = time.time()
    with _CACHE_LOCK:
        return _collect_active_queues_locked(now)


def is_cached(video_id: str) -> bool:
    data_file = _data_path(video_id)
    meta_file = _meta_path(video_id)
    if not data_file.exists() or not meta_file.exists():
        return False
    try:
        meta = json.loads(meta_file.read_text(encoding="utf-8"))
        size = data_file.stat().st_size
        return size > 0 and size == meta.get("size")
    except Exception:
        return False


def compute_deserving_tracks(candidates: dict[str, list[dict[str, Any]]]) -> dict[str, dict[str, Any]]:
    """Merge upcoming queue, recent repeat, most played, and top artist tracks into a priority map."""
    deserving: dict[str, dict[str, Any]] = {}

    def _add(vid: str, score: int, reason: str, play_count: int = 0) -> None:
        if not vid:
            return
        entry = deserving.setdefault(vid, {"score": 0, "reasons": [], "play_count": 0})
        entry["score"] += score
        if reason not in entry["reasons"]:
            entry["reasons"].append(reason)
        if play_count > entry["play_count"]:
            entry["play_count"] = play_count

    for vid in get_active_upcoming_queue():
        _add(vid, 100, "Upcoming Queue")

    for row in candidates.get("recent_repeat", []):
        pc = int(row.get("play_count") or 0)
        _add(str(row["video_id"]), 80 + min(pc, 20), "On Repeat", pc)

    for row in candidates.get("most_played", []):
        pc = int(row.get("play_count") or 0)
        _add(str(row["video_id"]), 60 + min(pc, 30), "Most Played", pc)

    for row in candidates.get("top_artist", []):
        pc = int(row.get("play_count") or 0)
        _add(str(row["video_id"]), 40 + min(pc, 20), "Top Artist", pc)

    return deserving


def get_last_sync_stats() -> dict[str, Any]:
    with _CACHE_LOCK:
        return dict(_LAST_SYNC_STATS)


def _data_path(video_id: str) -> Path:
    safe_id = "".join(c for c in video_id if c.isalnum() or c in "-_")
    return CACHE_DIR / f"{safe_id}.bin"


def _meta_path(video_id: str) -> Path:
    safe_id = "".join(c for c in video_id if c.isalnum() or c in "-_")
    return CACHE_DIR / f"{safe_id}.json"


def get_cached_audio(video_id: str) -> tuple[Path, str, int] | None:
    """Return (file_path, content_type, size_bytes) if cached, and touch mtime for LRU."""
    data_file = _data_path(video_id)
    meta_file = _meta_path(video_id)
    if not data_file.exists() or not meta_file.exists():
        return None
    try:
        meta = json.loads(meta_file.read_text(encoding="utf-8"))
        size = data_file.stat().st_size
        if size <= 0 or size != meta.get("size"):
            return None
        now = time.time()
        os.utime(data_file, (now, now))
        return data_file, str(meta.get("content_type") or "audio/webm"), size
    except Exception:
        return None


def iter_file_range(path: Path, start: int, end: int, chunk_size: int = 131072) -> Iterator[bytes]:
    with path.open("rb") as f:
        f.seek(start)
        remaining = end - start + 1
        while remaining > 0:
            chunk = f.read(min(chunk_size, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk


def begin_write(video_id: str) -> Path | None:
    """Claim exclusive write lock for caching a track; returns temp path or None if already writing."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    with _CACHE_LOCK:
        if video_id in _IN_PROGRESS or _data_path(video_id).exists():
            return None
        _IN_PROGRESS.add(video_id)
    return CACHE_DIR / f"{video_id}.{os.getpid()}.{threading.get_ident()}.tmp"


def commit_write(video_id: str, tmp_path: Path, content_type: str, expected_size: int | None) -> None:
    try:
        if not tmp_path.exists():
            return
        actual_size = tmp_path.stat().st_size
        if actual_size <= 0 or (expected_size is not None and actual_size != expected_size):
            tmp_path.unlink(missing_ok=True)
            return
        data_file = _data_path(video_id)
        meta_file = _meta_path(video_id)
        tmp_path.replace(data_file)
        meta_file.write_text(
            json.dumps({"content_type": content_type, "size": actual_size}),
            encoding="utf-8",
        )
        evict_if_needed()
    finally:
        with _CACHE_LOCK:
            _IN_PROGRESS.discard(video_id)


def abort_write(video_id: str, tmp_path: Path | None) -> None:
    try:
        if tmp_path and tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
    finally:
        with _CACHE_LOCK:
            _IN_PROGRESS.discard(video_id)


def _evict_to_capacity_locked(deserving_map: dict[str, dict[str, Any]]) -> int:
    if not CACHE_DIR.exists():
        return 0
    entries: list[tuple[int, int, float, int, Path]] = []
    total = 0
    for p in CACHE_DIR.glob("*.bin"):
        try:
            st = p.stat()
            vid = p.stem
            info = deserving_map.get(vid)
            is_deserving = 1 if info else 0
            score = int(info["score"]) if info else 0
            total += st.st_size
            entries.append((is_deserving, score, st.st_mtime, st.st_size, p))
        except OSError:
            continue
    if total <= MAX_CACHE_BYTES:
        return 0
    # Evict non-deserving oldest-accessed items first, then lowest-score deserving items
    entries.sort(key=lambda x: (x[0], x[1], x[2]))
    evicted = 0
    for _, _, _, size, bin_path in entries:
        if total <= MAX_CACHE_BYTES:
            break
        try:
            bin_path.unlink(missing_ok=True)
            bin_path.with_suffix(".json").unlink(missing_ok=True)
            total -= size
            evicted += 1
        except OSError:
            continue
    return evicted


def evict_if_needed() -> None:
    if not CACHE_DIR.exists():
        return
    with _CACHE_LOCK:
        _evict_to_capacity_locked(_LAST_DESERVING_MAP)


def reconcile_cache(
    deserving_map: dict[str, dict[str, Any]],
    unused_grace_seconds: float | None = None,
) -> dict[str, Any]:
    """Evaluate cached tracks: retain deserving or recently used tracks; auto-remove unused undeserving ones."""
    global _LAST_DESERVING_MAP
    grace = UNUSED_GRACE_SECONDS if unused_grace_seconds is None else max(0.0, float(unused_grace_seconds))
    now = time.time()
    retained = 0
    evicted_unused = 0

    with _CACHE_LOCK:
        _LAST_DESERVING_MAP = dict(deserving_map)
        if CACHE_DIR.exists():
            for p in list(CACHE_DIR.glob("*.bin")):
                try:
                    vid = p.stem
                    st = p.stat()
                    if vid in deserving_map:
                        retained += 1
                        continue
                    if (now - st.st_mtime) > grace:
                        p.unlink(missing_ok=True)
                        p.with_suffix(".json").unlink(missing_ok=True)
                        evicted_unused += 1
                    else:
                        retained += 1
                except OSError:
                    continue
        evicted_capacity = _evict_to_capacity_locked(deserving_map)
        retained = max(0, retained - evicted_capacity)
        _LAST_SYNC_STATS.update(
            {
                "last_checked_at": now,
                "deserving_count": len(deserving_map),
                "retained": retained,
                "evicted_unused": evicted_unused,
                "evicted_capacity": evicted_capacity,
            }
        )
        return dict(_LAST_SYNC_STATS)


def record_warmed_count(warmed: int) -> None:
    with _CACHE_LOCK:
        _LAST_SYNC_STATS["warmed"] = warmed


def cache_stream_to_disk(video_id: str, stream_info: dict[str, Any], timeout: float = 45.0) -> bool:
    """Download an upstream audio stream into the disk cache if not already present."""
    if is_cached(video_id):
        return True
    tmp_path = begin_write(video_id)
    if tmp_path is None:
        return is_cached(video_id)
    hdrs = dict(stream_info.get("http_headers") or {})
    content_type = str(stream_info.get("mime_type") or "audio/webm")
    expected_total: int | None = None
    try:
        with httpx.Client(follow_redirects=True, timeout=timeout) as client:
            with client.stream("GET", stream_info["url"], headers=hdrs) as resp:
                if resp.status_code >= 400:
                    abort_write(video_id, tmp_path)
                    return False
                content_type = resp.headers.get("content-type", content_type)
                cl = resp.headers.get("content-length")
                if cl:
                    try:
                        expected_total = int(cl)
                    except ValueError:
                        expected_total = None
                with tmp_path.open("wb") as f:
                    for chunk in resp.iter_bytes(chunk_size=131072):
                        f.write(chunk)
        commit_write(video_id, tmp_path, content_type, expected_total)
        return is_cached(video_id)
    except Exception:
        abort_write(video_id, tmp_path)
        return False


def list_cached_items() -> dict[str, object]:
    if not CACHE_DIR.exists():
        return {
            "items": [],
            "total_bytes": 0,
            "max_bytes": MAX_CACHE_BYTES,
            "sync_stats": get_last_sync_stats(),
        }
    with _CACHE_LOCK:
        deserving_snapshot = dict(_LAST_DESERVING_MAP)
        sync_stats = dict(_LAST_SYNC_STATS)
    items: list[dict[str, object]] = []
    total_bytes = 0
    for p in CACHE_DIR.glob("*.bin"):
        try:
            st = p.stat()
            vid = p.stem
            meta_file = _meta_path(vid)
            ctype = "audio/webm"
            if meta_file.exists():
                meta = json.loads(meta_file.read_text(encoding="utf-8"))
                ctype = str(meta.get("content_type") or ctype)
            total_bytes += st.st_size
            d_info = deserving_snapshot.get(vid)
            items.append(
                {
                    "video_id": vid,
                    "size_bytes": st.st_size,
                    "content_type": ctype,
                    "last_accessed": st.st_mtime,
                    "deserving": bool(d_info),
                    "reasons": list(d_info["reasons"]) if d_info else ["Recent Play (Grace)"],
                    "score": int(d_info["score"]) if d_info else 0,
                }
            )
        except Exception:
            continue
    items.sort(key=lambda x: float(x["last_accessed"]), reverse=True)
    return {
        "items": items,
        "total_bytes": total_bytes,
        "max_bytes": MAX_CACHE_BYTES,
        "sync_stats": sync_stats,
    }


def delete_cached_item(video_id: str) -> bool:
    bin_path = _data_path(video_id)
    meta_path = _meta_path(video_id)
    existed = bin_path.exists() or meta_path.exists()
    bin_path.unlink(missing_ok=True)
    meta_path.unlink(missing_ok=True)
    return existed
