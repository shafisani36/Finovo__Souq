import { BadgeCheck, CalendarDays, CheckCircle2, Layers, MapPin, MessageCircle, ShieldCheck, Star, Store as StoreIcon, UserRound } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { FollowButton } from '../../components/listings/FollowButton';
import { ListingCard, ListingCardSkeleton } from '../../components/listings/ListingCard';
import { Avatar } from '../../components/ui/Avatar';
import { ButtonLink } from '../../components/ui/Button';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listingsService } from '../../services/listings.service';
import { storesService } from '../../services/stores.service';
import type { SellerTrust } from '../../types';
import { formatDate, formatNumber } from '../../utils/format';
import { t, tn } from '../../i18n';

const REPLY_SPEED: Record<NonNullable<SellerTrust['replySpeed']>, string> = {
  within_hour: t('Within an hour'),
  within_hours: t('Within a few hours'),
  within_day: t('Within a day'),
  slow: t('More than a day'),
};

/** Public page of a verified business: cover, key numbers, their live ads and what we checked */
export function StorePage() {
  const { slug = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Number(searchParams.get('page')) || 1;
  const store = useAsync(() => storesService.bySlug(slug), [slug]);
  const sellerId = store.data?.sellerId;
  const seller = useAsync(() => (sellerId ? listingsService.sellerProfile(sellerId) : Promise.resolve(null)), [sellerId]);
  const listings = useAsync(() => (sellerId ? listingsService.search({ seller: sellerId, page, pageSize: 12 }) : Promise.resolve(null)), [sellerId, page]);
  useDocumentTitle(store.data?.name ?? t('Store'));

  if (store.isLoading) return <LoadingState label={t('Loading store...')} />;
  if (store.error || !store.data) {
    return (
      <div className="container section-lg">
        <ErrorState error={store.error} onRetry={store.reload} title={t('We could not find this store')} />
      </div>
    );
  }

  const s = store.data;
  const trust = seller.data?.trust;
  const liveAds = listings.data?.total ?? s.activeListings ?? 0;

  return (
    <section className="section-lg store-page">
      <div className="container">
        <header className="store-cover">
          <div className="store-cover__banner" aria-hidden="true" />
          <div className="store-cover__body">
            <span className="store-cover__logo">
              <Avatar name={s.name} src={s.logoUrl} size="xl" />
            </span>
            <div className="store-cover__text">
              <h1>
                <bdi>{s.name}</bdi>
                <BadgeCheck size={22} className="store-cover__check" aria-label={t('Verified business')} />
              </h1>
              <p className="store-cover__meta">
                <span className="badge badge--success">
                  <ShieldCheck size={13} aria-hidden="true" /> {t('Verified business')}
                </span>
                {s.city && (
                  <span>
                    <MapPin size={14} aria-hidden="true" /> {t(s.city)}
                  </span>
                )}
                {s.verifiedAt && (
                  <span>
                    <CalendarDays size={14} aria-hidden="true" /> {t('Verified on')} {formatDate(s.verifiedAt)}
                  </span>
                )}
              </p>
            </div>
            <div className="store-cover__actions">
              {seller.data && <FollowButton sellerId={s.sellerId} following={seller.data.following} onChange={(state) => seller.setData((prev) => prev && { ...prev, ...state })} />}
              <ButtonLink to={`/sellers/${s.sellerId}`} icon={<UserRound size={16} />}>
                {t('Seller profile')}
              </ButtonLink>
            </div>
          </div>
          <dl className="store-cover__stats">
            <div>
              <dt>
                <Layers size={15} aria-hidden="true" /> {t('Live ads')}
              </dt>
              <dd className="tabular">{formatNumber(liveAds)}</dd>
            </div>
            <div>
              <dt>
                <CheckCircle2 size={15} aria-hidden="true" /> {t('Sold or rented')}
              </dt>
              <dd className="tabular">{trust ? formatNumber(trust.itemsSold) : '-'}</dd>
            </div>
            <div>
              <dt>
                <Star size={15} aria-hidden="true" /> {t('Rating')}
              </dt>
              <dd>
                {trust && trust.rating.average !== null ? (
                  <Link to={`/sellers/${s.sellerId}#reviews`}>
                    <span className="tabular">{trust.rating.average.toFixed(1)}</span> · {tn(trust.rating.count, '{count} review', '{count} reviews', { count: formatNumber(trust.rating.count) })}
                  </Link>
                ) : (
                  t('No reviews yet')
                )}
              </dd>
            </div>
            <div>
              <dt>
                <MessageCircle size={15} aria-hidden="true" /> {t('Replies')}
              </dt>
              <dd>{trust?.replySpeed ? REPLY_SPEED[trust.replySpeed] : t('Not enough chats yet')}</dd>
            </div>
            <div>
              <dt>
                <CalendarDays size={15} aria-hidden="true" /> {t('On Finovo Souq since')}
              </dt>
              <dd>{seller.data ? formatDate(seller.data.memberSince) : '-'}</dd>
            </div>
          </dl>
        </header>

        <div className="store-layout">
          <div className="store-layout__main">
            <h2 className="store-section-title">
              {t('Ads from this store')}
              <span className="line-tabs__count">{formatNumber(liveAds)}</span>
            </h2>
            {listings.error ? (
              <ErrorState error={listings.error} onRetry={listings.reload} />
            ) : listings.isLoading || !listings.data ? (
              <div className="listing-grid listing-grid--3">
                {Array.from({ length: 6 }, (_, i) => (
                  <ListingCardSkeleton key={i} />
                ))}
              </div>
            ) : listings.data.items.length === 0 ? (
              <div className="panel">
                <EmptyState icon={<StoreIcon size={26} />} title={t('No live ads right now')} text={t('This store has no ads on sale at the moment. Check back later.')} />
              </div>
            ) : (
              <>
                <div className="listing-grid listing-grid--3">
                  {listings.data.items.map((listing) => (
                    <ListingCard key={listing.id} listing={listing} />
                  ))}
                </div>
                <Pagination
                  page={listings.data.page}
                  totalPages={listings.data.totalPages}
                  onChange={(next) => {
                    setSearchParams(next > 1 ? { page: String(next) } : {}, { replace: true });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </>
            )}
          </div>

          <aside className="store-layout__side">
            <section className="panel store-about">
              <h2>{t('About the business')}</h2>
              {s.description ? (
                <p className="store-about__text">
                  <bdi>{s.description}</bdi>
                </p>
              ) : (
                <p className="text-muted">{t('This store has not added a description yet.')}</p>
              )}
            </section>
            <section className="panel store-check">
              <span className="store-check__icon" aria-hidden="true">
                <ShieldCheck size={20} />
              </span>
              <div>
                <h2>{t('What we checked')}</h2>
                <p>
                  {s.verifiedAt
                    ? t("Our team checked this business's commercial registration on {date}.", { date: formatDate(s.verifiedAt) })
                    : t("Our team checked this business's commercial registration.")}{' '}
                  {t('Still check every item before you pay, and never send a deposit.')}
                </p>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </section>
  );
}
