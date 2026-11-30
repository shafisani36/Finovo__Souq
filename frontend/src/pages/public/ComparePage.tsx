import { useEffect } from 'react';
import { GitCompareArrows, MapPin, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ListingImage } from '../../components/listings/ListingImage';
import { PageHero } from '../../components/marketing/PageHero';
import { ButtonLink } from '../../components/ui/Button';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { compareList, MAX_COMPARE } from '../../features/browsing/stored-list';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { categoriesService } from '../../services/categories.service';
import { listingsService } from '../../services/listings.service';
import type { Category, CategoryField, Listing } from '../../types';
import { formatNumber, formatPrice, formatRelative, LISTING_TYPE_LABELS } from '../../utils/format';
import { t } from '../../i18n';

const fieldValue = (field: CategoryField, listing: Listing) => {
  const raw = listing.attributes[field.fieldKey];
  if (raw === undefined || raw === '') return '-';
  const value = field.inputType === 'number' && field.fieldKey !== 'year' ? formatNumber(Number(raw)) : t(String(raw));
  return field.unit ? `${value} ${field.unit}` : value;
};

/** Every detail field used by any of the ads, in the order of the first ad's category */
const detailFields = (listings: Listing[], categories: Category[]) => {
  const seen = new Map<string, CategoryField>();
  for (const listing of listings) {
    const category = categories.find((c) => c.id === listing.categoryId);
    category?.fields.forEach((field) => !seen.has(field.fieldKey) && seen.set(field.fieldKey, field));
  }
  return [...seen.values()];
};

/** Up to three ads side by side: price, place, seller and every detail */
export function ComparePage() {
  useDocumentTitle(t('Compare ads'));
  const ids = compareList.useItems();
  const key = ids.join(',');
  const listings = useAsync(() => listingsService.byIds(key ? key.split(',') : []), [key]);
  const categories = useAsync(() => categoriesService.list(), []);

  // Ads that went offline are dropped from the list
  useEffect(() => {
    if (!listings.data) return;
    const live = new Set(listings.data.map((l) => l.id));
    key
      .split(',')
      .filter((id) => id && !live.has(id))
      .forEach(compareList.remove);
  }, [listings.data, key]);

  const ads = listings.data ?? [];
  const fields = detailFields(ads, categories.data ?? []);
  const cheapest = ads.length > 1 ? Math.min(...ads.map((a) => a.price)) : null;

  return (
    <>
      <PageHero eyebrow={t('Compare')} title={t('Compare ads')} text={t('Pick up to {count} ads with “Compare” on the ad page and see them side by side.', { count: MAX_COMPARE })} />
      <section className="section-lg">
        <div className="container">
          {listings.error ? (
            <ErrorState error={listings.error} onRetry={listings.reload} />
          ) : listings.isLoading ? (
            <LoadingState label={t('Loading ads...')} />
          ) : ads.length < 2 ? (
            <div className="card">
              <EmptyState
                icon={<GitCompareArrows size={26} />}
                title={ads.length ? t('Add one more ad to compare') : t('No ads to compare yet')}
                text={t('Open an ad and choose “Compare”. You can compare up to {count} ads.', { count: MAX_COMPARE })}
                action={
                  <ButtonLink to="/search" variant="primary">
                    {t('Browse ads')}
                  </ButtonLink>
                }
              />
            </div>
          ) : (
            <div className="card compare">
              <div className="compare__scroll">
                <table className="compare__table" style={{ ['--compare-cols' as string]: ads.length }}>
                  <thead>
                    <tr>
                      <th scope="col" className="compare__label">
                        <span className="sr-only">{t('Detail')}</span>
                      </th>
                      {ads.map((ad) => (
                        <th key={ad.id} scope="col" className="compare__ad">
                          <button
                            type="button"
                            className="icon-btn icon-btn--sm compare__remove"
                            onClick={() => compareList.remove(ad.id)}
                            aria-label={t('Remove {title} from compare', { title: ad.title })}
                          >
                            <X size={15} />
                          </button>
                          <Link to={`/listings/${ad.id}`} className="compare__photo">
                            <ListingImage listing={ad} iconSize={40} />
                          </Link>
                          <Link to={`/listings/${ad.id}`} className="compare__title">
                            <bdi>{ad.title}</bdi>
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">{t('Price')}</th>
                      {ads.map((ad) => (
                        <td key={ad.id}>
                          <strong className="tabular">{formatPrice(ad.price, ad.listingType)}</strong>
                          {ad.price === cheapest && <span className="chip-mini compare__best">{t('Lowest price')}</span>}
                          {ad.negotiable && <span className="negotiable-tag negotiable-tag--sm">{t('Negotiable')}</span>}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">{t('Category')}</th>
                      {ads.map((ad) => (
                        <td key={ad.id}>
                          {ad.categoryName} · {LISTING_TYPE_LABELS[ad.listingType]}
                        </td>
                      ))}
                    </tr>
                    {fields.map((field) => (
                      <tr key={field.fieldKey}>
                        <th scope="row">{field.label}</th>
                        {ads.map((ad) => (
                          <td key={ad.id}>{fieldValue(field, ad)}</td>
                        ))}
                      </tr>
                    ))}
                    <tr>
                      <th scope="row">{t('Location')}</th>
                      {ads.map((ad) => (
                        <td key={ad.id}>
                          <MapPin size={13} aria-hidden="true" /> {ad.district}, {t(ad.city)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">{t('Posted')}</th>
                      {ads.map((ad) => (
                        <td key={ad.id}>{formatRelative(ad.publishedAt ?? ad.createdAt)}</td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">{t('Seller')}</th>
                      {ads.map((ad) => (
                        <td key={ad.id}>
                          <Link to={`/sellers/${ad.seller.id}`}>
                            <bdi>{ad.seller.name}</bdi>
                          </Link>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row" />
                      {ads.map((ad) => (
                        <td key={ad.id}>
                          <ButtonLink to={`/listings/${ad.id}`} size="sm" variant="primary" block>
                            {t('View ad')}
                          </ButtonLink>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
