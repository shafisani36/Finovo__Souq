import { useEffect } from 'react';
import { ListingCard } from '../../components/listings/ListingCard';
import { useAsync } from '../../hooks/useAsync';
import { listingsService } from '../../services/listings.service';
import { recentlyViewed } from './stored-list';
import { t } from '../../i18n';

/** Ads this browser opened lately, newest first; hidden when there are none. Ads that went offline drop out */
export function RecentlyViewed({ excludeId, limit = 4 }: { excludeId?: string; limit?: number }) {
  const ids = recentlyViewed.useItems();
  const wanted = ids.filter((id) => id !== excludeId).slice(0, limit);
  const key = wanted.join(',');
  const listings = useAsync(() => listingsService.byIds(key ? key.split(',') : []), [key]);

  // Forget ads that are no longer live, so the list fills up with ones that are
  useEffect(() => {
    if (!listings.data) return;
    const live = new Set(listings.data.map((l) => l.id));
    key
      .split(',')
      .filter((id) => id && !live.has(id))
      .forEach(recentlyViewed.remove);
  }, [listings.data, key]);

  if (!listings.data?.length) return null;
  return (
    <section className="similar-ads" aria-labelledby="recently-viewed-title">
      <div className="similar-ads__head">
        <h2 id="recently-viewed-title" className="similar-ads__title">
          {t('Recently viewed')}
        </h2>
        <button type="button" className="link" onClick={recentlyViewed.clear}>
          {t('Clear')}
        </button>
      </div>
      <div className="listing-grid">
        {listings.data.map((listing) => (
          <ListingCard key={listing.id} listing={listing} />
        ))}
      </div>
    </section>
  );
}
