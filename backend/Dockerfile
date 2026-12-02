FROM python:3.12-slim

WORKDIR /app

# Install Node.js so yt-dlp can solve YouTube JS challenges in cloud containers
RUN apt-get update && \
    apt-get install -y --no-install-recommends nodejs && \
    rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

# Copy backend code
COPY app ./app
RUN mkdir -p /app/data

# Hugging Face Spaces uses port 7860; Render/Railway inject $PORT
ENV PORT=7860
EXPOSE 7860

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860}"]
