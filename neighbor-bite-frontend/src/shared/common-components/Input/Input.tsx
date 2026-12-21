import React from 'react';
import './Input.scss';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  prefixIcon?: React.ReactNode;
  suffix?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({
  label,
  hint,
  error,
  required,
  prefixIcon,
  suffix,
  className = '',
  id,
  ...rest
}) => {
  // Generate fallback id for label association
  const inputId = id || (label ? `input-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

  return (
    <div className={`form-field ${className}`}>
      {/* Optional Label */}
      {label && (
        <label htmlFor={inputId} className="form-label">
          {label} {required && <span className="req">*</span>}
        </label>
      )}

      {/* Input wrapper with optional prefix/suffix */}
      <div className="input-wrapper">
        {prefixIcon && <span className="input-prefix-icon">{prefixIcon}</span>}

        <input
          id={inputId}
          className={`input-control ${prefixIcon ? 'has-prefix' : ''} ${suffix ? 'has-suffix' : ''} ${
            error ? 'is-error' : ''
          }`}
          {...rest}
        />

        {suffix && <span className="input-suffix">{suffix}</span>}
      </div>

      {/* Helper text or Error message */}
      {error ? (
        <span className="form-error">
          <svg className="error-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          {error}
        </span>
      ) : hint ? (
        <span className="form-hint">{hint}</span>
      ) : null}
    </div>
  );
};

export default Input;
