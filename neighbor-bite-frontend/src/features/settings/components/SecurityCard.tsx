import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Card } from '../../../shared/common-components/Card/Card';
import { Icon } from '../../../shared/icons/Icon';
import type { AuthUser } from '../../auth/types/auth.types';
import { ChangePasswordModal } from './ChangePasswordModal';
import { SettingRow } from './SettingRow';

/** "+91 98765 43210" -> "+91 98••• ••210": keeps the first 4 and last 3 digits. */
function maskPhone(phone: string): string {
  const digits = [...phone].filter((c) => /\d/.test(c)).length;
  if (digits <= 7) return phone;
  let seen = 0;
  return [...phone]
    .map((c) => {
      if (!/\d/.test(c)) return c;
      seen += 1;
      return seen <= 4 || seen > digits - 3 ? c : '•';
    })
    .join('');
}

interface SecurityCardProps {
  user: AuthUser;
  onPasswordChanged: () => void;
}

export function SecurityCard({ user, onPasswordChanged }: SecurityCardProps) {
  const [changing, setChanging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <Card
      title={
        <h2 className="settings-card-title">
          <Icon name="lock" />
          Login &amp; security
        </h2>
      }
    >
      <SettingRow title="Email" description={user.email} />

      <SettingRow title="Mobile" description={user.phone ? maskPhone(user.phone) : 'Not added'}>
        <Link to="/profile" className="btn btn-outline btn-sm">
          {user.phone ? 'Change' : 'Add'}
        </Link>
      </SettingRow>

      <SettingRow title="Password" description="Use a strong password you don't use anywhere else">
        <Button variant="outline" size="sm" onClick={() => setChanging(true)}>
          Change password
        </Button>
      </SettingRow>

      {notice && (
        <Alert variant="ok" className="settings-card-alert">
          {notice}
        </Alert>
      )}

      {changing && (
        <ChangePasswordModal
          onClose={() => setChanging(false)}
          onChanged={(message) => {
            setChanging(false);
            setNotice(message);
            onPasswordChanged();
          }}
        />
      )}
    </Card>
  );
}

export default SecurityCard;
