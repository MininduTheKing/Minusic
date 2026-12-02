import { useEffect, useState } from 'react';
import { getCoverTemplate } from '../utils/coverArt';

interface TrackArtProps {
  videoId?: string;
  src?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export function TrackArt({ videoId = '', src, className = '', loading = 'lazy' }: TrackArtProps) {
  const ytFallback = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
  const svgFallback = getCoverTemplate(videoId || src || 'minusic');

  const [currentSrc, setCurrentSrc] = useState(src || ytFallback || svgFallback);

  useEffect(() => {
    setCurrentSrc(src || ytFallback || svgFallback);
  }, [src, ytFallback, svgFallback]);

  return (
    <img
      src={currentSrc}
      alt=""
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => {
        if (currentSrc !== ytFallback && ytFallback) {
          setCurrentSrc(ytFallback);
        } else if (currentSrc !== svgFallback) {
          setCurrentSrc(svgFallback);
        }
      }}
      className={className}
    />
  );
}
