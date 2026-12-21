import React from 'react';
import './Stepper.scss';

export interface StepperProps {
  value: number;
  onChange: (newValue: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  className?: string;
}

export const Stepper: React.FC<StepperProps> = ({
  value,
  onChange,
  min = 1,
  max = 99,
  step = 1,
  disabled = false,
  className = '',
}) => {
  const handleDecrement = () => {
    if (disabled) return;
    const nextVal = Math.max(min, value - step);
    onChange(nextVal);
  };

  const handleIncrement = () => {
    if (disabled) return;
    const nextVal = Math.min(max, value + step);
    onChange(nextVal);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = parseInt(e.target.value, 10);
    if (isNaN(rawVal)) {
      onChange(min);
      return;
    }
    const clamped = Math.max(min, Math.min(max, rawVal));
    onChange(clamped);
  };

  return (
    <div className={`stepper ${disabled ? 'is-disabled' : ''} ${className}`}>
      {/* Decrement Button */}
      <button
        type="button"
        className="stepper-btn"
        onClick={handleDecrement}
        disabled={disabled || value <= min}
        aria-label="Decrease quantity"
      >
        −
      </button>

      {/* Numerical Input Box */}
      <input
        type="number"
        className="stepper-input"
        value={value}
        onChange={handleInputChange}
        min={min}
        max={max}
        disabled={disabled}
        aria-label="Current quantity"
      />

      {/* Increment Button */}
      <button
        type="button"
        className="stepper-btn"
        onClick={handleIncrement}
        disabled={disabled || value >= max}
        aria-label="Increase quantity"
      >
        +
      </button>
    </div>
  );
};

export default Stepper;
