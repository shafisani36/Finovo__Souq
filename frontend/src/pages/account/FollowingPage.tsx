import { useState } from 'react';
import { BadgeCheck, Layers, UserMinus, Users } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { getErrorMessage } from '../../api/errors';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { Avatar } from '../../components/ui/Avatar';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Pagination } from '../../components/ui/Pagination';
import { Panel } from '../../components/ui/Panel';
import { EmptyState, ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { sellersService } from '../../services/sellers.service';
import { formatNumber, formatRelative } from '../../utils/format';
import { t, tn } from '../../i18n';

/** Sellers and stores the member follows; their new ads arrive as notifications */
export function FollowingPage() {
  useDocumentTitle(t('Following'));
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Number(searchParams.get('page')) || 1;
  const following = useAsync(() => sellersService.following(page), [page]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const unfollow = async (sellerId: string, name: string) => {
    setBusyId(sellerId);
    try {
      await sellersService.setFollowing(sellerId, false);
      following.setData((prev) => prev && { ...prev, items: prev.items.filter((s) => s.id !== sellerId), total: prev.total - 1 });
      toast.show({ title: t('Unfollowed {name}', { name }) });
    } catch (error) {
      toast.show({ title: t('Could not update'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader title={t('Following')} subtitle={t('Sellers and stores you follow. We tell you when they post a new ad.')} />
      <Panel title={t('Sellers you follow')} subtitle={following.data ? tn(following.data.total, '{count} seller', '{count} sellers', { count: formatNumber(following.data.total) }) : undefined} flush>
        {following.error ? (
          <ErrorState error={following.error} onRetry={following.reload} />
        ) : following.isLoading || !following.data ? (
          <div className="panel__body">
            <SkeletonBlock height={180} />
          </div>
        ) : following.data.items.length === 0 ? (
          <EmptyState
            icon={<Users size={26} />}
            title={t('You do not follow anyone yet')}
            text={t('Open a seller or store page and choose Follow to hear about their new ads.')}
            action={
              <ButtonLink to="/search" variant="primary">
                {t('Browse ads')}
              </ButtonLink>
            }
          />
        ) : (
          <>
            <ul className="follow-list">
              {following.data.items.map((s) => (
                <li key={s.id} className="follow-list__item">
                  <Avatar name={s.name} src={s.avatarUrl} />
                  <div className="follow-list__text">
                    {s.available ? (
                      <Link to={s.store ? `/stores/${s.store.slug}` : `/sellers/${s.id}`} className="follow-list__name">
                        <bdi>{s.store?.name ?? s.name}</bdi>
                        {s.store && <BadgeCheck size={15} className="follow-list__check" aria-label={t('Verified business')} />}
                      </Link>
                    ) : (
                      <span className="follow-list__name">
                        <bdi>{s.name}</bdi>
                      </span>
                    )}
                    <span className="text-muted">
                      {s.available ? (
                        <>
                          <Layers size={13} aria-hidden="true" /> {tn(s.activeListings, '{count} live ad', '{count} live ads', { count: formatNumber(s.activeListings) })}
                          {s.city && ` · ${t(s.city)}`}
                        </>
                      ) : (
                        t('This account is no longer active')
                      )}
                      {' · '}
                      {t('Followed')} {formatRelative(s.followedAt)}
                    </span>
                  </div>
                  <Button size="sm" isLoading={busyId === s.id} icon={<UserMinus size={15} />} onClick={() => void unfollow(s.id, s.name)}>
                    {t('Unfollow')}
                  </Button>
                </li>
              ))}
            </ul>
            <Pagination page={following.data.page} totalPages={following.data.totalPages} onChange={(p) => setSearchParams(p > 1 ? { page: String(p) } : {})} />
          </>
        )}
      </Panel>
    </>
  );
}
