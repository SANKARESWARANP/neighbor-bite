import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert } from "../../../shared/common-components/Alert/Alert";
import { Button } from "../../../shared/common-components/Button/Button";
import { Input } from "../../../shared/common-components/Input/Input";
import { Icon } from "../../../shared/icons/Icon";
import { getApiError } from "../../../shared/utils/api/errors";
import { forgotPassword } from "../api/auth.api";
import type { AuthNavState } from "../types/auth.types";
import { EMAIL_REGEX } from "../utils/auth.utils";
import "./AuthPages.scss";

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const navState = (useLocation().state ?? {}) as AuthNavState;

  const [email, setEmail] = useState(navState.email ?? "");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setEmailError("Email is required");
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setEmailError("Enter a valid email address");
      return;
    }

    setIsSubmitting(true);
    try {
      await forgotPassword({ email: trimmedEmail });
      // The server answers the same way whether or not the account exists.
      setSentTo(trimmedEmail);
    } catch (error) {
      setFormError(getApiError(error, "Unable to send a reset code. Please try again.").message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <Link to="/login" className="auth-back">
        <Icon name="left" size="sm" />
        Back to login
      </Link>

      <div className="auth-icon-badge">
        <Icon name="lock" size="lg" />
      </div>
      <h1 className="auth-title">Forgot your password?</h1>
      <p className="auth-subtitle">Enter your email address and we'll send you a reset code.</p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {formError && <Alert variant="danger">{formError}</Alert>}

        <Input
          id="forgot-email"
          label="Email address"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          prefixIcon={<Icon name="mail" />}
          value={email}
          error={emailError}
          onChange={(e) => {
            setEmail(e.target.value);
            setEmailError(undefined);
          }}
        />

        {sentTo ? (
          <>
            <Alert variant="ok">
              If an account exists for <b>{sentTo}</b>, we've sent a 6-digit code. It expires in 10
              minutes.
            </Alert>
            <Button
              type="button"
              size="lg"
              fullWidth
              onClick={() => navigate("/reset-password", { state: { email: sentTo } })}
              icon={<Icon name="right" size="sm" />}
            >
              Enter reset code
            </Button>
            <Button type="submit" variant="ghost" fullWidth isLoading={isSubmitting}>
              Send the code again
            </Button>
          </>
        ) : (
          <Button type="submit" size="lg" fullWidth isLoading={isSubmitting}>
            Send reset code
          </Button>
        )}
      </form>
    </>
  );
}
