import React from 'react';
import {
  Droplet,
  Feather,
  Flame,
  Shield,
  Sparkles,
  Target,
  Zap,
  Circle,
  AlertTriangle,
} from 'lucide-react';
import { ItemType } from '../game/types';

interface ItemIconProps {
  item: ItemType;
  size?: number;
  className?: string;
}

export const ItemIcon: React.FC<ItemIconProps> = ({ item, size = 28, className = '' }) => {
  switch (item) {
    case 'mushroom':
      return <Flame size={size} className={`text-rose-400 ${className}`} />;
    case 'triple_mushroom':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <Flame size={size} className="text-rose-400" />
          <span className="absolute -bottom-1 -right-1 text-[10px] font-bold bg-rose-600 text-white px-1 rounded">x3</span>
        </div>
      );
    case 'star':
      return <Sparkles size={size} className={`text-yellow-300 ${className}`} />;
    case 'feather':
      return <Feather size={size} className={`text-sky-300 ${className}`} />;
    case 'green_shell':
      return <Shield size={size} className={`text-emerald-400 ${className}`} />;
    case 'red_shell':
      return <Target size={size} className={`text-red-400 ${className}`} />;
    case 'banana':
      return <AlertTriangle size={size} className={`text-yellow-300 ${className}`} />;
    case 'oil':
      return <Droplet size={size} className={`text-purple-400 ${className}`} />;
    case 'lightning':
      return <Zap size={size} className={`text-sky-300 ${className}`} />;
    default:
      return <Circle size={size} className={className} />;
  }
};
