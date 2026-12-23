import { useState, type FormEvent } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Modal } from '../../../shared/common-components/Modal/Modal';
import { PasswordRules } from '../../../shared/common-components/PasswordRules/PasswordRules';
import { PasswordStrength } from '../../../shared/common-components/PasswordStrength/PasswordStrength';
import { getApiError } from '../../../shared/utils/api/errors';
import { validatePassword } from '../../../shared/utils/password';
import { PasswordField } from '../../auth/components/PasswordField';
import { changePassword } from '../api/settings.api';

interface FieldErrors {
  current?: string;
  next?: string;
  confirm?: string;
}

interface ChangePasswordModalProps {
  onClose: () => void;
  /** Called with the server's message after the password is changed. */
  onChanged: (message: string) => void;
}

export function ChangePasswordModal({ onClose, onChanged }: ChangePasswordModalProps) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [reused, setReused] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function validate(): boolean {
    const found: FieldErrors = {};
    if (!current) found.current = 'Enter your current password';
    found.next = validatePassword(next);
    if (!found.next && next === current) found.next = 'Choose a password different from your current one';
    if (!confirm) found.confirm = 'Re-enter the new password';
    else if (confirm !== next) found.confirm = "Passwords don't match";

    const cleaned = Object.fromEntries(Object.entries(found).filter(([, v]) => v)) as FieldErrors;
    setErrors(cleaned);
    return Object.keys(cleaned).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!validate()) return;

    setSaving(true);
    try {
      onChanged(await changePassword({ current_password: current, new_password: next }));
    } catch (error) {
      const { code, message } = getApiError(error, 'Could not change your password. Please try again.');
      if (code === 'WRONG_PASSWORD') {
        setErrors({ current: message });
        setCurrent('');
      } else if (code === 'PASSWORD_REUSED') {
        setReused(next);
        setErrors({ next: message });
      } else {
        setFormError(message);
      }
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Change password"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="change-password-form" isLoading={saving}>
            Change password
          </Button>
        </>
      }
    >
      <form id="change-password-form" className="settings-form" onSubmit={handleSubmit} noValidate>
        <PasswordField
          id="settings-current-password"
          label="Current password"
          autoComplete="current-password"
          value={current}
          error={errors.current}
          onChange={(e) => {
            setCurrent(e.target.value);
            setErrors((v) => ({ ...v, current: undefined }));
          }}
        />

        <div className="settings-field-group">
          <PasswordField
            id="settings-new-password"
            label="New password"
            autoComplete="new-password"
            value={next}
            error={errors.next}
            onChange={(e) => {
              setNext(e.target.value);
              setErrors((v) => ({ ...v, next: undefined }));
            }}
          />
          <PasswordStrength password={next} />
        </div>

        <PasswordField
          id="settings-confirm-password"
          label="Confirm new password"
          autoComplete="new-password"
          value={confirm}
          error={errors.confirm}
          onChange={(e) => {
            setConfirm(e.target.value);
            setErrors((v) => ({ ...v, confirm: undefined }));
          }}
        />

        <PasswordRules
          password={next}
          historyStatus={reused !== null && next === reused ? 'failed' : 'unchecked'}
        />

        <p className="settings-note">You'll stay logged in here. Your other devices will be logged out.</p>

        {formError && <Alert variant="danger">{formError}</Alert>}
      </form>
    </Modal>
  );
}

export default ChangePasswordModal;
