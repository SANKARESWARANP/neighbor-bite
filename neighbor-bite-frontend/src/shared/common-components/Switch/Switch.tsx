import React from 'react';
import './Switch.scss';

export interface SwitchProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Accessible name, since the switch has no visible label of its own. */
  label: string;
}

// On/off toggle from the wireframe (.sw). A checkbox underneath, so it works
// with the keyboard and screen readers.
export const Switch: React.FC<SwitchProps> = ({ label, className = '', ...rest }) => (
  <label className={`switch ${className}`}>
    <input type="checkbox" role="switch" aria-label={label} {...rest} />
    <i aria-hidden="true" />
  </label>
);

export default Switch;
