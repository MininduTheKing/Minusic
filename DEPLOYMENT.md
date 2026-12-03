# Minusic — \$0 Cloud Deployment Guide (Phase 2)

Deploy Minusic for **\$0** so you, your girlfriend, and family/friends can open it from **any browser** (work laptop, home PC, iPad, or mobile PWA) even when your home PC is powered off.

---

## Option 1: Oracle Cloud Always Free (Recommended — 4 OCPU, 24 GB RAM, Never Sleeps)

> **Why Oracle Cloud:** 40× more CPU and 48× more RAM than Render Free, zero 30s cold starts, and supports multiple users resolving new songs simultaneously in ~1–2s. *(Requires a card for identity verification; Always Free resources are \$0.)*

### Step 1: Create the Always Free ARM VM
1. Sign up at [cloud.oracle.com](https://cloud.oracle.com) (pick a Home Region like **Singapore**).
2. Go to **Compute → Instances → Create Instance**:
   - **Image:** `Ubuntu 24.04` (or `22.04`)
   - **Shape:** Click **Change Shape → Ampere → `VM.Standard.A1.Flex`** → set **2–4 OCPUs** and **12–24 GB RAM** (all within Always Free!).
   - **SSH Keys:** Download the private `.key` file.
3. Under **Networking → Virtual Cloud Network → Subnet → Security Lists**, add **Ingress Rules** for:
   - TCP Port **`80`** (Source `0.0.0.0/0`)
   - TCP Port **`443`** (Source `0.0.0.0/0`)

### Step 2: Free HTTPS Domain (DuckDNS)
Because Vercel runs on `https://`, your backend also needs `https://`:
1. Go to [duckdns.org](https://www.duckdns.org), sign in, and create a free subdomain (e.g. `minusic-api.duckdns.org`).
2. Paste your Oracle VM's **Public IPv4** and click **Update IP**.

### Step 3: Install Docker & Launch Minusic on the VM
SSH into your Oracle VM (`ssh -i your-key.key ubuntu@<VM-PUBLIC-IP>`) and run:

```bash
# 1. Open Ubuntu firewall ports 80 & 443
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save || true

# 2. Install Docker & Docker Compose
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
newgrp docker

# 3. Clone your repo & configure backend/.env
git clone https://github.com/MininduTheKing/Minusic.git
cd Minusic/backend
cp .env.example .env
nano .env
```

Inside `backend/.env`, set:
```env
MINUSIC_DOMAIN=minusic-api.duckdns.org
MINUSIC_AUTH_SECRET=<long-random-secret>
MINUSIC_GOOGLE_CLIENT_ID=<your-google-oauth-client-id>.apps.googleusercontent.com
MINUSIC_MAX_CONCURRENT_EXTRACTIONS=4
MINUSIC_TURSO_URL=libsql://<your-db>.turso.io
MINUSIC_TURSO_TOKEN=<your-turso-token>
MINUSIC_YT_COOKIES_B64=<optional-base64-cookies>
```

Then start it (Caddy automatically provisions free Let's Encrypt HTTPS!):
```bash
docker compose --env-file .env up -d --build
```

### Step 4: Point Vercel to Your Oracle Backend
1. In **Vercel → Project Settings → Environment Variables**, update `VITE_API_BASE_URL` to:
   `https://minusic-api.duckdns.org`
2. Trigger a **Redeploy** on Vercel. Done!

---

## Option 2: Render Free Web Service (No Card Required — 0.1 CPU, 512 MB RAM)

1. On [render.com](https://render.com), click **New → Web Service**, connect your repo:
   - **Root Directory:** `backend`
   - **Language:** `Docker`
   - **Instance Type:** **Free (\$0/month)**
2. Set `MINUSIC_AUTH_SECRET`, `MINUSIC_GOOGLE_CLIENT_ID`, `MINUSIC_TURSO_URL`, `MINUSIC_TURSO_TOKEN`, and `MINUSIC_YT_COOKIES_B64`.

---

## Frontend PWA (Vercel — \$0)
1. Import the repo on [vercel.com](https://vercel.com) with **Root Directory:** `frontend`, **Framework Preset:** `Vite`.
2. Set `VITE_API_BASE_URL` to your backend HTTPS URL.
3. Add your `https://...vercel.app` URL to **Google Cloud Console → Authorized JavaScript origins**.
