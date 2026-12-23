import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert } from "../../../shared/common-components/Alert/Alert";
import { Button } from "../../../shared/common-components/Button/Button";
import { Input } from "../../../shared/common-components/Input/Input";
import { OtpInput } from "../../../shared/common-components/OtpInput/OtpInput";
import { PasswordRules } from "../../../shared/common-components/PasswordRules/PasswordRules";
import { PasswordStrength } from "../../../shared/common-components/PasswordStrength/PasswordStrength";
import { Icon } from "../../../shared/icons/Icon";
import { getApiError } from "../../../shared/utils/api/errors";
import { validatePassword } from "../../../shared/utils/password";
import { resetPassword } from "../api/auth.api";
import { PasswordField } from "../components/PasswordField";
import type { AuthNavState } from "../types/auth.types";
import { EMAIL_REGEX } from "../utils/auth.utils";
import "./AuthPages.scss";

const CODE_LENGTH = 6;

interface FieldErrors {
  email?: string;
  code?: string;
  password?: string;
  confirmPassword?: string;
}

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const navState = (useLocation().state ?? {}) as AuthNavState;

  // Arriving from the forgot password page, the email is already known.
  // Opened directly, the user types it in.
  const knownEmail = navState.email?.trim() || null;

  const [email, setEmail] = useState(knownEmail ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The last password the server turned down as recently used. The history
  // rule shows as failed while the field still holds that password.
  const [reusedPassword, setReusedPassword] = useState<string | null>(null);
  const historyStatus = reusedPassword !== null && password === reusedPassword ? "failed" : "unchecked";

  function clearError(key: keyof FieldErrors) {
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function validate(): boolean {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) errors.email = "Email is required";
    else if (!EMAIL_REGEX.test(trimmedEmail)) errors.email = "Enter a valid email address";

    if (code.length !== CODE_LENGTH) errors.code = "Enter the 6-digit code from your email";

    const passwordError = validatePassword(password);
    if (passwordError) errors.password = passwordError;

    if (!confirmPassword) errors.confirmPassword = "Confirm your new password";
    else if (confirmPassword !== password) errors.confirmPassword = "Passwords don't match";

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (!validate()) return;

    setIsSubmitting(true);
    try {
      await resetPassword({ email: email.trim(), code, new_password: password });
      navigate("/login", {
        replace: true,
        state: {
          email: email.trim(),
          notice: "Your password has been changed. Log in with your new password.",
        } satisfies AuthNavState,
      });
    } catch (error) {
      const { code: errorCode, message } = getApiError(
        error,
        "Unable to reset your password. Please try again.",
      );
      if (errorCode === "INVALID_RESET_CODE") {
        setFieldErrors({ code: "That code is wrong or has expired" });
        setCode("");
      } else if (errorCode === "PASSWORD_REUSED") {
        setReusedPassword(password);
        setFieldErrors({ password: message });
      } else {
        setFormError(message);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <h1 className="auth-title">Set a new password</h1>
      <p className="auth-subtitle">
        {knownEmail ? (
          <>
            Enter the code we sent to <b>{knownEmail}</b> and choose a new password.{" "}
            <Link to="/forgot-password" state={{ email: knownEmail }} className="auth-link">
              Change
            </Link>
          </>
        ) : (
          "Enter the code we sent and choose a new password."
        )}
      </p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {formError && <Alert variant="danger">{formError}</Alert>}

        {!knownEmail && (
          <Input
            id="reset-email"
            label="Email address"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            prefixIcon={<Icon name="mail" />}
            value={email}
            error={fieldErrors.email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearError("email");
            }}
          />
        )}

        <div className="auth-field-group" role="group" aria-labelledby="reset-code-label">
          <span className="auth-field-label" id="reset-code-label">
            Reset code
          </span>
          <OtpInput
            length={CODE_LENGTH}
            value={code}
            className="auth-otp"
            onChange={(value) => {
              setCode(value);
              clearError("code");
            }}
          />
          {fieldErrors.code && <span className="auth-field-error">{fieldErrors.code}</span>}
        </div>

        <div className="auth-field-group">
          <PasswordField
            id="reset-new-password"
            label="New password"
            placeholder="Create a new password"
            autoComplete="new-password"
            value={password}
            error={fieldErrors.password}
            onChange={(e) => {
              setPassword(e.target.value);
              clearError("password");
            }}
          />
          <PasswordStrength password={password} />
        </div>

        <PasswordField
          id="reset-confirm-password"
          label="Confirm new password"
          placeholder="Re-enter your new password"
          autoComplete="new-password"
          value={confirmPassword}
          error={fieldErrors.confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            clearError("confirmPassword");
          }}
        />

        <PasswordRules password={password} historyStatus={historyStatus} />

        <Button type="submit" size="lg" fullWidth isLoading={isSubmitting}>
          Reset password
        </Button>
      </form>

      <p className="auth-footer">
        Didn't get a code?{" "}
        <Link to="/forgot-password" state={{ email: email.trim() }} className="auth-link strong">
          Send a new one
        </Link>
      </p>
    </>
  );
}
