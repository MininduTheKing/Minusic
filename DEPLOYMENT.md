# Minusic — \$0 Cloud Deployment Guide (Phase 2)

Deploy Minusic for **\$0** (no credit card required) so you, your girlfriend, and family/friends can open it from **any browser** (work laptop, home PC, iPad, or mobile PWA) even when your home PC is powered off.

---

## 1. Deploy the Backend (\$0 — Render Free Web Service)

> **Note:** Hugging Face Spaces now requires billing for Docker Spaces, so **Render** (free tier, no credit card needed) is the cleanest \$0 option.

1. Push this project (`c:\My Projects\Music Player`) to a GitHub repository (private or public).
2. Sign in at [render.com](https://render.com) with GitHub and click **New → Web Service**.
3. Connect your repository and configure:
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3` (or `Docker`)
   - **Build Command (if Python 3):** `pip install -r requirements.txt`
   - **Start Command (if Python 3):** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Instance Type:** **Free (\$0/month)**
4. Under **Environment Variables**, add:
   - `MINUSIC_AUTH_SECRET`: any long random secret string
   - `MINUSIC_GOOGLE_CLIENT_ID`: `<your-google-oauth-client-id>.apps.googleusercontent.com`
   - **Persistent Cloud Database (Recommended — \$0 via [Turso](https://turso.tech)):**
     - `MINUSIC_TURSO_URL`: `libsql://<your-db>.turso.io`
     - `MINUSIC_TURSO_TOKEN`: your Turso database token
   - *(Optional, if YouTube challenges Render's cloud IP)* `MINUSIC_YT_COOKIES_B64`: base64-encoded `cookies.txt` from a secondary Google account.
5. Click **Create Web Service** and copy your live URL (e.g. `https://minusic-api.onrender.com`).

*(Free tier sleeps after 15 minutes of inactivity and wakes up in ~30 seconds on the first request.)*

---

## 2. Deploy the Frontend PWA (\$0 — Cloudflare Pages or Vercel)

1. On [pages.cloudflare.com](https://pages.cloudflare.com) or [vercel.com](https://vercel.com), connect the same GitHub repository.
2. Set build settings:
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Output directory:** `dist`
3. Add Environment Variable:
   - `VITE_API_BASE_URL` = `https://minusic-api.onrender.com` *(your Render URL, no trailing slash)*
4. Deploy — you'll get a permanent HTTPS URL like `https://minusic.pages.dev` or `https://minusic.vercel.app`.

---

## 3. Enable Google Sign-In Everywhere
1. Open [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials).
2. Edit your OAuth 2.0 Client ID (`<your-google-oauth-client-id>.apps.googleusercontent.com`).
3. Under **Authorized JavaScript origins**, add your new HTTPS URL (e.g., `https://minusic.pages.dev`).
4. Now **Continue with Google** works on your **work laptop, home PC, iPad, and mobile phone**!
5. On your phone, tap **Share / Menu → Add to Home Screen** to install Minusic as a native-feeling PWA.
