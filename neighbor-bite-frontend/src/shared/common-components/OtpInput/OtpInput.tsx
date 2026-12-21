import React, { useRef } from 'react';
import './OtpInput.scss';

export interface OtpInputProps {
  length?: number; // Defaults to 6 digits
  value: string;
  onChange: (otp: string) => void;
  onComplete?: (otp: string) => void;
  disabled?: boolean;
  className?: string;
}

export const OtpInput: React.FC<OtpInputProps> = ({
  length = 6,
  value = '',
  onChange,
  onComplete,
  disabled = false,
  className = '',
}) => {
  // Store refs to each input element for easy focus jumping
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Convert current value string to an array of characters
  const digits = Array.from({ length }, (_, i) => value[i] || '');

  // Handle single digit input
  const handleChange = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const inputVal = e.target.value.replace(/\D/g, ''); // keep only numbers
    if (!inputVal) return;

    // Pick the latest digit typed
    const singleChar = inputVal.slice(-1);
    const newDigits = [...digits];
    newDigits[index] = singleChar;
    const newOtp = newDigits.join('');

    onChange(newOtp);

    // Auto focus next box if available
    if (index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }

    // Trigger onComplete callback if all digits are entered
    if (newOtp.length === length && onComplete) {
      onComplete(newOtp);
    }
  };

  // Handle Backspace to go back to previous input box
  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        // Current box is empty, jump to previous box and clear it
        inputRefs.current[index - 1]?.focus();
        const newDigits = [...digits];
        newDigits[index - 1] = '';
        onChange(newDigits.join(''));
      } else {
        // Clear current box
        const newDigits = [...digits];
        newDigits[index] = '';
        onChange(newDigits.join(''));
      }
    }
  };

  // Handle pasting full 6-digit code
  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pastedData) return;

    onChange(pastedData);

    // Focus on the next empty box or the last box
    const focusIndex = Math.min(pastedData.length, length - 1);
    inputRefs.current[focusIndex]?.focus();

    if (pastedData.length === length && onComplete) {
      onComplete(pastedData);
    }
  };

  return (
    <div className={`otp-container ${className}`}>
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={digit}
          onChange={(e) => handleChange(idx, e)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          disabled={disabled}
          className="otp-digit"
          aria-label={`Digit ${idx + 1}`}
        />
      ))}
    </div>
  );
};

export default OtpInput;
