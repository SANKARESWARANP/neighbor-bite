import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Modal } from '../../../shared/common-components/Modal/Modal';
import { OtpInput } from '../../../shared/common-components/OtpInput/OtpInput';
import { getApiError } from '../../../shared/utils/api/errors';
import { useAuth } from '../../auth/context/AuthContext';
import { PasswordField } from '../../auth/components/PasswordField';
import type { AuthNavState } from '../../auth/types/auth.types';
import { deleteAccount, requestDeletionCode } from '../api/settings.api';

const CODE_LENGTH = 6;

const BLOCKING_CODES = ['HAS_OPEN_ITEMS', 'ADMIN_ACCOUNT'];

interface DeleteAccountModalProps {
  onClose: () => void;
}

export function DeleteAccountModal({ onClose }: DeleteAccountModalProps) {
  const navigate = useNavigate();
  const { logout } = useAuth();

  const [step, setStep] = useState<'password' | 'code'>('password');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<{ blocking: boolean; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<'send' | 'resend' | 'delete' | null>(null);

  async function sendCode(isResend: boolean) {
    setError(null);
    setNotice(null);
    setBusy(isResend ? 'resend' : 'send');
    try {
      const { email } = await requestDeletionCode(password);
      setSentTo(email);
      setCode('');
      setStep('code');
      if (isResend) setNotice('We sent a new code.');
    } catch (sendError) {
      const { code: errorCode, message } = getApiError(sendError, 'Could not send the code. Please try again.');
      if (errorCode === 'WRONG_PASSWORD') {
        setStep('password');
        setPassword('');
        setPasswordError(message);
      } else {
        setError({ blocking: BLOCKING_CODES.includes(errorCode ?? ''), message });
      }
    } finally {
      setBusy(null);
    }
  }

  function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password) {
      setPasswordError('Enter your password');
      return;
    }
    void sendCode(false);
  }

  async function handleDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code.length !== CODE_LENGTH) {
      setError({ blocking: false, message: `Enter the ${CODE_LENGTH}-digit code` });
      return;
    }

    setError(null);
    setNotice(null);
    setBusy('delete');
    try {
      await deleteAccount(password, code);
      const state: AuthNavState = { notice: 'Your account was deleted. Thanks for sharing food with your neighbours.' };
      navigate('/login', { replace: true, state });
      void logout();
    } catch (deleteError) {
      const { code: errorCode, message } = getApiError(deleteError, 'Could not delete your account. Please try again.');
      if (errorCode === 'WRONG_PASSWORD') {
        setStep('password');
        setPassword('');
        setPasswordError(message);
      } else {
        setError({ blocking: BLOCKING_CODES.includes(errorCode ?? ''), message });
        if (errorCode === 'INVALID_CODE') setCode('');
      }
      setBusy(null);
    }
  }

  const footer =
    step === 'password' ? (
      <>
        <Button variant="ghost" onClick={onClose} disabled={busy !== null}>
          Cancel
        </Button>
        <Button type="submit" form="delete-account-form" variant="danger" isLoading={busy === 'send'}>
          Send code
        </Button>
      </>
    ) : (
      <>
        <Button variant="ghost" onClick={onClose} disabled={busy !== null}>
          Cancel
        </Button>
        <Button
          type="submit"
          form="delete-account-form"
          variant="danger"
          isLoading={busy === 'delete'}
          disabled={code.length !== CODE_LENGTH || busy === 'resend'}
        >
          Delete my account
        </Button>
      </>
    );

  return (
    <Modal isOpen onClose={onClose} iconVariant="danger" title="Delete your account?" footer={footer}>
      {step === 'password' ? (
        <form id="delete-account-form" className="settings-form" onSubmit={handlePasswordSubmit} noValidate>
          <ul className="delete-facts">
            <li>Your profile, photo, addresses, preferences, notifications and AI chats are deleted.</li>
            <li>Your past donations and collections stay in our records, but no longer show your name.</li>
            <li>You'll be logged out everywhere. This can't be undone.</li>
          </ul>

          <PasswordField
            id="delete-account-password"
            label="Enter your password to continue"
            autoComplete="current-password"
            value={password}
            error={passwordError}
            onChange={(e) => {
              setPassword(e.target.value);
              setPasswordError(undefined);
            }}
          />
          <p className="settings-note">We'll email you a code to confirm it's you.</p>

          {error && <Alert variant={error.blocking ? 'warn' : 'danger'}>{error.message}</Alert>}
        </form>
      ) : (
        <form id="delete-account-form" className="settings-form" onSubmit={handleDelete} noValidate>
          <p>
            Enter the {CODE_LENGTH}-digit code we sent to <b>{sentTo}</b>. It expires in 10 minutes.
          </p>

          <OtpInput
            length={CODE_LENGTH}
            value={code}
            onChange={(value) => {
              setCode(value);
              setError(null);
            }}
            disabled={busy === 'delete'}
            className="delete-otp"
          />

          <p className="settings-note">
            Didn't get it?{' '}
            <button
              type="button"
              className="settings-link"
              disabled={busy !== null}
              onClick={() => void sendCode(true)}
            >
              {busy === 'resend' ? 'Sending…' : 'Send a new code'}
            </button>
          </p>

          {notice && <Alert variant="ok">{notice}</Alert>}
          {error && <Alert variant={error.blocking ? 'warn' : 'danger'}>{error.message}</Alert>}
        </form>
      )}
    </Modal>
  );
}

export default DeleteAccountModal;
