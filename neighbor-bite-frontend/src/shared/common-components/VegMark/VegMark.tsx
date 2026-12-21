import React from 'react';
import './VegMark.scss';

export interface VegMarkProps {
  isVeg: boolean;
  showLabel?: boolean; // Whether to display "Veg" or "Non-veg" text beside the mark
  className?: string;
}

export const VegMark: React.FC<VegMarkProps> = ({
  isVeg,
  showLabel = false,
  className = '',
}) => {
  return (
    <span
      className={`veg-mark-wrapper ${className}`}
      title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
    >
      <span className={`veg-symbol ${isVeg ? 'veg' : 'non-veg'}`}>
        <span className="inner-shape" />
      </span>

      {showLabel && (
        <span className="veg-label">
          {isVeg ? 'Vegetarian' : 'Non-veg'}
        </span>
      )}
    </span>
  );
};

export default VegMark;
