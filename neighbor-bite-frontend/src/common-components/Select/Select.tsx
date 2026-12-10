import React from 'react';
import './Select.scss';

export interface SelectOption {
  value: string | number;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  options?: SelectOption[];
  children?: React.ReactNode;
}

export const Select: React.FC<SelectProps> = ({
  label,
  hint,
  error,
  required,
  options = [],
  children,
  className = '',
  id,
  ...rest
}) => {
  const selectId = id || (label ? `select-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

  return (
    <div className={`select-field ${className}`}>
      {label && (
        <label htmlFor={selectId} className="select-label">
          {label} {required && <span className="req">*</span>}
        </label>
      )}

      <div className="select-wrapper">
        <select
          id={selectId}
          className={`select-control ${error ? 'is-error' : ''}`}
          {...rest}
        >
          {options.length > 0
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
      </div>

      {error ? (
        <span className="select-error">{error}</span>
      ) : hint ? (
        <span className="select-hint">{hint}</span>
      ) : null}
    </div>
  );
};

export default Select;
