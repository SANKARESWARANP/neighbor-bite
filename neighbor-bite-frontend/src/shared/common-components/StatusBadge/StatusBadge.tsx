import React from 'react';
import './StatusBadge.scss';

// All valid food post and reservation statuses from the spec
export type FoodPostStatus =
  | 'AVAILABLE'
  | 'PARTIALLY_RESERVED'
  | 'FULLY_RESERVED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export type ReservationStatus =
  | 'RESERVED'
  | 'CANCELLED_BY_RECEIVER'
  | 'CANCELLED_BY_PROVIDER'
  | 'CANCELLED_BY_POST'
  | 'CANCELLED_BY_ADMIN'
  | 'COMPLETED'
  | 'EXPIRED';

export type AnyStatus = FoodPostStatus | ReservationStatus | string;

export interface StatusBadgeProps {
  status: AnyStatus;
  label?: string; // Optional custom text override
  showDot?: boolean; // Whether to display the indicator dot
  className?: string;
}

// Configuration mapping status to UI color and user-friendly text
interface StatusConfig {
  color: 'green' | 'amber' | 'blue' | 'violet' | 'red' | 'grey';
  label: string;
}

const STATUS_MAP: Record<string, StatusConfig> = {
  // Food post statuses
  AVAILABLE: { color: 'green', label: 'Available' },
  PARTIALLY_RESERVED: { color: 'amber', label: 'Partially reserved' },
  FULLY_RESERVED: { color: 'blue', label: 'Fully reserved' },
  COMPLETED: { color: 'violet', label: 'Completed' },
  CANCELLED: { color: 'red', label: 'Cancelled' },
  EXPIRED: { color: 'grey', label: 'Expired' },

  // Reservation statuses (ACTIVE is what the API sends for a live reservation)
  ACTIVE: { color: 'blue', label: 'Reserved' },
  RESERVED: { color: 'blue', label: 'Reserved' },
  CANCELLED_BY_RECEIVER: { color: 'red', label: 'Cancelled by receiver' },
  CANCELLED_BY_PROVIDER: { color: 'red', label: 'Cancelled by provider' },
  CANCELLED_BY_POST: { color: 'red', label: 'Post cancelled' },
  CANCELLED_BY_ADMIN: { color: 'red', label: 'Cancelled by NeighborBite' },

  // User account statuses (admin)
  ACTIVE_USER: { color: 'green', label: 'Active' },
  SUSPENDED: { color: 'red', label: 'Suspended' },
  DEACTIVATED: { color: 'grey', label: 'Deactivated' },

  // Report statuses
  OPEN: { color: 'amber', label: 'Open' },
  UNDER_REVIEW: { color: 'blue', label: 'Under review' },
  RESOLVED: { color: 'green', label: 'Resolved' },
  DISMISSED: { color: 'grey', label: 'Dismissed' },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  showDot = true,
  className = '',
}) => {
  const normalizedKey = status.toUpperCase();
  const config = STATUS_MAP[normalizedKey] || {
    color: 'grey',
    label: status.replace(/_/g, ' '),
  };

  const displayText = label || config.label;

  return (
    <span
      className={`status-badge status-${config.color} ${!showDot ? 'no-dot' : ''} ${className}`}
    >
      {showDot && <span className="status-dot" />}
      <span className="status-text">{displayText}</span>
    </span>
  );
};

export default StatusBadge;
