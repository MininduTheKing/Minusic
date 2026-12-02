# Minusic — *Music, quietly.*

A minimal, calm, cross-device music streaming web app (PWA) powered by **React**, **TypeScript**, **Tailwind CSS**, **FastAPI**, **`ytmusicapi`**, and **`yt-dlp`**.

## Features
- **Ad-Free Audio Streaming:** Resolves audio-only streams with HTTP `Range` proxy support for instant seeking.
- **Discovery & Personalized Radio:** Home discovery, mood playlists, Artist Mixes & Radios inferred from your listening history, and taste-blended Song Radio.
- **Time-Synced Lyrics:** Auto-scrolling LRC lyrics with click-to-seek (`lrclib.net` + YouTube Music fallback).
- **Playlist Import:** Import public **Spotify** and **YouTube / YouTube Music** playlists directly by URL.
- **Multi-User Accounts:** Private per-user libraries (Liked Songs, Playlists, Play History, Favorite Artists) with PBKDF2 password auth, **Google Sign-In**, and **App Passwords**.
- **Responsive Desktop, Tablet & Mobile PWA:** Hover-expanding desktop sidebar, frosted-glass floating player bar, swipe-down Now Playing sheet, and mobile action bottom sheets.

## Local Development

### Backend
```bash
cd backend
python -m venv .venv
# Activate venv, then:
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. See [DEPLOYMENT.md](./DEPLOYMENT.md) for free cloud deployment instructions.
