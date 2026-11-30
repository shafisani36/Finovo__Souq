import { useState, type ReactNode } from 'react';
import { CalendarClock, Check, CreditCard, Hourglass, Search, Sparkles, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getErrorMessage } from '../../api/errors';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { ListingImage } from '../../components/listings/ListingImage';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { TextareaField } from '../../components/ui/Field';
import { MiniStat } from '../../components/ui/MiniStat';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Panel } from '../../components/ui/Panel';
import { Select } from '../../components/ui/Select';
import { EmptyState, ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { useAsync } from '../../hooks/useAsync';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { adminService } from '../../services/admin.service';
import type { Listing, Paginated, Payment, PaymentStatus } from '../../types';
import { formatDate, formatNumber, formatPrice } from '../../utils/format';
import { t, tn } from '../../i18n';

const DAY_OPTIONS = [3, 7, 14, 30].map((d) => ({ value: String(d), label: tn(d, '{count} day', '{count} days') }));

function AdRow({ listing, children }: { listing: Listing; children: ReactNode }) {
  return (
    <li className="promo-row">
      <div className="promo-row__thumb">
        <ListingImage listing={listing} iconSize={20} />
      </div>
      <div className="promo-row__body">
        <Link to={`/listings/${listing.id}`} className="promo-row__title" target="_blank">
          {listing.title}
        </Link>
        <span className="text-muted">
          {formatPrice(listing.price, listing.listingType)} · {listing.categoryName} · {t(listing.city)} · {listing.seller.name}
        </span>
      </div>
      <div className="promo-row__actions">{children}</div>
    </li>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const daysLeft = (until: string) => Math.max(0, Math.ceil((new Date(until).getTime() - Date.now()) / DAY_MS));

const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: BadgeTone }> = {
  paid: { label: t('Waiting for approval'), tone: 'warning' },
  approved: { label: t('Approved'), tone: 'success' },
  refunded: { label: t('Refunded'), tone: 'neutral' },
  failed: { label: t('Failed'), tone: 'danger' },
  expired: { label: t('Not completed'), tone: 'neutral' },
  pending: { label: t('In checkout'), tone: 'info' },
};

/** Paid promotions an admin must approve (ad gets featured) or reject (seller is refunded) */
interface ApprovalQueueProps {
  queue: { data: Paginated<Payment> | null; error: unknown; reload: () => void };
  onChange: () => void;
}

function ApprovalQueue({ queue, onChange }: ApprovalQueueProps) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Payment | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');

  const done = (title: string, message: string) => {
    toast.show({ title, message });
    queue.reload();
    onChange();
  };

  const approve = async (payment: Payment) => {
    setBusyId(payment.id);
    try {
      const result = await adminService.approvePayment(payment.id);
      done(
        'Promotion approved',
        t('Featured until {featuredUntil}.', {
          featuredUntil: formatDate(result.featuredUntil as string),
        }),
      );
    } catch (error) {
      toast.show({ title: t('Could not approve'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const reject = async () => {
    if (!rejecting) return;
    if (reason.trim().length < 5) {
      setReasonError(t('Tell the seller why, in a few words.'));
      return;
    }
    setBusyId(rejecting.id);
    try {
      await adminService.rejectPayment(rejecting.id, reason.trim());
      setRejecting(null);
      done('Promotion rejected', t('{amount} refunded to the seller.', { amount: formatPrice(rejecting.amount) }));
    } catch (error) {
      setReasonError(getErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  if (queue.error) return <ErrorState error={queue.error} onRetry={queue.reload} />;
  if (!queue.data || queue.data.items.length === 0) return null;

  return (
    <Panel title={t('Paid, waiting for approval ({count})', { count: queue.data.total })} subtitle={t('The seller has paid. Approve to feature the ad from now, or reject to refund the full amount.')}>
      <ul className="promo-queue">
        {queue.data.items.map((p) => (
          <li key={p.id} className="promo-ticket">
            <div className="promo-ticket__top">
              <span className="promo-ticket__amount tabular">{formatPrice(p.amount)}</span>
              <span className="promo-ticket__days">{tn(p.days, '{count} day', '{count} days')}</span>
            </div>
            {p.listingId ? (
              <Link to={`/listings/${p.listingId}`} className="promo-ticket__title" target="_blank">
                <bdi>{p.listingTitle ?? t('Ad')}</bdi>
              </Link>
            ) : (
              <span className="promo-ticket__title">{t('Removed ad')}</span>
            )}
            <dl className="promo-ticket__facts">
              <div>
                <dt>{t('Seller')}</dt>
                <dd>
                  <bdi>{p.user?.name ?? t('Former member')}</bdi>
                </dd>
              </div>
              <div>
                <dt>{t('Invoice')}</dt>
                <dd className="tabular">{p.invoiceNumber ?? '-'}</dd>
              </div>
              <div>
                <dt>{t('Paid')}</dt>
                <dd>{formatDate(p.paidAt as string)}</dd>
              </div>
            </dl>
            {p.note && <p className="promo-ticket__note">{p.note}</p>}
            <div className="promo-ticket__actions">
              <Button size="sm" variant="success" icon={<Check size={14} />} isLoading={busyId === p.id && !rejecting} disabled={Boolean(busyId)} onClick={() => void approve(p)}>
                {t('Approve')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={<X size={14} />}
                disabled={Boolean(busyId)}
                onClick={() => {
                  setRejecting(p);
                  setReason('');
                  setReasonError('');
                }}
              >
                {t('Reject and refund')}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <Modal
        open={Boolean(rejecting)}
        title={t('Reject and refund?')}
        description={
          rejecting
            ? t("{amount} goes back to {name}'s card. The ad stays live, just not featured.", {
                amount: formatPrice(rejecting.amount),
                name: rejecting.user?.name ?? t('the seller'),
              })
            : ''
        }
        onClose={() => setRejecting(null)}
        footer={
          <>
            <Button onClick={() => setRejecting(null)}>{t('Cancel')}</Button>
            <Button variant="danger" isLoading={busyId === rejecting?.id} onClick={() => void reject()}>
              {t('Reject and refund')}
            </Button>
          </>
        }
      >
        <TextareaField
          label={t('Reason for the seller')}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setReasonError('');
          }}
          error={reasonError}
          maxLength={300}
          required
          placeholder={t('e.g. The photos do not meet our promotion guidelines.')}
        />
      </Modal>
    </Panel>
  );
}

/** Seller payments for promotions, newest first */
function PaymentsSection({ version }: { version: number }) {
  const [page, setPage] = useState(1);
  const payments = useAsync(() => adminService.payments({ page }), [page, version]);
  return (
    <Panel title={t('Seller payments')} subtitle={t('Every card payment for a promotion, newest first.')} flush>
      {payments.error ? (
        <ErrorState error={payments.error} onRetry={payments.reload} />
      ) : payments.isLoading || !payments.data ? (
        <div className="panel__body">
          <SkeletonBlock height={140} />
        </div>
      ) : payments.data.items.length === 0 ? (
        <EmptyState icon={<CreditCard size={26} />} title={t('No payments yet')} text={t('Promotions bought by sellers with a card appear here.')} />
      ) : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('Ad')}</th>
                  <th>{t('Seller')}</th>
                  <th>{t('Invoice')}</th>
                  <th>{t('Package')}</th>
                  <th className="table__num">{t('Amount')}</th>
                  <th>{t('Status')}</th>
                  <th className="table__num">{t('Date')}</th>
                </tr>
              </thead>
              <tbody>
                {payments.data.items.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <span className="table-item__title">
                        {p.listingId ? (
                          <Link to={`/listings/${p.listingId}`} target="_blank">
                            {p.listingTitle ?? t('Ad')}
                          </Link>
                        ) : (
                          t('Removed ad')
                        )}
                      </span>
                      {p.note && <span className="table-item__meta">{p.note}</span>}
                    </td>
                    <td>
                      <span className="table-item__title">{p.user?.name ?? t('Former member')}</span>
                      {p.user && <span className="table-item__meta">{p.user.email}</span>}
                    </td>
                    <td className="tabular">{p.invoiceNumber ?? '-'}</td>
                    <td>{tn(p.days, '{count} day', '{count} days')}</td>
                    <td className="table__num tabular">{formatPrice(p.amount)}</td>
                    <td>
                      <Badge tone={PAYMENT_STATUS[p.status].tone}>{PAYMENT_STATUS[p.status].label}</Badge>
                    </td>
                    <td className="table__num">{formatDate(p.paidAt ?? p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={payments.data.page} totalPages={payments.data.totalPages} onChange={setPage} />
        </>
      )}
    </Panel>
  );
}

/** Featured ads show first in search and on the home page; sellers buy them, and the team can feature any ad for free */
export function PromotionsPage() {
  useDocumentTitle(t('Promotions'));
  const toast = useToast();
  const featured = useAsync(() => adminService.promotions(), []);
  const [query, setQuery] = useState('');
  const q = useDebouncedValue(query.trim());
  const results = useAsync(() => (q.length >= 2 ? adminService.moderationQueue({ status: 'published', q, page: 1 }) : Promise.resolve(null)), [q]);
  const [days, setDays] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [paymentsVersion, setPaymentsVersion] = useState(0);
  const paidQueue = useAsync(() => adminService.payments({ status: 'paid', page: 1 }), []);
  const endingSoon = (featured.data ?? []).filter((l) => l.featuredUntil && daysLeft(l.featuredUntil) <= 3).length;

  const run = async (id: string, action: () => Promise<unknown>, title: string) => {
    setBusyId(id);
    try {
      await action();
      toast.show({ title });
      featured.reload();
      results.reload();
    } catch (error) {
      toast.show({ title: t('Could not save'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const featureButton = (l: Listing) => (
    <>
      <Select
        size="sm"
        value={days[l.id] ?? '7'}
        onChange={(v) => setDays((d) => ({ ...d, [l.id]: v }))}
        options={DAY_OPTIONS}
        aria-label={t('Promotion length for {title}', {
          title: l.title,
        })}
      />
      <Button
        size="sm"
        variant="primary"
        icon={<Sparkles size={14} />}
        isLoading={busyId === l.id}
        onClick={() => run(l.id, () => adminService.feature(l.id, Number(days[l.id] ?? '7')), l.featuredUntil ? 'Promotion extended' : 'Ad featured')}
      >
        {l.featuredUntil ? t('Extend') : t('Feature')}
      </Button>
    </>
  );

  return (
    <>
      <PageHeader
        title={t('Promotions')}
        subtitle={t(
          'Featured ads appear first in search and in a Featured section on the home page. Sellers pay by card and you approve each paid promotion; you can also feature any ad for free. Prices are under Settings → Paid promotion.',
        )}
      />

      <div className="page-stack">
        <div className="mini-stats">
          <MiniStat icon={<CreditCard size={20} />} tone="warning" label={t('Paid, waiting for approval')} value={paidQueue.data ? formatNumber(paidQueue.data.total) : '-'} />
          <MiniStat icon={<Sparkles size={20} />} tone="primary" label={t('Featured now')} value={featured.data ? formatNumber(featured.data.length) : '-'} />
          <MiniStat icon={<Hourglass size={20} />} tone="danger" label={t('Ending in 3 days')} value={featured.data ? formatNumber(endingSoon) : '-'} hint={t('Sellers can renew from My ads')} />
        </div>

        <ApprovalQueue
          queue={paidQueue}
          onChange={() => {
            featured.reload();
            setPaymentsVersion((v) => v + 1);
          }}
        />

        <Panel title={t('Featured now')} subtitle={t('Shown first in search and in the Featured section on the home page.')}>
          {featured.error ? (
            <ErrorState error={featured.error} onRetry={featured.reload} />
          ) : featured.isLoading || !featured.data ? (
            <SkeletonBlock height={180} />
          ) : featured.data.length === 0 ? (
            <EmptyState icon={<Sparkles size={26} />} title={t('No featured ads')} text={t('Find a live ad below and feature it.')} />
          ) : (
            <ul className="featured-grid">
              {featured.data.map((l) => {
                const left = daysLeft(l.featuredUntil as string);
                return (
                  <li key={l.id} className="featured-card">
                    <Link to={`/listings/${l.id}`} target="_blank" className="featured-card__media">
                      <ListingImage listing={l} iconSize={28} />
                      <span className={`featured-card__left${left <= 3 ? ' is-soon' : ''}`}>
                        <CalendarClock size={12} aria-hidden="true" />
                        {tn(left, '{count} day left', '{count} days left')}
                      </span>
                    </Link>
                    <div className="featured-card__body">
                      <Link to={`/listings/${l.id}`} target="_blank" className="featured-card__title">
                        <bdi>{l.title}</bdi>
                      </Link>
                      <span className="featured-card__price tabular">{formatPrice(l.price, l.listingType)}</span>
                      <span className="featured-card__meta">
                        <bdi>{l.seller.name}</bdi> · {t(l.city)} · {t('Until')} {formatDate(l.featuredUntil as string)}
                      </span>
                    </div>
                    <div className="featured-card__actions">
                      {featureButton(l)}
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<X size={14} />}
                        isLoading={busyId === `stop-${l.id}`}
                        onClick={() => run(`stop-${l.id}`, () => adminService.stopFeature(l.id), 'Promotion stopped')}
                      >
                        {t('Stop')}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title={t('Feature a live ad')}
          subtitle={t('Free for the seller. Use it for partners, launches or to make up for a problem.')}
          actions={
            <label className="panel-search">
              <Search size={16} aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search live ads by title or seller name')} aria-label={t('Search live ads')} />
            </label>
          }
        >
          {q.length < 2 ? (
            <p className="text-muted promo-hint">{t('Type at least 2 letters.')}</p>
          ) : results.error ? (
            <ErrorState error={results.error} onRetry={results.reload} />
          ) : results.isLoading || !results.data ? (
            <SkeletonBlock height={140} />
          ) : results.data.items.length === 0 ? (
            <p className="text-muted promo-hint">
              {t('No live ads match "')}
              {q}".
            </p>
          ) : (
            <ul className="promo-list">
              {results.data.items.map((l) => (
                <AdRow key={l.id} listing={l}>
                  {featureButton(l)}
                </AdRow>
              ))}
            </ul>
          )}
        </Panel>

        <PaymentsSection version={paymentsVersion} />
      </div>
    </>
  );
}
