import type React from 'react';
import { fileUrl } from '../../utils/api/client';
import './Avatar.scss';

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'xl';
  className?: string;
}

/** "Sankares Waran" -> "SW" */
function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
}

export const Avatar: React.FC<AvatarProps> = ({ name, src, size = 'md', className = '' }) => (
  <span className={`avatar avatar-${size} ${className}`}>
    {src ? <img src={fileUrl(src)} alt="" /> : initials(name)}
  </span>
);

export default Avatar;
