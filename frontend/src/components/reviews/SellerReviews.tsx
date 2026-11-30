import { useState } from 'react';
import { MessageSquareQuote, Trash2 } from 'lucide-react';
import { getErrorMessage } from '../../api/errors';
import { useAuth } from '../../features/auth/context/useAuth';
import { useAsync } from '../../hooks/useAsync';
import { sellersService } from '../../services/sellers.service';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Pagination } from '../ui/Pagination';
import { Stars } from '../ui/Stars';
import { EmptyState, ErrorState, SkeletonBlock } from '../ui/States';
import { useToast } from '../ui/toast-context';
import { formatDate, formatNumber } from '../../utils/format';
import { REVIEW_TAG_LABELS } from './review-tags';
import { t, tn } from '../../i18n';

/** Ratings summary and reviews on a seller's page; the team can remove a review from here */
export function SellerReviews({ sellerId }: { sellerId: string }) {
  const { user } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  // Removing takes a second click, so a slip of the mouse cannot remove a review
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const reviews = useAsync(() => sellersService.reviews(sellerId, page), [sellerId, page]);
  const isAdmin = user?.role === 'admin';

  const remove = async (reviewId: string) => {
    try {
      await sellersService.removeReview(reviewId);
      toast.show({ title: t('Review removed') });
      void reviews.reload();
    } catch (error) {
      toast.show({ title: t('Could not remove the review'), message: getErrorMessage(error), tone: 'error' });
    }
  };

  const summary = reviews.data?.summary;
  return (
    <section className="card seller-reviews" id="reviews" aria-labelledby="seller-reviews-title">
      <h2 id="seller-reviews-title" className="card-title">
        {t('Reviews')}
      </h2>
      {reviews.error ? (
        <ErrorState error={reviews.error} onRetry={reviews.reload} />
      ) : !reviews.data || !summary ? (
        <SkeletonBlock height={120} />
      ) : summary.count === 0 ? (
        <EmptyState icon={<MessageSquareQuote size={26} />} title={t('No reviews yet')} text={t('Buyers can rate a seller after chatting about an ad.')} />
      ) : (
        <>
          <div className="rating-summary">
            <div className="rating-summary__score">
              <strong className="tabular">{summary.average?.toFixed(1)}</strong>
              <Stars rating={summary.average ?? 0} size={18} />
              <span>{tn(summary.count, '{count} review', '{count} reviews', { count: formatNumber(summary.count) })}</span>
            </div>
            <ul className="rating-summary__bars">
              {([5, 4, 3, 2, 1] as const).map((star) => {
                const count = summary.breakdown[star];
                return (
                  <li key={star}>
                    <span className="tabular">{star}</span>
                    <span className="rating-summary__bar" aria-hidden="true">
                      <span style={{ width: `${(count / summary.count) * 100}%` }} />
                    </span>
                    <span className="tabular rating-summary__count">{formatNumber(count)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <ul className="review-list">
            {reviews.data.items.map((review) => (
              <li key={review.id} className="review-item">
                <Avatar name={review.reviewer.name} src={review.reviewer.avatarUrl} size="sm" />
                <div className="review-item__body">
                  <div className="review-item__head">
                    <strong>
                      <bdi>{review.reviewer.name}</bdi>
                    </strong>
                    <span className="text-muted">{review.reviewerRole === 'buyer' ? t('Buyer') : t('Seller')}</span>
                    <time className="text-muted" dateTime={review.updatedAt}>
                      {formatDate(review.updatedAt)}
                    </time>
                  </div>
                  <Stars rating={review.rating} size={14} />
                  {review.tags.length > 0 && (
                    <div className="review-item__tags">
                      {review.tags.map((tag) => (
                        <span key={tag} className="chip-mini">
                          {REVIEW_TAG_LABELS[tag]}
                        </span>
                      ))}
                    </div>
                  )}
                  {review.comment && (
                    <p className="review-item__comment" dir="auto">
                      {review.comment}
                    </p>
                  )}
                </div>
                {isAdmin && (
                  <Button
                    size="sm"
                    variant={confirmingId === review.id ? 'danger' : 'ghost'}
                    icon={<Trash2 size={15} />}
                    onClick={() => (confirmingId === review.id ? void remove(review.id) : setConfirmingId(review.id))}
                    onBlur={() => setConfirmingId(null)}
                  >
                    {confirmingId === review.id ? t('Remove?') : t('Remove')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <Pagination page={reviews.data.page} totalPages={reviews.data.totalPages} onChange={setPage} />
        </>
      )}
    </section>
  );
}
