import React from 'react';
import './Checkbox.scss';

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: React.ReactNode;
  error?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ({ label, error, className = '', ...rest }) => (
  <div className={`checkbox-field ${className}`}>
    <label className="checkbox">
      <input type="checkbox" aria-invalid={error ? true : undefined} {...rest} />
      <span>{label}</span>
    </label>
    {error && <span className="checkbox-error">{error}</span>}
  </div>
);

export default Checkbox;
