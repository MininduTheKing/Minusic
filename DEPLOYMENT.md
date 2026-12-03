# Minusic — \$0 Cloud Deployment Guide (Phase 2)

Deploy Minusic for **\$0** so you, your girlfriend, and family/friends can open it from **any browser** (work laptop, home PC, iPad, or mobile PWA) even when your home PC is powered off.

---

## Option 1: Azure for Students (Recommended — \$100/yr Credit, Renews Annually, No Card)

> **Why Azure for Students:** Uses your university email with no credit card required, gives **1–2 full vCPUs & 2 GB RAM** (10× faster than Render Free), never sleeps, and runs multiple users smoothly.

### Step 1: Create the Ubuntu VM on Azure
1. Sign up at [azure.microsoft.com/free/students](https://azure.microsoft.com/free/students) using your university email.
2. In the Azure Portal, click **Create a resource → Virtual Machine**:
   - **Region:** `Southeast Asia` (Singapore) or `South India` / `Central India`
   - **Image:** `Ubuntu Server 24.04 LTS - x64 Gen2`
   - **Size:** `Standard_B1ms` (1 vCPU, 2 GB RAM) or `Standard_B2ts_v2` (fits comfortably within \$100/yr)
   - **Authentication:** SSH public key (download the `.pem` key)
   - **Public inbound ports:** Select **Allow selected ports** → check **`SSH (22)`**, **`HTTP (80)`**, and **`HTTPS (443)`**
3. Click **Review + create → Create**, then copy the VM's **Public IPv4 address**.

### Step 2: Free HTTPS Domain (DuckDNS)
Because Vercel runs on `https://`, your backend also needs `https://`:
1. Go to [duckdns.org](https://www.duckdns.org), sign in, and create a free subdomain (e.g. `minusic-api.duckdns.org`).
2. Paste your Azure VM's **Public IPv4** and click **Update IP**.

### Step 3: Install Docker & Launch Minusic on the VM
SSH into your Azure VM (`ssh -i your-key.pem azureuser@<VM-PUBLIC-IP>`) and run:

```bash
# 1. Install Docker & Docker Compose
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
newgrp docker

# 2. Clone your repo & configure backend/.env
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

### Step 4: Point Vercel to Your Azure Backend
1. In **Vercel → Project Settings → Environment Variables**, update `VITE_API_BASE_URL` to:
   `https://minusic-api.duckdns.org`
2. Trigger a **Redeploy** on Vercel. Done!

---

## Option 2: Oracle Cloud Always Free (\$0 Forever)

### Step 1: Create the Ubuntu VM on Oracle Cloud
1. Sign up at [cloud.oracle.com](https://cloud.oracle.com) (card required for verification, \$0 Always Free).
2. Go to **Compute → Instances → Create Instance**:
   - **Image:** `Canonical Ubuntu 24.04`
   - **Shape:** `VM.Standard.A1.Flex` (Ampere ARM, up to 4 OCPU / 24 GB RAM) — or if your region is out of `A1.Flex` capacity, pick `VM.Standard.E2.1.Micro` (Always Free x86, 1 GB RAM).
   - **Networking:** Select **Create new virtual cloud network** and **Create new public subnet**.
   - **SSH Keys:** Select **Generate a key pair for me** → click **Download private key** and save the `.key` file.
3. Click **Create**.

### Step 2: Assign Public IP & Open Ports 80 / 443 in Oracle VCN
1. On your Instance page → **Networking** tab:
   - If **Public IPv4 address** is `-`, scroll to **Attached VNICs** → click the VNIC name → **IPv4 Addresses** → click **`⋮` → Edit** → select **Ephemeral public IP** → **Update**.
2. Open the **Subnet** link (e.g. `subnet-...`) → **Security** / **Security Lists** → **Default Security List** → **Add Ingress Rules**:
   - **Rule 1 (HTTP for Let's Encrypt):** Source CIDR `0.0.0.0/0`, IP Protocol `TCP`, Destination Port Range `80`
   - **Rule 2 (HTTPS for Caddy):** Source CIDR `0.0.0.0/0`, IP Protocol `TCP`, Destination Port Range `443`

### Step 3: Free HTTPS Domain (DuckDNS)
1. Go to [duckdns.org](https://www.duckdns.org), create a subdomain (e.g. `minusic-api.duckdns.org`), paste your Oracle **Public IPv4**, and click **Update IP**.

### Step 4: SSH In, Configure Firewall & Launch Minusic
SSH into your Oracle VM (`ssh -i your-key.key ubuntu@<ORACLE-PUBLIC-IP>`):

```bash
# 1. (Recommended on 1 GB E2.1.Micro) Add a 2 GB swap file so builds & yt-dlp never OOM
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# 2. Open ports 80 & 443 in Ubuntu's iptables (Oracle images block them by default)
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save

# 3. Install Docker & Docker Compose
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
newgrp docker

# 4. Clone repo & configure backend/.env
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
MINUSIC_TURSO_URL=libsql://<your-db>.turso.io
MINUSIC_TURSO_TOKEN=<your-turso-token>
MINUSIC_MAX_CONCURRENT_EXTRACTIONS=2
MINUSIC_ADMIN_USERNAME=admin
MINUSIC_ADMIN_PASSWORD=<your-admin-password>
```
*(Set `MINUSIC_MAX_CONCURRENT_EXTRACTIONS=4` if using `A1.Flex`.)*

Start the backend + Caddy HTTPS proxy:
```bash
docker compose --env-file .env up -d --build
```
Verify: `curl https://minusic-api.duckdns.org/api/health` → `{"status":"ok","app":"minusic"}`.

### Step 5: Point Vercel to Your Oracle Backend
1. In **Vercel → Project Settings → Environment Variables**, set `VITE_API_BASE_URL` to `https://minusic-api.duckdns.org`.
2. Trigger a **Redeploy** on Vercel.

To update Oracle after future `git push` changes:
```bash
cd ~/Minusic && git pull && cd backend && docker compose --env-file .env up -d --build
```

---

## Option 3: Render Free Web Service (No Card, 0.1 CPU, 512 MB RAM)

1. On [render.com](https://render.com), click **New → Web Service**, connect your repo:
   - **Root Directory:** `backend`
   - **Language:** `Docker`
   - **Instance Type:** **Free (\$0/month)**
2. Set `MINUSIC_AUTH_SECRET`, `MINUSIC_GOOGLE_CLIENT_ID`, `MINUSIC_TURSO_URL`, `MINUSIC_TURSO_TOKEN`, and `MINUSIC_YT_COOKIES_B64`.

---

## Frontend PWA (Vercel — \$0 Forever)
1. Import the repo on [vercel.com](https://vercel.com) with **Root Directory:** `frontend`, **Framework Preset:** `Vite`.
2. Set `VITE_API_BASE_URL` to your backend HTTPS URL.
3. Add your `https://...vercel.app` URL to **Google Cloud Console → Authorized JavaScript origins**.
