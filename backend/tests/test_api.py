"""Tests for Minusic backend API."""

from pathlib import Path
import os

from fastapi.testclient import TestClient

from app import audio_cache, db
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


def test_admin_dashboard_endpoints(monkeypatch):
    with TestClient(app) as client:
        # Unconfigured admin returns 503
        monkeypatch.delenv("MINUSIC_ADMIN_PASSWORD", raising=False)
        res = client.post("/api/admin/login", json={"username": "admin", "password": "pw"})
        assert res.status_code == 503

        # Configure admin credentials
        monkeypatch.setenv("MINUSIC_ADMIN_USERNAME", "boss")
        monkeypatch.setenv("MINUSIC_ADMIN_PASSWORD", "supersecret99")

        # Register a regular user & record activity
        reg = client.post(
            "/api/auth/register",
            json={"username": "listener1", "display_name": "Listener One", "password": "userpass1"},
        )
        assert reg.status_code == 200
        user_token = reg.json()["token"]
        user_id = reg.json()["user"]["id"]
        user_headers = {"Authorization": f"Bearer {user_token}"}

        track = {"video_id": "vid1", "title": "Night Walk", "artist": "LoFi", "duration": "2:10"}
        assert client.post("/api/library/history", json=track, headers=user_headers).status_code == 200
        assert client.post("/api/library/likes", json=track, headers=user_headers).status_code == 200
        assert client.post("/api/library/playlists", json={"name": "Late Night"}, headers=user_headers).status_code == 200

        # Regular user token cannot access admin endpoints
        assert client.get("/api/admin/overview", headers=user_headers).status_code == 401

        # Wrong admin password rejected
        bad = client.post("/api/admin/login", json={"username": "boss", "password": "wrong"})
        assert bad.status_code == 401

        # Valid admin login
        login = client.post("/api/admin/login", json={"username": "boss", "password": "supersecret99"})
        assert login.status_code == 200
        admin_token = login.json()["token"]
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        assert client.get("/api/admin/me", headers=admin_headers).json()["admin"]["username"] == "boss"

        overview = client.get("/api/admin/overview", headers=admin_headers).json()
        assert overview["users"]["total"] == 1
        assert overview["streams"]["total"] == 1
        assert overview["library"]["playlists"] == 1
        assert overview["library"]["likes"] == 1
        assert len(overview["daily_activity"]) == 14

        users_res = client.get("/api/admin/users", headers=admin_headers).json()
        assert users_res["total"] == 1
        assert users_res["users"][0]["username"] == "listener1"
        assert users_res["users"][0]["plays_count"] == 1

        detail = client.get(f"/api/admin/users/{user_id}", headers=admin_headers).json()
        assert detail["user"]["username"] == "listener1"
        assert len(detail["recent_plays"]) == 1
        assert len(detail["playlists"]) == 1

        activity = client.get("/api/admin/activity", headers=admin_headers).json()
        assert len(activity["events"]) >= 3

        analytics = client.get("/api/admin/analytics", headers=admin_headers).json()
        assert analytics["top_tracks"][0]["video_id"] == "vid1"

        # Reset user password as admin and verify login with new password
        rp = client.post(
            f"/api/admin/users/{user_id}/reset-password",
            json={"new_password": "newuserpass2"},
            headers=admin_headers,
        )
        assert rp.status_code == 200
        assert (
            client.post("/api/auth/login", json={"username": "listener1", "password": "newuserpass2"}).status_code
            == 200
        )

        # Delete user as admin
        assert client.delete(f"/api/admin/users/{user_id}", headers=admin_headers).status_code == 200
        assert client.get("/api/admin/users", headers=admin_headers).json()["total"] == 0


def test_user_listening_stats():
    with TestClient(app) as client:
        reg = client.post(
            "/api/auth/register",
            json={"username": "statsuser", "display_name": "Stats User", "password": "password123"},
        )
        assert reg.status_code == 200
        headers = {"Authorization": f"Bearer {reg.json()['token']}"}

        t1 = {
            "video_id": "s1",
            "title": "Dawn Chorus",
            "artist": "Thom Yorke",
            "album": "ANIMA",
            "duration": "6:00",
        }
        t2 = {
            "video_id": "s2",
            "title": "Nude",
            "artist": "Radiohead",
            "album": "In Rainbows",
            "duration": "4:00",
        }
        t3 = {
            "video_id": "s3",
            "title": "Something Just Like This",
            "artist": "The Chainsmokers, Coldplay",
            "album": "Memories",
            "duration": "4:00",
        }
        h1 = client.post("/api/library/history", json=t1, headers=headers).json()
        assert h1["id"] > 0
        # User played only 2 minutes (120s) of a 6-minute song
        assert (
            client.patch(
                f"/api/library/history/{h1['id']}",
                json={"played_seconds": 120},
                headers=headers,
            ).status_code
            == 200
        )

        h2 = client.post("/api/library/history", json=t1, headers=headers).json()
        assert (
            client.patch(
                f"/api/library/history/{h2['id']}",
                json={"played_seconds": 60},
                headers=headers,
            ).status_code
            == 200
        )

        h3 = client.post("/api/library/history", json=t2, headers=headers).json()
        assert (
            client.patch(
                f"/api/library/history/{h3['id']}",
                json={"played_seconds": 180},
                headers=headers,
            ).status_code
            == 200
        )

        h4 = client.post("/api/library/history", json=t3, headers=headers).json()
        client.patch(
            f"/api/library/history/{h4['id']}",
            json={"played_seconds": 180},
            headers=headers,
        )

        stats_res = client.get("/api/library/stats", params={"period": "all"}, headers=headers)
        assert stats_res.status_code == 200
        data = stats_res.json()
        assert data["summary"]["total_plays"] == 4
        assert data["summary"]["unique_tracks"] == 3
        assert data["summary"]["unique_artists"] == 4
        # 120s + 60s + 180s + 180s = 540s = 9 minutes
        assert data["summary"]["total_minutes"] == 9
        assert data["summary"]["longest_streak_days"] >= 1
        assert data["top_tracks"][0]["video_id"] == "s1"
        assert data["top_tracks"][0]["plays"] == 2
        assert data["top_artists"][0]["artist"] == "Thom Yorke"
        artist_names = {a["artist"]: a["plays"] for a in data["top_artists"]}
        assert artist_names["The Chainsmokers"] == 1
        assert artist_names["Coldplay"] == 1
        assert data["top_albums"][0]["album"] == "ANIMA"
        assert len(data["eras"]) >= 1


def test_artist_profile_endpoint():
    with TestClient(app) as client:
        assert client.get("/api/artist").status_code == 400
        res = client.get("/api/artist", params={"name": "Radiohead"})
        assert res.status_code == 200
        data = res.json()
        assert data["name"] == "Radiohead"
        assert data["browse_id"]
        assert len(data["top_songs"]) > 0
        assert len(data["albums"]) > 0
        assert len(data["related_artists"]) > 0


def test_collaborators_and_blends():
    with TestClient(app) as client:
        reg_a = client.post(
            "/api/auth/register",
            json={"username": "alice", "display_name": "Alice", "password": "password1"},
        ).json()
        reg_b = client.post(
            "/api/auth/register",
            json={"username": "bob", "display_name": "Bob", "password": "password2"},
        ).json()
        ha = {"Authorization": f"Bearer {reg_a['token']}"}
        hb = {"Authorization": f"Bearer {reg_b['token']}"}
        bob_id = reg_b["user"]["id"]

        # Record listening history for both users (with 1 shared artist/song)
        shared_track = {"video_id": "t_shared", "title": "Yellow", "artist": "Coldplay", "duration": "4:29"}
        track_a = {"video_id": "t_a", "title": "Creep", "artist": "Radiohead", "duration": "3:58"}
        track_b = {"video_id": "t_b", "title": "Fix You", "artist": "Coldplay", "duration": "4:55"}

        client.post("/api/library/history", json=shared_track, headers=ha)
        client.post("/api/library/history", json=track_a, headers=ha)
        client.post("/api/library/history", json=shared_track, headers=hb)
        client.post("/api/library/history", json=track_b, headers=hb)

        # 1. Collaborative playlist
        pl = client.post("/api/library/playlists", json={"name": "Roadtrip"}, headers=ha).json()
        pid = pl["id"]

        # Invite Bob as collaborator
        inv = client.post(
            f"/api/library/playlists/{pid}/collaborators",
            json={"username": "bob"},
            headers=ha,
        )
        assert inv.status_code == 200
        assert inv.json()["collaborator"]["username"] == "bob"

        # Bob sees Roadtrip in his playlists and can add/remove tracks
        bob_pls = client.get("/api/library/playlists", headers=hb).json()["playlists"]
        assert any(p["id"] == pid and p["is_collaborator"] is True for p in bob_pls)
        assert client.post(f"/api/library/playlists/{pid}/tracks", json=track_b, headers=hb).status_code == 200
        detail = client.get(f"/api/library/playlists/{pid}", headers=hb).json()
        assert len(detail["tracks"]) == 1
        assert len(detail["collaborators"]) == 1

        # Bob cannot delete Alice's playlist
        assert client.delete(f"/api/library/playlists/{pid}", headers=hb).status_code == 404

        # Alice removes Bob as collaborator
        assert (
            client.delete(f"/api/library/playlists/{pid}/collaborators/{bob_id}", headers=ha).status_code
            == 200
        )
        assert client.get(f"/api/library/playlists/{pid}", headers=hb).status_code == 404

        # 2. Spotify-style Blend
        blend_res = client.post("/api/library/blends", json={"username": "bob"}, headers=ha)
        assert blend_res.status_code == 200
        blend = blend_res.json()
        assert blend["is_blend"] is True
        assert blend["blend_match_pct"] > 0
        assert blend["track_count"] == 3

        # Both Alice and Bob see the Blend and can refresh it
        bob_pls2 = client.get("/api/library/playlists", headers=hb).json()["playlists"]
        assert any(p["id"] == blend["id"] and p["is_blend"] is True for p in bob_pls2)
        refreshed = client.post(f"/api/library/blends/{blend['id']}/refresh", headers=hb)
        assert refreshed.status_code == 200
        assert len(refreshed.json()["tracks"]) == 3


def test_audio_disk_cache_and_lru_eviction(tmp_path, monkeypatch):
    monkeypatch.setattr(audio_cache, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(audio_cache, "MAX_CACHE_BYTES", 100)

    # Write first cached track (60 bytes)
    tmp1 = audio_cache.begin_write("track_1")
    assert tmp1 is not None
    tmp1.write_bytes(b"a" * 60)
    audio_cache.commit_write("track_1", tmp1, "audio/mp4", 60)

    hit1 = audio_cache.get_cached_audio("track_1")
    assert hit1 is not None
    assert hit1[1] == "audio/mp4"
    assert hit1[2] == 60

    # Serve cached track via /api/stream with Range request
    with TestClient(app) as client:
        full_res = client.get("/api/stream/track_1")
        assert full_res.status_code == 200
        assert full_res.headers.get("x-minusic-cache") == "HIT"
        assert full_res.content == b"a" * 60

        range_res = client.get("/api/stream/track_1", headers={"Range": "bytes=10-19"})
        assert range_res.status_code == 206
        assert range_res.headers.get("content-range") == "bytes 10-19/60"
        assert range_res.content == b"a" * 10

    # Write second track (60 bytes) -> exceeds 100 byte cap, evicts track_1
    tmp2 = audio_cache.begin_write("track_2")
    assert tmp2 is not None
    tmp2.write_bytes(b"b" * 60)
    audio_cache.commit_write("track_2", tmp2, "audio/webm", 60)

    assert audio_cache.get_cached_audio("track_1") is None
    assert audio_cache.get_cached_audio("track_2") is not None


def test_smart_cache_retention_and_unused_eviction(tmp_path, monkeypatch):
    import time

    monkeypatch.setattr(audio_cache, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(audio_cache, "MAX_CACHE_BYTES", 1024 * 1024)

    # Record play history: vid_most (4x by TopArtist), vid_artist (1x by TopArtist), vid_repeat (2x)
    for _ in range(4):
        db.record_history({"video_id": "vid_most", "title": "Most", "artist": "TopArtist"})
    db.record_history({"video_id": "vid_artist", "title": "Artist Hit", "artist": "TopArtist"})
    for _ in range(2):
        db.record_history({"video_id": "vid_repeat", "title": "Repeat Song", "artist": "OtherArtist"})

    # Register upcoming 4 queue tracks
    audio_cache.register_upcoming_queue(["vid_q1", "vid_q2", "vid_q3", "vid_q4"], owner_key="u1")

    # Write vid_most and vid_unused to disk
    for vid in ("vid_most", "vid_unused"):
        tmp = audio_cache.begin_write(vid)
        assert tmp is not None
        tmp.write_bytes(b"x" * 50)
        audio_cache.commit_write(vid, tmp, "audio/webm", 50)

    # Age vid_unused past grace window, and age vid_most too (should still be retained because deserving!)
    old_ts = time.time() - 7200
    os.utime(tmp_path / "vid_unused.bin", (old_ts, old_ts))
    os.utime(tmp_path / "vid_most.bin", (old_ts, old_ts))

    candidates = db.get_smart_cache_candidates()
    deserving = audio_cache.compute_deserving_tracks(candidates)

    assert "Most Played" in deserving["vid_most"]["reasons"]
    assert "Top Artist" in deserving["vid_artist"]["reasons"]
    assert "On Repeat" in deserving["vid_repeat"]["reasons"]
    for qid in ("vid_q1", "vid_q2", "vid_q3", "vid_q4"):
        assert "Upcoming Queue" in deserving[qid]["reasons"]
    assert "vid_unused" not in deserving

    stats = audio_cache.reconcile_cache(deserving, unused_grace_seconds=60)
    assert stats["evicted_unused"] == 1
    assert audio_cache.get_cached_audio("vid_unused") is None
    assert audio_cache.get_cached_audio("vid_most") is not None

    # Verify run_smart_cache_cycle invokes resolve_audio_stream with valid args and warms uncached tracks
    from app import main as app_main, ytmusic_service

    called_with = []

    def fake_resolve(vid, blocking=True):
        called_with.append((vid, blocking))
        return {"url": "http://example.com/a.webm", "mime_type": "audio/webm", "http_headers": {}}

    def fake_download(vid, info):
        tmp = audio_cache.begin_write(vid)
        if tmp is None:
            return False
        tmp.write_bytes(b"z" * 40)
        audio_cache.commit_write(vid, tmp, "audio/webm", 40)
        return True

    monkeypatch.setattr(ytmusic_service, "resolve_audio_stream", fake_resolve)
    monkeypatch.setattr(audio_cache, "cache_stream_to_disk", fake_download)

    cycle_stats = app_main.run_smart_cache_cycle(warm_limit=10)
    assert cycle_stats["warmed"] >= 4
    assert all(blocking is False for _, blocking in called_with)
    assert audio_cache.is_cached("vid_repeat")
    assert audio_cache.is_cached("vid_q1")


def test_playlist_reorder_and_batch_create():
    with TestClient(app) as client:
        tracks = [
            {"video_id": "v1", "title": "Song 1", "artist": "Artist A"},
            {"video_id": "v2", "title": "Song 2", "artist": "Artist B"},
            {"video_id": "v3", "title": "Song 3", "artist": "Artist C"},
        ]
        pl = client.post(
            "/api/library/playlists",
            json={"name": "Saved Queue", "description": "From queue", "tracks": tracks},
        )
        assert pl.status_code == 200
        pid = pl.json()["id"]
        assert pl.json()["track_count"] == 3

        reorder = client.put(
            f"/api/library/playlists/{pid}/reorder",
            json={"video_ids": ["v3", "v1", "v2"]},
        )
        assert reorder.status_code == 200

        detail = client.get(f"/api/library/playlists/{pid}").json()
        assert [t["video_id"] for t in detail["tracks"]] == ["v3", "v1", "v2"]


def test_public_shared_playlist_returns_only_shareable_content():
    with TestClient(app) as client:
        reg = client.post(
            "/api/auth/register",
            json={"username": "shareowner", "display_name": "Share Owner", "password": "password1"},
        ).json()
        headers = {"Authorization": f"Bearer {reg['token']}"}
        pl = client.post(
            "/api/library/playlists",
            json={"name": "Public Mix", "description": "For friends", "tracks": [
                {"video_id": "share1", "title": "Song", "artist": "Artist"}
            ]},
            headers=headers,
        ).json()

        response = client.get(f"/api/shared/playlists/{pl['id']}")
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == "Public Mix"
        assert data["tracks"][0]["video_id"] == "share1"
        assert "owner" not in data
        assert "collaborators" not in data
        assert client.get("/api/shared/playlists/missing").status_code == 404


def test_public_track_lookup(monkeypatch):
    from app import ytmusic_service

    monkeypatch.setattr(ytmusic_service, "get_track", lambda video_id: {
        "video_id": video_id, "title": "Song", "artist": "Artist"
    })
    with TestClient(app) as client:
        response = client.get("/api/track/shared-video")
        assert response.status_code == 200
        assert response.json()["video_id"] == "shared-video"
