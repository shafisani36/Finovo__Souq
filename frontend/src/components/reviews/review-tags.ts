import type { ReviewTag } from '../../types';
import { t } from '../../i18n';

export const REVIEW_TAG_LABELS: Record<ReviewTag, string> = {
  responsive: t('Quick to reply'),
  friendly: t('Friendly'),
  reliable: t('Kept their word'),
  as_described: t('Item as described'),
};
