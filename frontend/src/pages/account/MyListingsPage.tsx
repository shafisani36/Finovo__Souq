import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Clock3, Eye, FileEdit, Hourglass, MoreHorizontal, Pencil, PlusCircle, Radio, RefreshCw, RotateCcw, Send, Sparkles, Undo2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { getErrorMessage } from '../../api/errors';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { ListingImage } from '../../components/listings/ListingImage';
import { PromoteAdModal } from '../../components/listings/PromoteAdModal';
import { Badge, ListingStatusBadge } from '../../components/ui/Badge';
import { Button, ButtonLink } from '../../components/ui/Button';
import { LineTabs } from '../../components/ui/LineTabs';
import { MiniStat } from '../../components/ui/MiniStat';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Panel } from '../../components/ui/Panel';
import { EmptyState, ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { listingsService } from '../../services/listings.service';
import { paymentsService } from '../../services/payments.service';
import { settingsService } from '../../services/settings.service';
import type { Listing, ListingStatus } from '../../types';
import { formatDate, formatNumber, formatPrice, formatRelative } from '../../utils/format';
import { t } from '../../i18n';

type StatusTab = ListingStatus | 'all';

const TABS: { value: StatusTab; label: string }[] = [
  { value: 'all', label: t('All') },
  { value: 'published', label: t('Live') },
  { value: 'pending_review', label: t('In review') },
  { value: 'changes_required', label: t('Needs changes') },
  { value: 'draft', label: t('Drafts') },
  { value: 'expired', label: t('Expired') },
  { value: 'withdrawn', label: t('Withdrawn') },
];

const RENEW_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

/** Same rule as the server: expired ads, or live ads in their last three days */
const canRenew = (l: Listing) => l.status === 'expired' || (l.status === 'published' && l.expiresAt !== null && new Date(l.expiresAt).getTime() - Date.now() <= RENEW_WINDOW_MS);

type PendingAction = { type: 'withdraw' | 'sold' | 'rented' | 'available' | 'submit' | 'renew'; listing: Listing };

const CONFIRM_COPY: Record<PendingAction['type'], { title: string; text: string; button: string }> = {
  withdraw: { title: t('Withdraw this ad?'), text: t('It will be removed from search. Buyers who saved it will no longer see it.'), button: 'Withdraw ad' },
  sold: { title: t('Mark as sold?'), text: t('The ad leaves search results and is shown as sold to anyone with the link.'), button: 'Mark as sold' },
  rented: { title: t('Mark as rented?'), text: t('The ad leaves search results and is shown as rented to anyone with the link.'), button: 'Mark as rented' },
  available: { title: t('Make available again?'), text: t('The ad goes back into search results.'), button: 'Make available' },
  submit: { title: t('Submit for review?'), text: t('Our team will review the ad. You will get a notification when it is live.'), button: 'Submit ad' },
  renew: { title: t('Renew this ad?'), text: t('It goes back online right away for another full period. Nothing in the ad changes, so no new review is needed.'), button: 'Renew ad' },
};

const SUCCESS_TITLE: Record<PendingAction['type'], string> = {
  withdraw: 'Ad withdrawn',
  sold: 'Marked as sold',
  rented: 'Marked as rented',
  available: 'Ad is available again',
  submit: 'Sent for review',
  renew: 'Ad renewed',
};

export function MyListingsPage() {
  useDocumentTitle(t('My ads'));
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = searchParams.get('status') ?? 'all';
  const page = Number(searchParams.get('page')) || 1;
  const listings = useAsync(() => listingsService.mine({ status, page }), [status, page]);
  const summary = useAsync(() => listingsService.mineSummary(), []);
  const count = (s: ListingStatus) => summary.data?.byStatus[s] ?? 0;
  const total = summary.data ? Object.values(summary.data.byStatus).reduce((sum, n) => sum + (n ?? 0), 0) : undefined;
  const show = (value: StatusTab) => setSearchParams(value === 'all' ? {} : { status: value });
  const settings = useAsync(() => settingsService.get(), []);
  const promotions = settings.data?.promotions;
  const [promoting, setPromoting] = useState<Listing | null>(null);

  // Back from Stripe: apply the payment straight away (the webhook does the same, whichever comes first)
  const handledReturn = useRef(false);
  useEffect(() => {
    const result = searchParams.get('promotion');
    if (!result || handledReturn.current) return;
    handledReturn.current = true;
    const sessionId = searchParams.get('session_id');
    const next = new URLSearchParams(searchParams);
    next.delete('promotion');
    next.delete('session_id');
    setSearchParams(next, { replace: true });

    if (result !== 'success' || !sessionId) {
      toast.show({ title: t('Payment cancelled'), message: t('You were not charged.') });
      return;
    }
    paymentsService
      .confirmPromotion(sessionId)
      .then((payment) => {
        if (payment.status === 'paid') {
          toast.show({ title: t('Payment received'), message: t('Our team will check your ad and start the promotion soon. Your invoice has been emailed to you.') });
        } else if (payment.status === 'approved') {
          toast.show({
            title: t('Your ad is featured'),
            message: t('Featured until {featuredUntil}.', {
              featuredUntil: formatDate(payment.featuredUntil as string),
            }),
          });
        } else if (payment.status === 'refunded') {
          toast.show({ title: t('Payment refunded'), message: payment.note ?? t('The ad was no longer live, so we refunded you.'), tone: 'error' });
        } else {
          toast.show({ title: t('Payment is processing'), message: t('We will notify you as soon as your ad is featured.') });
        }
        void listings.reload();
      })
      .catch(() => toast.show({ title: t('Payment is processing'), message: t('We will notify you as soon as your ad is featured.') }));
  }, [searchParams, setSearchParams, toast, listings]);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [working, setWorking] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);

  const runAction = async () => {
    if (!pending) return;
    const { type, listing } = pending;
    setWorking(true);
    try {
      if (type === 'withdraw') await listingsService.withdraw(listing.id);
      else if (type === 'submit') await listingsService.submit(listing.id);
      else if (type === 'renew') await listingsService.renew(listing.id);
      else await listingsService.setAvailability(listing.id, type);
      toast.show({ title: SUCCESS_TITLE[type], message: listing.title });
      setPending(null);
      void listings.refresh();
      summary.reload();
    } catch (error) {
      toast.show({ title: t('Could not update the ad'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setWorking(false);
    }
  };

  const actionsFor = (l: Listing) => {
    const items: { key: string; label: string; icon: ReactNode; onClick: () => void }[] = [];
    if (['draft', 'changes_required', 'published', 'pending_review'].includes(l.status) && l.availability === 'available') {
      items.push({ key: 'edit', label: t('Edit'), icon: <Pencil size={15} />, onClick: () => undefined });
    }
    if (l.status === 'published' && canRenew(l)) items.push({ key: 'renew', label: t('Renew now'), icon: <RefreshCw size={15} />, onClick: () => setPending({ type: 'renew', listing: l }) });
    if (l.status === 'draft' || l.status === 'changes_required')
      items.push({ key: 'submit', label: t('Submit for review'), icon: <Send size={15} />, onClick: () => setPending({ type: 'submit', listing: l }) });
    if (l.status === 'published' && l.availability === 'available') {
      items.push({
        key: 'sold',
        label: l.listingType === 'rent' ? t('Mark as rented') : t('Mark as sold'),
        icon: <CheckCircle2 size={15} />,
        onClick: () => setPending({ type: l.listingType === 'rent' ? 'rented' : 'sold', listing: l }),
      });
    }
    if (l.status === 'published' && l.availability === 'available' && promotions?.enabled) {
      items.push({ key: 'promote', label: l.featuredUntil ? t('Extend promotion') : t('Promote ad'), icon: <Sparkles size={15} />, onClick: () => setPromoting(l) });
    }
    if (l.status === 'published' && l.availability !== 'available')
      items.push({ key: 'available', label: t('Make available'), icon: <RotateCcw size={15} />, onClick: () => setPending({ type: 'available', listing: l }) });
    if (!['withdrawn', 'hidden', 'rejected'].includes(l.status))
      items.push({ key: 'withdraw', label: t('Withdraw'), icon: <Undo2 size={15} />, onClick: () => setPending({ type: 'withdraw', listing: l }) });
    return items;
  };

  return (
    <>
      <PageHeader
        title={t('My ads')}
        subtitle={t('Manage, edit and track the review status of your ads.')}
        actions={
          <ButtonLink to="/account/listings/new" variant="primary" icon={<PlusCircle size={17} />}>
            {t('Post an ad')}
          </ButtonLink>
        }
      />
      <div className="page-stack">
        <div className="mini-stats">
          <MiniStat
            icon={<Radio size={20} />}
            tone="success"
            label={t('Live')}
            value={summary.data ? formatNumber(count('published')) : '-'}
            active={status === 'published'}
            onClick={() => show('published')}
          />
          <MiniStat
            icon={<Clock3 size={20} />}
            tone="warning"
            label={t('In review')}
            value={summary.data ? formatNumber(count('pending_review')) : '-'}
            active={status === 'pending_review'}
            onClick={() => show('pending_review')}
          />
          <MiniStat
            icon={<FileEdit size={20} />}
            tone="info"
            label={t('Needs changes')}
            value={summary.data ? formatNumber(count('changes_required')) : '-'}
            active={status === 'changes_required'}
            onClick={() => show('changes_required')}
          />
          <MiniStat icon={<Eye size={20} />} tone="primary" label={t('Total views')} value={summary.data ? formatNumber(summary.data.views) : '-'} hint={t('Across all your ads')} />
        </div>

        <Panel title={t('Your ads')} subtitle={listings.data ? t('{count} ads in this view', { count: formatNumber(listings.data.total) }) : undefined} flush>
          <div className="panel__tabs">
            <LineTabs<StatusTab>
              label={t('Status')}
              value={status as StatusTab}
              onChange={show}
              tabs={TABS.map((tab) => ({ ...tab, count: tab.value === 'all' ? total : summary.data ? count(tab.value) : undefined }))}
            />
          </div>
          {listings.error ? (
            <ErrorState error={listings.error} onRetry={listings.reload} />
          ) : listings.isLoading || !listings.data ? (
            <div className="panel__body">
              <SkeletonBlock height={320} />
            </div>
          ) : listings.data.items.length === 0 ? (
            <EmptyState
              title={status === 'all' ? t('You have no ads yet') : t('No ads with this status')}
              text={t('Ads you post appear here with their review status.')}
              action={
                <ButtonLink to="/account/listings/new" variant="primary" icon={<PlusCircle size={16} />}>
                  {t('Post an ad')}
                </ButtonLink>
              }
            />
          ) : (
            <>
              <ul className="my-listings">
                {listings.data.items.map((l) => {
                  const actions = actionsFor(l);
                  return (
                    <li key={l.id} className="my-listing">
                      <div className="my-listing__thumb">
                        <ListingImage listing={l} iconSize={28} />
                      </div>
                      <div className="my-listing__body">
                        <div className="my-listing__top">
                          <ListingStatusBadge status={l.status} availability={l.availability} />
                          {l.status === 'published' && l.featuredUntil && (
                            <Badge tone="primary" icon={<Sparkles size={12} />}>
                              {t('Featured until')} {formatDate(l.featuredUntil)}
                            </Badge>
                          )}
                          {l.status === 'published' && l.expiresAt ? (
                            <span className={canRenew(l) ? 'my-listing__expiry is-soon' : 'text-muted'}>
                              {canRenew(l) && <Hourglass size={13} />} {t('Live until')} {formatDate(l.expiresAt)}
                            </span>
                          ) : (
                            <span className="text-muted">
                              {t('Updated')} {formatRelative(l.updatedAt)}
                            </span>
                          )}
                        </div>
                        <h3 className="my-listing__title">{l.title}</h3>
                        <p className="my-listing__meta">
                          <strong className="tabular">{formatPrice(l.price, l.listingType)}</strong>
                          <span>{l.categoryName}</span>
                          <span>{t(l.city)}</span>
                          <span className="tabular">
                            <Eye size={13} /> {formatNumber(l.views)}
                          </span>
                        </p>
                        {l.moderationNote && (l.status === 'changes_required' || l.status === 'rejected' || l.status === 'hidden') && (
                          <p className={`my-listing__note${l.status === 'changes_required' ? '' : ' my-listing__note--danger'}`}>
                            <strong>{t('Moderator:')}</strong> {l.moderationNote}
                          </p>
                        )}
                      </div>
                      <div className="my-listing__actions">
                        {l.status === 'changes_required' ? (
                          <ButtonLink to={`/account/listings/${l.id}/edit`} size="sm" variant="primary" icon={<Pencil size={14} />}>
                            {t('Fix and resubmit')}
                          </ButtonLink>
                        ) : l.status === 'expired' ? (
                          <Button size="sm" variant="primary" icon={<RefreshCw size={14} />} onClick={() => setPending({ type: 'renew', listing: l })}>
                            {t('Renew')}
                          </Button>
                        ) : (
                          <ButtonLink to={`/listings/${l.id}`} size="sm" icon={<Eye size={14} />}>
                            {t('View')}
                          </ButtonLink>
                        )}
                        {actions.length > 0 && (
                          <div className="dropdown">
                            <button
                              type="button"
                              className="icon-btn icon-btn--sm"
                              aria-label={t('More actions for {title}', {
                                title: l.title,
                              })}
                              aria-expanded={menuFor === l.id}
                              onClick={() => setMenuFor(menuFor === l.id ? null : l.id)}
                            >
                              <MoreHorizontal size={16} />
                            </button>
                            {menuFor === l.id && (
                              <div className="dropdown__menu" role="menu" onMouseLeave={() => setMenuFor(null)}>
                                {actions.map((a) =>
                                  a.key === 'edit' ? (
                                    <Link key={a.key} to={`/account/listings/${l.id}/edit`} className="dropdown__item" role="menuitem">
                                      {a.icon} {a.label}
                                    </Link>
                                  ) : (
                                    <button
                                      key={a.key}
                                      type="button"
                                      role="menuitem"
                                      className={`dropdown__item${a.key === 'withdraw' ? ' dropdown__item--danger' : ''}`}
                                      onClick={() => {
                                        setMenuFor(null);
                                        a.onClick();
                                      }}
                                    >
                                      {a.icon} {a.label}
                                    </button>
                                  ),
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <Pagination
                page={listings.data.page}
                totalPages={listings.data.totalPages}
                onChange={(p) => setSearchParams({ ...(status !== 'all' ? { status } : {}), ...(p > 1 ? { page: String(p) } : {}) })}
              />
            </>
          )}
        </Panel>
      </div>

      {promotions?.enabled && <PromoteAdModal key={promoting?.id ?? 'none'} listing={promoting} packages={promotions.packages} onClose={() => setPromoting(null)} />}

      <Modal
        open={Boolean(pending)}
        title={pending ? CONFIRM_COPY[pending.type].title : ''}
        description={pending?.listing.title}
        onClose={() => setPending(null)}
        footer={
          <>
            <Button onClick={() => setPending(null)}>{t('Cancel')}</Button>
            <Button variant={pending?.type === 'withdraw' ? 'danger' : 'primary'} isLoading={working} onClick={runAction}>
              {pending ? CONFIRM_COPY[pending.type].button : ''}
            </Button>
          </>
        }
      >
        <p className="text-secondary">{pending ? CONFIRM_COPY[pending.type].text : ''}</p>
      </Modal>
    </>
  );
}
