import { useState } from "react";
import { Input, type InputProps } from "../../../shared/common-components/Input/Input";
import { Icon } from "../../../shared/icons/Icon";
import "./PasswordField.scss";

type PasswordFieldProps = Omit<InputProps, "type" | "suffix" | "prefixIcon">;

/** Password input with the lock icon and a show/hide toggle. */
export function PasswordField(props: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <Input
      {...props}
      type={visible ? "text" : "password"}
      prefixIcon={<Icon name="lock" />}
      suffix={
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
        >
          <Icon name={visible ? "eye-off" : "eye"} size="sm" />
        </button>
      }
    />
  );
}

export default PasswordField;
