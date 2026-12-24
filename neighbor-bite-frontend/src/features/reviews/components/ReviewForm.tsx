import { useState } from 'react';
import { Alert } from '../../../shared/common-components/Alert/Alert';
import { Button } from '../../../shared/common-components/Button/Button';
import { Textarea } from '../../../shared/common-components/Textarea/Textarea';
import { getApiError } from '../../../shared/utils/api/errors';
import type { ReviewInput } from '../types/reviews.types';
import { tagLabel } from '../utils/tags';
import { StarInput } from './Stars';

export const COMMENT_MAX = 1000;

interface ReviewFormProps {
  /** Unique per form on the page (the radio group's name) */
  id: string;
  tags: readonly string[];
  initial?: ReviewInput;
  submitLabel: string;
  onSubmit: (input: ReviewInput) => Promise<void>;
  onCancel?: () => void;
  /** Shown left of the buttons */
  footnote?: React.ReactNode;
}

// Stars, tag chips and an optional comment. Used for new reviews and edits.
export function ReviewForm({ id, tags, initial, submitLabel, onSubmit, onCancel, footnote }: ReviewFormProps) {
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [chosen, setChosen] = useState<string[]>(initial?.tags ?? []);
  const [comment, setComment] = useState(initial?.comment ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missingRating, setMissingRating] = useState(false);

  function toggle(tag: string) {
    setChosen((current) => (current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag]));
  }

  async function submit() {
    if (!rating) {
      setMissingRating(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ rating, tags: chosen, comment: comment.trim() || null });
    } catch (err) {
      setError(getApiError(err, 'Could not save your review.').message);
      setSaving(false);
    }
  }

  return (
    <div className="rv-form">
      <div className="rv-field">
        <span className="rv-label" id={`${id}-rating`}>
          Your rating
        </span>
        <StarInput
          name={`${id}-stars`}
          value={rating}
          error={missingRating}
          onChange={(value) => {
            setRating(value);
            setMissingRating(false);
          }}
        />
        {missingRating && <span className="rv-error">Choose a rating from 1 to 5 stars.</span>}
      </div>

      <div className="rv-chips" role="group" aria-label="What went well (optional)">
        {tags.map((tag) => (
          <button key={tag} type="button" className={`rv-chip${chosen.includes(tag) ? ' on' : ''}`} aria-pressed={chosen.includes(tag)} onClick={() => toggle(tag)}>
            {tagLabel(tag)}
          </button>
        ))}
      </div>

      <Textarea
        aria-label="Share details (optional)"
        placeholder="Share details (optional)"
        rows={3}
        maxLength={COMMENT_MAX}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        hint={comment.length > COMMENT_MAX * 0.8 ? `${comment.length}/${COMMENT_MAX}` : undefined}
      />

      {error && <Alert variant="danger">{error}</Alert>}

      <div className="rv-form-foot">
        <span className="rv-footnote">{footnote}</span>
        <div className="rv-form-buttons">
          {onCancel && (
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={submit} isLoading={saving}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
