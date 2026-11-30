import { useEffect } from 'react';
import { MapPin, Store, Users } from 'lucide-react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { FollowButton } from '../../components/listings/FollowButton';
import { SellerReviews } from '../../components/reviews/SellerReviews';
import { ListingCard, ListingCardSkeleton } from '../../components/listings/ListingCard';
import { SellerTrustFacts } from '../../components/listings/SellerTrustFacts';
import { PageHero } from '../../components/marketing/PageHero';
import { Avatar } from '../../components/ui/Avatar';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listingsService } from '../../services/listings.service';
import { formatNumber } from '../../utils/format';
import { t, tn } from '../../i18n';

/** Public seller page: who the seller is and all of their live ads */
export function SellerProfilePage() {
  const { id = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Number(searchParams.get('page')) || 1;
  const seller = useAsync(() => listingsService.sellerProfile(id), [id]);
  const listings = useAsync(() => listingsService.search({ seller: id, page, pageSize: 12 }), [id, page]);
  const { hash } = useLocation();
  useDocumentTitle(seller.data?.name ?? 'Seller');

  // A link to #reviews (for example from a notification) scrolls there once the page has loaded
  const loaded = Boolean(seller.data);
  useEffect(() => {
    if (loaded && hash === '#reviews') document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' });
  }, [loaded, hash]);

  if (seller.isLoading) return <LoadingState label={t('Loading seller...')} />;
  if (seller.error || !seller.data) {
    return (
      <div className="container section-lg">
        <ErrorState error={seller.error} onRetry={seller.reload} title={t('We could not find this seller')} />
      </div>
    );
  }

  const s = seller.data;
  return (
    <>
      <PageHero eyebrow={t('Seller')} title={s.name} text={tn(s.activeListings, '{count} live ad on Finovo Souq', '{count} live ads on Finovo Souq', { count: formatNumber(s.activeListings) })} />
      <section className="section-lg">
        <div className="container seller-profile">
          <aside className="card seller-profile__card">
            <Avatar name={s.name} src={s.avatarUrl} size="xl" />
            <h2 className="seller-profile__name">{s.name}</h2>
            {s.city && (
              <p className="seller-profile__city">
                <MapPin size={15} /> {t(s.city)}
              </p>
            )}
            <p className="seller-profile__followers">
              <Users size={15} aria-hidden="true" /> {tn(s.followers, '{count} follower', '{count} followers', { count: formatNumber(s.followers) })}
            </p>
            <FollowButton sellerId={s.id} following={s.following} block onChange={(state) => seller.setData((prev) => prev && { ...prev, ...state })} />
            <SellerTrustFacts seller={s} />
            {s.topCategories.length > 0 && (
              <div className="seller-profile__sells">
                <span>{t('Mostly sells')}</span>
                <div className="chip-row chip-row--wrap">
                  {s.topCategories.map((c) => (
                    <span key={c.id} className="chip-mini">
                      {c.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <p className="seller-profile__note">{t('Meet in a public place and check the item before paying.')}</p>
          </aside>

          <div className="seller-profile__main">
            {listings.error ? (
              <ErrorState error={listings.error} onRetry={listings.reload} />
            ) : listings.isLoading || !listings.data ? (
              <div className="listing-grid listing-grid--3">
                {Array.from({ length: 6 }, (_, i) => (
                  <ListingCardSkeleton key={i} />
                ))}
              </div>
            ) : listings.data.items.length === 0 ? (
              <div className="card">
                <EmptyState icon={<Store size={26} />} title={t('No live ads right now')} text={t('This seller has no ads on sale at the moment. Check back later.')} />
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
            <SellerReviews sellerId={s.id} />
          </div>
        </div>
      </section>
    </>
  );
}
