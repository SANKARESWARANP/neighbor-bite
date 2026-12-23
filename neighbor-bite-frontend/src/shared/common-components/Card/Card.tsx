import React from 'react';
import './Card.scss';

export interface CardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode; // e.g. "View all" link or action button in header
  footer?: React.ReactNode;
  variant?: 'default' | 'highlight' | 'warning' | 'danger';
  noPadding?: boolean;
  children: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  action,
  footer,
  variant = 'default',
  noPadding = false,
  children,
  className = '',
  ...rest
}) => {
  const hasHeader = Boolean(title || action);

  const cardClasses = [
    'app-card',
    variant !== 'default' ? `card-${variant}` : '',
    !noPadding && !hasHeader ? 'card-pad' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cardClasses} {...rest}>
      {/* Optional Card Header */}
      {hasHeader && (
        <div className="card-header">
          <div className="card-title-group">
            {typeof title === 'string' ? <h3 className="card-title">{title}</h3> : title}
            {subtitle && <p className="card-subtitle">{subtitle}</p>}
          </div>
          {action && <div className="card-action">{action}</div>}
        </div>
      )}

      {/* Card Body */}
      <div className={hasHeader && !noPadding ? 'card-body' : ''}>{children}</div>

      {/* Optional Card Footer */}
      {footer && <div className="card-footer">{footer}</div>}
    </div>
  );
};

export default Card;
