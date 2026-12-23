import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert } from "../../../shared/common-components/Alert/Alert";
import { Button } from "../../../shared/common-components/Button/Button";
import { Checkbox } from "../../../shared/common-components/Checkbox/Checkbox";
import { Input } from "../../../shared/common-components/Input/Input";
import { Icon } from "../../../shared/icons/Icon";
import { getApiError } from "../../../shared/utils/api/errors";
import { loginUser } from "../api/auth.api";
import { useAuth } from "../context/AuthContext";
import { PasswordField } from "../components/PasswordField";
import type { AuthNavState } from "../types/auth.types";
import { EMAIL_REGEX, homePathFor } from "../utils/auth.utils";
import "./AuthPages.scss";

interface FieldErrors {
  email?: string;
  password?: string;
}

// "Incorrect email or password. 3 attempts left." (from the wireframe)
function incorrectPasswordMessage(attemptsLeft: number | undefined): string {
  const base = "Incorrect email or password.";
  if (attemptsLeft === undefined) return base;
  return `${base} ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left.`;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const navState = (useLocation().state ?? {}) as AuthNavState;

  const [email, setEmail] = useState(navState.email ?? "");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function validate(): boolean {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = "Email is required";
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = "Enter a valid email address";
    }

    if (!password) {
      errors.password = "Password is required";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const response = await loginUser({ email: email.trim(), password });
      login(response.data.accessToken, response.data.user, remember);
      navigate(homePathFor(response.data.user), { replace: true });
    } catch (error) {
      const { status, message, data } = getApiError(error, "Unable to log in. Please try again.");
      if (status === 401) {
        // Same message for an unknown email or a wrong password.
        setFieldErrors({ password: incorrectPasswordMessage(data?.attemptsLeft) });
        setPassword("");
      } else {
        setFormError(message);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <h1 className="auth-title">Welcome back</h1>
      <p className="auth-subtitle">Log in to share and collect food near you.</p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {navState.notice && !formError && <Alert variant="ok">{navState.notice}</Alert>}
        {formError && <Alert variant="danger">{formError}</Alert>}

        <Input
          id="login-email"
          label="Email address"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          prefixIcon={<Icon name="mail" />}
          value={email}
          error={fieldErrors.email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
        />

        <PasswordField
          id="login-password"
          label="Password"
          labelAction={
            <Link to="/forgot-password" state={{ email: email.trim() }} className="auth-link">
              Forgot password?
            </Link>
          }
          placeholder="Enter your password"
          autoComplete="current-password"
          value={password}
          error={fieldErrors.password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
          }}
        />

        <Checkbox
          label="Keep me logged in on this device"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
        />

        <Button type="submit" size="lg" fullWidth isLoading={isSubmitting}>
          Log in
        </Button>
      </form>

      <p className="auth-footer">
        New to NeighborBite?{" "}
        <Link to="/register" className="auth-link strong">
          Create an account
        </Link>
      </p>
      <p className="auth-note">Admin? You'll be taken to the admin console after logging in.</p>
    </>
  );
}
