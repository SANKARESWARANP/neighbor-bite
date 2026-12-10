import React from 'react';
import './QuantityBar.scss';

export interface QuantityBarProps {
  total: number;
  available: number;
  reserved: number;
  collected: number;
  unit?: string; // e.g. "portions", "packets", "meals"
  size?: 'sm' | 'lg';
  showSummary?: boolean; // Whether to show the 4 counter boxes below the bar
  className?: string;
}

export const QuantityBar: React.FC<QuantityBarProps> = ({
  total,
  available,
  reserved,
  collected,
  unit = 'items',
  size = 'sm',
  showSummary = false,
  className = '',
}) => {
  // Prevent division by zero
  const safeTotal = total > 0 ? total : 1;

  // Calculate percentage widths for each segment
  const avPercent = Math.max(0, Math.min(100, (available / safeTotal) * 100));
  const resPercent = Math.max(0, Math.min(100, (reserved / safeTotal) * 100));
  const colPercent = Math.max(0, Math.min(100, (collected / safeTotal) * 100));

  return (
    <div className={`quantity-bar-container ${className}`}>
      {/* Visual multi-segment bar */}
      <div className={`quantity-bar ${size === 'lg' ? 'quantity-bar-lg' : ''}`}>
        {avPercent > 0 && (
          <span
            className="bar-segment segment-available"
            style={{ width: `${avPercent}%` }}
            title={`Available: ${available} ${unit}`}
          />
        )}
        {resPercent > 0 && (
          <span
            className="bar-segment segment-reserved"
            style={{ width: `${resPercent}%` }}
            title={`Reserved: ${reserved} ${unit}`}
          />
        )}
        {colPercent > 0 && (
          <span
            className="bar-segment segment-collected"
            style={{ width: `${colPercent}%` }}
            title={`Collected: ${collected} ${unit}`}
          />
        )}
      </div>

      {/* Optional breakdown counters matching the wireframe */}
      {showSummary && (
        <div className="quantity-summary-grid">
          <div className="summary-item">
            <span className="summary-label">Total</span>
            <strong className="summary-value">{total}</strong>
          </div>
          <div className="summary-item">
            <span className="summary-label">
              <span className="dot dot-available" />
              Available
            </span>
            <strong className="summary-value">{available}</strong>
          </div>
          <div className="summary-item">
            <span className="summary-label">
              <span className="dot dot-reserved" />
              Reserved
            </span>
            <strong className="summary-value">{reserved}</strong>
          </div>
          <div className="summary-item">
            <span className="summary-label">
              <span className="dot dot-collected" />
              Collected
            </span>
            <strong className="summary-value">{collected}</strong>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuantityBar;
