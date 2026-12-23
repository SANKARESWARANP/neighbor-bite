import React from 'react';
import '../Input/Input.scss';
import './Textarea.scss';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
}

// Multi-line version of Input; shares its label, hint and error styles.
export const Textarea: React.FC<TextareaProps> = ({
  label,
  hint,
  error,
  required,
  className = '',
  id,
  ...rest
}) => {
  const textareaId = id || (label ? `textarea-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);
  const messageId = textareaId ? `${textareaId}-message` : undefined;

  return (
    <div className={`form-field ${className}`}>
      {label && (
        <label htmlFor={textareaId} className="form-label">
          {label} {required && <span className="req">*</span>}
        </label>
      )}

      <textarea
        id={textareaId}
        className={`textarea-control ${error ? 'is-error' : ''}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? messageId : undefined}
        required={required}
        {...rest}
      />

      {error ? (
        <span className="form-error" id={messageId}>
          {error}
        </span>
      ) : hint ? (
        <span className="form-hint" id={messageId}>
          {hint}
        </span>
      ) : null}
    </div>
  );
};

export default Textarea;
