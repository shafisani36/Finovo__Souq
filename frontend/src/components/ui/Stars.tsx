import { useState } from 'react';
import { Star } from 'lucide-react';
import { t } from '../../i18n';

/** Five stars filled to the rating (halves are rounded to the nearest whole star) */
export function Stars({ rating, size = 15 }: { rating: number; size?: number }) {
  const filled = Math.round(rating);
  return (
    <span className="stars" role="img" aria-label={t('{rating} out of 5 stars', { rating })}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} className={n <= filled ? 'stars__on' : 'stars__off'} aria-hidden="true" />
      ))}
    </span>
  );
}

const LABELS = ['', t('Poor'), t('Fair'), t('Good'), t('Very good'), t('Excellent')];

/** Star picker that works with a mouse, touch and the keyboard (it is a radio group) */
export function StarInput({ value, onChange, error }: { value: number; onChange: (rating: number) => void; error?: string }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="star-input">
      <div className="star-input__stars" role="radiogroup" aria-label={t('Rating')} onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={t('{rating} out of 5 stars', { rating: n })}
            className={`star-input__star${n <= shown ? ' is-on' : ''}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(n)}
          >
            <Star size={30} aria-hidden="true" />
          </button>
        ))}
      </div>
      <span className="star-input__label">{shown ? LABELS[shown] : t('Tap a star')}</span>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
