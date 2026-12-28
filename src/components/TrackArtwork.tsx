import React from 'react';
import { Music2 } from 'lucide-react';
import type { Track } from '../types/music';
import { useTrackArtwork } from '../hooks/useTrackArtwork';

const GRADIENTS = [
  'linear-gradient(135deg, #ff4d6d 0%, #7c3aed 100%)',
  'linear-gradient(135deg, #0ea5e9 0%, #2dd4bf 100%)',
  'linear-gradient(135deg, #f97316 0%, #ec4899 100%)',
  'linear-gradient(135deg, #6366f1 0%, #14b8a6 100%)',
  'linear-gradient(135deg, #e11d48 0%, #f59e0b 100%)',
];

function pickGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return GRADIENTS[hash % GRADIENTS.length];
}

interface TrackArtworkProps {
  track: Track | null | undefined;
  className?: string;
  showEqualizer?: boolean;
  isPlaying?: boolean;
}

export const TrackArtwork: React.FC<TrackArtworkProps> = ({
  track,
  className = '',
  showEqualizer = false,
  isPlaying = false,
}) => {
  const { src, onError } = useTrackArtwork(track);
  const bg = pickGradient(track?.id || track?.title || 'fm');

  return (
    <div className={className} style={{ position: 'relative', width: '100%', height: '100%' }}>
      {src ? (
        <img
          src={src}
          alt={track?.title || 'Album Cover'}
          className="track-art-img"
          loading="lazy"
          onError={onError}
        />
      ) : (
        <div className="track-art-fallback" style={{ background: bg }}>
          <Music2 size={22} />
        </div>
      )}
      {showEqualizer && (
        <div className={`track-playing-overlay ${isPlaying ? '' : 'paused'}`}>
          <span className="eq-bar" />
          <span className="eq-bar" />
          <span className="eq-bar" />
        </div>
      )}
    </div>
  );
};
