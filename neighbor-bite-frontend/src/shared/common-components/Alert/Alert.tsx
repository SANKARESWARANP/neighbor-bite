import React from 'react';
import { Icon, type IconName } from '../../icons/Icon';
import './Alert.scss';

export interface AlertProps {
  variant?: 'ok' | 'danger' | 'info' | 'warn';
  children: React.ReactNode;
  className?: string;
}

const VARIANT_ICON: Record<NonNullable<AlertProps['variant']>, IconName> = {
  ok: 'check-c',
  danger: 'alert',
  info: 'alert',
  warn: 'alert',
};

export const Alert: React.FC<AlertProps> = ({ variant = 'info', children, className = '' }) => (
  <div
    className={`alert alert-${variant} ${className}`}
    role={variant === 'danger' ? 'alert' : 'status'}
  >
    <Icon name={VARIANT_ICON[variant]} />
    <div>{children}</div>
  </div>
);

export default Alert;
