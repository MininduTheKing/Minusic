"""Tests for Minusic backend API."""

from pathlib import Path
import os

from fastapi.testclient import TestClient

from app import db
from app.main import app


def setup_function(fn):
    test_db = Path(__file__).resolve().parent / "test_minusic.db"
    if test_db.exists():
        test_db.unlink()
    db.DB_PATH = test_db
    db.init_db()


def teardown_function(fn):
    test_db = Path(__file__).resolve().parent / "test_minusic.db"
    if test_db.exists():
        test_db.unlink()


def test_health():
    with TestClient(app) as client:
        res = client.get("/api/health")
        assert res.status_code == 200
        assert res.json() == {"status": "ok", "app": "minusic"}


def test_library_likes_and_playlists():
    with TestClient(app) as client:
        track = {
            "video_id": "dQw4w9WgXcQ",
            "title": "Test Track",
            "artist": "Test Artist",
            "album": "Test Album",
            "duration": "3:33",
            "thumbnail": "",
        }
        # Like a song
        r = client.post("/api/library/likes", json=track)
        assert r.status_code == 200
        likes = client.get("/api/library/likes").json()["tracks"]
        assert len(likes) == 1
        assert likes[0]["video_id"] == "dQw4w9WgXcQ"

        # Create playlist and add track
        pl = client.post("/api/library/playlists", json={"name": "Quiet Dusk", "description": "Calm"}).json()
        pid = pl["id"]
        r = client.post(f"/api/library/playlists/{pid}/tracks", json=track)
        assert r.status_code == 200

        detail = client.get(f"/api/library/playlists/{pid}").json()
        assert detail["name"] == "Quiet Dusk"
        assert len(detail["tracks"]) == 1

        # Remove track and unlike
        client.delete(f"/api/library/playlists/{pid}/tracks/dQw4w9WgXcQ")
        assert len(client.get(f"/api/library/playlists/{pid}").json()["tracks"]) == 0
        client.delete("/api/library/likes/dQw4w9WgXcQ")
        assert len(client.get("/api/library/likes").json()["tracks"]) == 0


def test_multi_user_account_isolation():
    with TestClient(app) as client:
        # Register User A
        res_a = client.post(
            "/api/auth/register",
            json={"username": "alice", "display_name": "Alice", "password": "secret123"},
        )
        assert res_a.status_code == 200
        token_a = res_a.json()["token"]
        headers_a = {"Authorization": f"Bearer {token_a}"}

        # Register User B
        res_b = client.post(
            "/api/auth/register",
            json={"username": "bob", "display_name": "Bob", "password": "secret456"},
        )
        assert res_b.status_code == 200
        token_b = res_b.json()["token"]
        headers_b = {"Authorization": f"Bearer {token_b}"}

        # Unauthenticated library access is rejected once users exist
        assert client.get("/api/library/likes").status_code == 401

        # Alice likes a song and creates a playlist
        track = {"video_id": "abc123", "title": "Forest Rain", "artist": "Calm", "duration": "2:30"}
        assert client.post("/api/library/likes", json=track, headers=headers_a).status_code == 200
        assert client.post("/api/library/playlists", json={"name": "Alice Mix"}, headers=headers_a).status_code == 200

        # Bob's library should be completely empty and private
        assert client.get("/api/library/likes", headers=headers_b).json()["tracks"] == []
        assert client.get("/api/library/playlists", headers=headers_b).json()["playlists"] == []
        assert len(client.get("/api/library/likes", headers=headers_a).json()["tracks"]) == 1

        # Bob cannot change his username to Alice's username
        dup = client.patch("/api/auth/profile", json={"username": "alice"}, headers=headers_b)
        assert dup.status_code == 409

        # Bob can change his username to a unique one
        ok = client.patch("/api/auth/profile", json={"username": "bobby99"}, headers=headers_b)
        assert ok.status_code == 200
        assert ok.json()["user"]["username"] == "bobby99"


def test_live_search_and_stream_resolution():
    with TestClient(app) as client:
        res = client.get("/api/search", params={"q": "lofi chill beats", "filter": "songs", "limit": 5})
        assert res.status_code == 200
        items = res.json()["items"]
        assert len(items) > 0
        first = items[0]
        assert first["video_id"]
        assert first["title"]

        # Verify audio stream headers via Range request (first 1KB)
        stream_res = client.get(f"/api/stream/{first['video_id']}", headers={"Range": "bytes=0-1023"})
        assert stream_res.status_code in (200, 206)
        assert stream_res.headers.get("content-type", "").startswith("audio/")
        assert len(stream_res.content) > 0
