import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert } from "../../../shared/common-components/Alert/Alert";
import { Button } from "../../../shared/common-components/Button/Button";
import { Checkbox } from "../../../shared/common-components/Checkbox/Checkbox";
import { Input } from "../../../shared/common-components/Input/Input";
import { PasswordStrength } from "../../../shared/common-components/PasswordStrength/PasswordStrength";
import { Icon } from "../../../shared/icons/Icon";
import { getApiError } from "../../../shared/utils/api/errors";
import { validatePassword } from "../../../shared/utils/password";
import { registerUser } from "../api/auth.api";
import { useAuth } from "../context/AuthContext";
import { PasswordField } from "../components/PasswordField";
import { EMAIL_REGEX, homePathFor } from "../utils/auth.utils";
import "./AuthPages.scss";

interface FormValues {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
}

type FieldErrors = Partial<Record<keyof FormValues, string>>;

const INITIAL_VALUES: FormValues = {
  name: "",
  email: "",
  password: "",
  confirmPassword: "",
  acceptTerms: false,
};

function validate(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  const name = values.name.trim();
  const email = values.email.trim();

  if (!name) errors.name = "Full name is required";
  else if (name.length > 150) errors.name = "Name must be at most 150 characters";

  if (!email) errors.email = "Email is required";
  else if (!EMAIL_REGEX.test(email) || email.length > 255) errors.email = "Enter a valid email address";

  const passwordError = validatePassword(values.password);
  if (passwordError) errors.password = passwordError;

  if (!values.confirmPassword) errors.confirmPassword = "Confirm your password";
  else if (values.confirmPassword !== values.password) errors.confirmPassword = "Passwords don't match";

  if (!values.acceptTerms) errors.acceptTerms = "You need to agree to continue";

  return errors;
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function setField<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      const response = await registerUser({
        display_name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      // No verification step: the new account is logged in straight away.
      login(response.data.accessToken, response.data.user, true);
      navigate(homePathFor(response.data.user), { replace: true });
    } catch (error) {
      const { status, message } = getApiError(error, "Unable to create your account. Please try again.");
      if (status === 409) {
        setFieldErrors({ email: "An account with this email already exists" });
      } else {
        setFormError(message);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <h1 className="auth-title">Create your account</h1>
      <p className="auth-subtitle">One account lets you share food and collect it.</p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {formError && <Alert variant="danger">{formError}</Alert>}

        <Input
          id="register-name"
          label="Full name"
          required
          placeholder="Your name"
          autoComplete="name"
          prefixIcon={<Icon name="user" />}
          value={values.name}
          error={fieldErrors.name}
          onChange={(e) => setField("name", e.target.value)}
        />

        <Input
          id="register-email"
          label="Email address"
          type="email"
          required
          placeholder="you@example.com"
          autoComplete="email"
          prefixIcon={<Icon name="mail" />}
          hint="You'll use this to log in and reset your password."
          value={values.email}
          error={fieldErrors.email}
          onChange={(e) => setField("email", e.target.value)}
        />

        <div className="auth-field-group">
          <PasswordField
            id="register-password"
            label="Password"
            required
            placeholder="Create a password"
            autoComplete="new-password"
            value={values.password}
            error={fieldErrors.password}
            onChange={(e) => setField("password", e.target.value)}
          />
          <PasswordStrength password={values.password} />
          <span className="auth-hint">
            Strong: 8+ characters with upper and lower case, a number and a symbol.
          </span>
        </div>

        <PasswordField
          id="register-confirm-password"
          label="Confirm password"
          required
          placeholder="Re-enter your password"
          autoComplete="new-password"
          value={values.confirmPassword}
          error={fieldErrors.confirmPassword}
          onChange={(e) => setField("confirmPassword", e.target.value)}
        />

        <Checkbox
          checked={values.acceptTerms}
          error={fieldErrors.acceptTerms}
          onChange={(e) => setField("acceptTerms", e.target.checked)}
          label={
            <>
              I agree to the <span className="auth-link">Terms</span>,{" "}
              <span className="auth-link">Privacy Policy</span> and{" "}
              <span className="auth-link">Food Safety Guidelines</span>.
            </>
          }
        />

        <Button type="submit" size="lg" fullWidth isLoading={isSubmitting}>
          Create account
        </Button>
      </form>

      <p className="auth-footer">
        Already have an account?{" "}
        <Link to="/login" className="auth-link strong">
          Log in
        </Link>
      </p>
    </>
  );
}
