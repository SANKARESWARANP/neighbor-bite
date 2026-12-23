import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Modal } from '../../../shared/common-components/Modal/Modal';
import { getApiError } from '../../../shared/utils/api/errors';
import { useAuth } from '../../auth/context/AuthContext';
import { PasswordField } from '../../auth/components/PasswordField';
import type { AuthNavState } from '../../auth/types/auth.types';
import { deactivateAccount } from '../api/settings.api';

const BLOCKING_CODES = ['HAS_OPEN_ITEMS', 'ADMIN_ACCOUNT'];

interface DeactivateAccountModalProps {
  onClose: () => void;
}

export function DeactivateAccountModal({ onClose }: DeactivateAccountModalProps) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [error, setError] = useState<{ blocking: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!password) {
      setPasswordError('Enter your password');
      return;
    }

    setSaving(true);
    try {
      await deactivateAccount(password);
      const state: AuthNavState = {
        email: user?.email,
        notice: 'Your account is deactivated. Log in any time to reactivate it.',
      };
      navigate('/login', { replace: true, state });
      void logout();
    } catch (deactivateError) {
      const { code, message } = getApiError(deactivateError, 'Could not deactivate your account. Please try again.');
      if (code === 'WRONG_PASSWORD') {
        setPassword('');
        setPasswordError(message);
      } else {
        setError({ blocking: BLOCKING_CODES.includes(code ?? ''), message });
      }
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Deactivate your account?"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="deactivate-account-form" variant="danger" isLoading={saving}>
            Deactivate
          </Button>
        </>
      }
    >
      <form id="deactivate-account-form" className="settings-form" onSubmit={handleSubmit} noValidate>
        <ul className="delete-facts">
          <li>Your profile and posts are hidden from other people.</li>
          <li>You'll be logged out on every device.</li>
          <li>Nothing is deleted. Log in again any time to reactivate your account.</li>
        </ul>

        <PasswordField
          id="deactivate-account-password"
          label="Enter your password to continue"
          autoComplete="current-password"
          value={password}
          error={passwordError}
          onChange={(e) => {
            setPassword(e.target.value);
            setPasswordError(undefined);
          }}
        />

        {error && <Alert variant={error.blocking ? 'warn' : 'danger'}>{error.message}</Alert>}
      </form>
    </Modal>
  );
}

export default DeactivateAccountModal;
