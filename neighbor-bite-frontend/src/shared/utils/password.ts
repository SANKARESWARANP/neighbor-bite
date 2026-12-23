export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_HISTORY_COUNT = 3;

export interface PasswordRule {
  id: 'length' | 'case' | 'numberSymbol';
  label: string;
  test: (password: string) => boolean;
}

export const PASSWORD_RULES: PasswordRule[] = [
  {
    id: 'length',
    label: `At least ${PASSWORD_MIN_LENGTH} characters`,
    test: (p) => p.length >= PASSWORD_MIN_LENGTH,
  },
  {
    id: 'case',
    label: 'Upper and lower case letters',
    test: (p) => /[a-z]/.test(p) && /[A-Z]/.test(p),
  },
  {
    id: 'numberSymbol',
    label: 'A number and a symbol',
    test: (p) => /\d/.test(p) && /[^A-Za-z0-9]/.test(p),
  },
];

/** Strength from 0 (empty) to 4 */
export function getPasswordStrength(password: string): number {
  if (!password) return 0;
  let score = 0;
  if (password.length >= PASSWORD_MIN_LENGTH) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

export const STRENGTH_LABELS = ['', 'Weak', 'Fair', 'Good', 'Strong'] as const;

export function validatePassword(password: string): string | undefined {
  if (!password) return 'Password is required';
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password must be at most ${PASSWORD_MAX_LENGTH} characters`;
  }
  const failed = PASSWORD_RULES.find((rule) => !rule.test(password));
  if (failed) {
    return 'Use 8+ characters with upper and lower case, a number and a symbol';
  }
  return undefined;
}
