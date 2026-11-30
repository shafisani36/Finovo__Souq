import { Check, HandCoins, X } from 'lucide-react';
import type { Message, OfferStatus } from '../../types';
import { formatPrice } from '../../utils/format';
import { t } from '../../i18n';

export type OfferAction = 'accept' | 'decline' | 'withdraw';

const STATUS: Record<OfferStatus, string> = {
  pending: t('Waiting for an answer'),
  accepted: t('Accepted'),
  declined: t('Declined'),
  withdrawn: t('Withdrawn'),
};

interface OfferCardProps {
  message: Message;
  /** The viewer made this offer (the buyer) */
  mine: boolean;
  /** Left out where nobody may answer (the safety team view) */
  onAction?: (action: OfferAction) => void;
  busy?: boolean;
}

/** A price offer inside the chat; the seller accepts or declines, the buyer can take it back */
export function OfferCard({ message, mine, onAction, busy = false }: OfferCardProps) {
  const offer = message.offer;
  if (!offer) return null;
  const pending = offer.status === 'pending';
  return (
    <div className={`offer-card offer-card--${offer.status}`}>
      <span className="offer-card__label">
        <HandCoins size={15} aria-hidden="true" /> {mine ? t('Your offer') : t('Offer')}
      </span>
      <strong className="offer-card__amount tabular">{formatPrice(offer.amount)}</strong>
      <span className="offer-card__status">{STATUS[offer.status]}</span>
      {pending && onAction && (
        <div className="offer-card__actions">
          {mine ? (
            <button type="button" className="offer-card__btn" disabled={busy} onClick={() => onAction('withdraw')}>
              {t('Withdraw')}
            </button>
          ) : (
            <>
              <button type="button" className="offer-card__btn offer-card__btn--accept" disabled={busy} onClick={() => onAction('accept')}>
                <Check size={14} aria-hidden="true" /> {t('Accept')}
              </button>
              <button type="button" className="offer-card__btn" disabled={busy} onClick={() => onAction('decline')}>
                <X size={14} aria-hidden="true" /> {t('Decline')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
