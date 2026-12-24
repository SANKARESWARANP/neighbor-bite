import { useState } from 'react';
import { RATING_WORDS } from '../utils/tags';
import './Stars.scss';

/** Read-only stars: whole stars for a review, rounded to the nearest half for an average. */
export function Stars({ value, size = 'sm' }: { value: number; size?: 'sm' | 'md' }) {
  const rounded = Math.round(value * 2) / 2;
  return (
    <span className={`stars stars-${size}`} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= rounded ? 'on' : n - 0.5 === rounded ? 'half' : ''} aria-hidden="true">
          ★
        </span>
      ))}
    </span>
  );
}

/** Star picker: a radio group, so it works with the keyboard (arrow keys) too. */
export function StarInput({ value, onChange, name, error }: { value: number; onChange: (value: number) => void; name: string; error?: boolean }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="star-input">
      <div className={`star-input-row${error ? ' error' : ''}`} role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= shown ? 'on' : ''} onMouseEnter={() => setHover(n)}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" />
            <span aria-hidden="true">★</span>
            <span className="sr-only">
              {n} star{n === 1 ? '' : 's'}, {RATING_WORDS[n]}
            </span>
          </label>
        ))}
      </div>
      <span className="star-input-word">{shown ? RATING_WORDS[shown] : 'Tap to rate'}</span>
    </div>
  );
}
