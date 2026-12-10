import React from 'react';
import './Button.scss';

// Button props definition
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'outline' | 'ghost' | 'soft' | 'danger' | 'danger-outline';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  fullWidth?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  fullWidth = false,
  icon,
  children,
  className = '',
  disabled,
  ...rest
}) => {
  // Combine all SCSS classes based on props
  const buttonClasses = [
    'btn',
    `btn-${variant}`,
    size !== 'md' ? `btn-${size}` : '',
    fullWidth ? 'btn-block' : '',
    isLoading ? 'btn-loading' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      className={buttonClasses}
      disabled={disabled || isLoading}
      {...rest}
    >
      {/* Show small spinner if button is loading */}
      {isLoading && <span className="btn-spinner" />}

      {/* Render optional icon before text */}
      {!isLoading && icon && <span className="btn-icon">{icon}</span>}

      <span>{children}</span>
    </button>
  );
};

export default Button;
