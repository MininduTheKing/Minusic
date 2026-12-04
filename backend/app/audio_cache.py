"""LRU disk cache for resolved audio streams on the backend."""

from __future__ import annotations

import json
import os
from pathlib import Path
import threading
import time
from typing import Iterator

CACHE_DIR = Path(
    os.getenv("MINUSIC_AUDIO_CACHE_DIR", Path(__file__).resolve().parent.parent / "data" / "audio_cache")
)
MAX_CACHE_BYTES = max(64, int(os.getenv("MINUSIC_AUDIO_CACHE_MAX_MB", "5120"))) * 1024 * 1024

_CACHE_LOCK = threading.Lock()
_IN_PROGRESS: set[str] = set()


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


def evict_if_needed() -> None:
    if not CACHE_DIR.exists():
        return
    with _CACHE_LOCK:
        entries: list[tuple[float, int, Path]] = []
        total = 0
        for p in CACHE_DIR.glob("*.bin"):
            try:
                st = p.stat()
                total += st.st_size
                entries.append((st.st_mtime, st.st_size, p))
            except OSError:
                continue
        if total <= MAX_CACHE_BYTES:
            return
        entries.sort(key=lambda x: x[0])  # oldest mtime first
        for _, size, bin_path in entries:
            if total <= MAX_CACHE_BYTES:
                break
            try:
                bin_path.unlink(missing_ok=True)
                bin_path.with_suffix(".json").unlink(missing_ok=True)
                total -= size
            except OSError:
                continue


def list_cached_items() -> dict[str, object]:
    if not CACHE_DIR.exists():
        return {"items": [], "total_bytes": 0, "max_bytes": MAX_CACHE_BYTES}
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
            items.append(
                {
                    "video_id": vid,
                    "size_bytes": st.st_size,
                    "content_type": ctype,
                    "last_accessed": st.st_mtime,
                }
            )
        except Exception:
            continue
    items.sort(key=lambda x: float(x["last_accessed"]), reverse=True)
    return {"items": items, "total_bytes": total_bytes, "max_bytes": MAX_CACHE_BYTES}


def delete_cached_item(video_id: str) -> bool:
    bin_path = _data_path(video_id)
    meta_path = _meta_path(video_id)
    existed = bin_path.exists() or meta_path.exists()
    bin_path.unlink(missing_ok=True)
    meta_path.unlink(missing_ok=True)
    return existed
