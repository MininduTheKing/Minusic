const COVER_TEMPLATES = [
  '/assets/cover-01-leaves.svg',
  '/assets/cover-02-rings.svg',
  '/assets/cover-03-dunes.svg',
  '/assets/cover-04-waves.svg',
];

export function getCoverTemplate(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return COVER_TEMPLATES[hash % COVER_TEMPLATES.length];
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
