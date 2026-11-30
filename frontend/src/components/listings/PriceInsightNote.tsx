import { TrendingDown, TrendingUp, Scale } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync';
import { listingsService } from '../../services/listings.service';
import type { PriceInsight } from '../../types';
import { formatPrice } from '../../utils/format';
import { t, tn } from '../../i18n';

const VERDICT: Record<PriceInsight['verdict'], { label: string; icon: typeof Scale }> = {
  below: { label: t('Below the usual price'), icon: TrendingDown },
  fair: { label: t('Fair price'), icon: Scale },
  above: { label: t('Above the usual price'), icon: TrendingUp },
};

/** How the asking price compares with similar ads; hidden when there are too few to compare with */
export function PriceInsightNote({ listingId }: { listingId: string }) {
  const insight = useAsync(() => listingsService.priceInsight(listingId), [listingId]);
  const data = insight.data;
  if (!data) return null;
  const { label, icon: Icon } = VERDICT[data.verdict];
  const where = data.scope === 'city' && data.city ? t('in {city}', { city: t(data.city) }) : t('across Saudi Arabia');
  return (
    <div className={`price-insight price-insight--${data.verdict}`}>
      <span className="price-insight__verdict">
        <Icon size={15} aria-hidden="true" /> {label}
      </span>
      <p className="price-insight__text">
        {t('Similar ads {where} usually ask {low} to {high}.', { where, low: formatPrice(data.low), high: formatPrice(data.high) })}{' '}
        <span className="price-insight__basis">{tn(data.sampleSize, 'Based on {count} similar ad.', 'Based on {count} similar ads.')}</span>
      </p>
    </div>
  );
}
