import React from 'react';
import { getPasswordStrength, STRENGTH_LABELS } from '../../utils/password';
import './PasswordStrength.scss';

export interface PasswordStrengthProps {
  password: string;
}

// The wireframe's 4-segment meter: amber while weak, green once good.
export const PasswordStrength: React.FC<PasswordStrengthProps> = ({ password }) => {
  const score = getPasswordStrength(password);
  const tone = score >= 3 ? 'on' : 'mid';

  return (
    <div className="password-strength">
      <div className="strength-bar" aria-hidden="true">
        {[1, 2, 3, 4].map((segment) => (
          <i key={segment} className={segment <= score ? tone : ''} />
        ))}
      </div>
      {score > 0 && (
        <span className={`strength-label strength-${tone}`} aria-live="polite">
          {STRENGTH_LABELS[score]}
        </span>
      )}
    </div>
  );
};

export default PasswordStrength;
