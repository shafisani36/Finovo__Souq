import { formatPrice } from '../../utils/format';
import { t } from '../../i18n';

// Inbox previews the server writes itself; everything else is the person's own words and is never translated
const SERVER_PREVIEWS = new Set(['Photo', 'Voice message', 'Message deleted']);

const OFFER_PREVIEW = /^Offer: SAR ([\d,]+)$/;

export const chatPreview = (text: string) => {
  if (SERVER_PREVIEWS.has(text)) return t(text);
  const offer = OFFER_PREVIEW.exec(text);
  return offer ? t('Offer: {amount}', { amount: formatPrice(Number(offer[1].replace(/,/g, ''))) }) : text;
};
