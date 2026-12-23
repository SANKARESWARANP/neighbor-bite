import React from 'react';
import { Icon } from '../../icons/Icon';
import { PASSWORD_HISTORY_COUNT, PASSWORD_RULES } from '../../utils/password';
import './PasswordRules.scss';

export interface PasswordRulesProps {
  password: string;
  /**
   * Shows the "Different from your last N passwords" rule. Only the server
   * can check it, so it stays neutral ('unchecked') until the server says
   * the password was used before ('failed').
   */
  historyStatus?: 'unchecked' | 'failed';
}

// Checklist from the wireframe's reset password screen.
export const PasswordRules: React.FC<PasswordRulesProps> = ({ password, historyStatus }) => (
  <ul className="password-rules">
    {PASSWORD_RULES.map((rule) => {
      const met = rule.test(password);
      return (
        <li key={rule.id} className={met ? 'met' : ''}>
          <Icon name={met ? 'check' : 'x'} size="sm" />
          {rule.label}
          <span className="sr-only">{met ? ' (done)' : ' (not yet)'}</span>
        </li>
      );
    })}

    {historyStatus && (
      <li className={historyStatus === 'failed' ? 'failed' : 'pending'}>
        <Icon name={historyStatus === 'failed' ? 'x' : 'dot'} size="sm" />
        Different from your last {PASSWORD_HISTORY_COUNT} passwords
        <span className="sr-only">
          {historyStatus === 'failed' ? ' (used recently)' : ' (checked when you submit)'}
        </span>
      </li>
    )}
  </ul>
);

export default PasswordRules;
