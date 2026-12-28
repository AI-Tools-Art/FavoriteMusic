import React from 'react';
import { ListOrdered, Repeat, Repeat1, Shuffle } from 'lucide-react';
import type { PlayMode } from '../types/music';

interface PlayModeIconProps {
  mode: PlayMode;
  size?: number;
}

export const PlayModeIcon: React.FC<PlayModeIconProps> = ({ mode, size = 18 }) => {
  switch (mode) {
    case 'repeat-one':
      return <Repeat1 size={size} />;
    case 'repeat-all':
      return <Repeat size={size} />;
    case 'shuffle':
      return <Shuffle size={size} />;
    case 'sequential':
    default:
      return <ListOrdered size={size} />;
  }
};
