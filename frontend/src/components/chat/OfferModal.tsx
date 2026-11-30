import { useState } from 'react';
import { Button } from '../ui/Button';
import { InputField } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { formatPrice } from '../../utils/format';
import { t } from '../../i18n';

interface OfferModalProps {
  open: boolean;
  askingPrice: number;
  /** A waiting offer is replaced by the new one */
  hasPendingOffer: boolean;
  onClose: () => void;
  onSubmit: (amount: number) => Promise<boolean>;
}

const SUGGESTED_DISCOUNTS = [0.05, 0.1, 0.15];

export function OfferModal({ open, askingPrice, hasPendingOffer, onClose, onSubmit }: OfferModalProps) {
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const submit = async () => {
    const value = Number(amount);
    if (!amount || !Number.isInteger(value) || value < 1) return setError(t('Enter an amount in whole riyals.'));
    if (value > askingPrice) return setError(t('An offer cannot be higher than the asking price.'));
    setSending(true);
    const sent = await onSubmit(value);
    setSending(false);
    if (sent) {
      setAmount('');
      setError('');
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      title={t('Make an offer')}
      description={t('Asking price: {price}', { price: formatPrice(askingPrice) })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button variant="primary" isLoading={sending} onClick={() => void submit()}>
            {t('Send offer')}
          </Button>
        </>
      }
    >
      <div className="offer-form">
        <InputField
          label={t('Your offer (SAR)')}
          type="number"
          inputMode="numeric"
          min={1}
          max={askingPrice}
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setError('');
          }}
          error={error}
          autoFocus
        />
        <div className="chip-row chip-row--wrap">
          {SUGGESTED_DISCOUNTS.map((d) => {
            const value = Math.round((askingPrice * (1 - d)) / 10) * 10;
            return (
              <button key={d} type="button" className="chip" aria-pressed={amount === String(value)} onClick={() => setAmount(String(value))}>
                <span className="tabular">{formatPrice(value)}</span>
              </button>
            );
          })}
        </div>
        {hasPendingOffer && <p className="text-muted">{t('This replaces your offer that is still waiting for an answer.')}</p>}
      </div>
    </Modal>
  );
}
