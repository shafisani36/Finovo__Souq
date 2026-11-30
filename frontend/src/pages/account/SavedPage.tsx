import { useState } from 'react';
import { BellRing, Heart, Search, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getErrorMessage } from '../../api/errors';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { ListingCard, ListingCardSkeleton } from '../../components/listings/ListingCard';
import { ButtonLink } from '../../components/ui/Button';
import { LineTabs } from '../../components/ui/LineTabs';
import { MiniStat } from '../../components/ui/MiniStat';
import { Panel } from '../../components/ui/Panel';
import { Switch } from '../../components/ui/Switch';
import { EmptyState, ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { useSavedListings } from '../../features/saved/saved-context';
import type { SavedSearch } from '../../types';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { savedService } from '../../services/saved.service';
import { formatNumber, formatRelative } from '../../utils/format';
import { savedSearchLink } from '../../utils/search';
import { t } from '../../i18n';

export function SavedPage() {
  useDocumentTitle(t('Saved'));
  const toast = useToast();
  const [tab, setTab] = useState<'ads' | 'searches'>('ads');
  const { isSaved } = useSavedListings();
  const listings = useAsync(() => savedService.listListings(), []);
  const searches = useAsync(() => savedService.listSearches(), []);
  const [removing, setRemoving] = useState<string | null>(null);

  // Hearts toggled on this page hide the card straight away
  const visibleListings = listings.data?.filter((l) => isSaved(l.id)) ?? [];

  const toggleAlerts = async (search: SavedSearch) => {
    setRemoving(search.id);
    try {
      const updated = await savedService.setSearchAlerts(search.id, !search.alertsEnabled);
      searches.setData((prev) => prev?.map((s) => (s.id === updated.id ? updated : s)) ?? null);
      toast.show({
        title: updated.alertsEnabled ? t('Alerts on') : t('Alerts off'),
        message: updated.alertsEnabled
          ? t('We will notify you about new ads for "{label}".', {
              label: updated.label,
            })
          : updated.label,
      });
    } catch (error) {
      toast.show({ title: t('Could not change alerts'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setRemoving(null);
    }
  };

  const removeSearch = async (id: string) => {
    setRemoving(id);
    try {
      await savedService.removeSearch(id);
      searches.setData((prev) => prev?.filter((s) => s.id !== id) ?? null);
      toast.show({ title: t('Saved search removed') });
    } catch (error) {
      toast.show({ title: t('Could not remove search'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setRemoving(null);
    }
  };

  return (
    <>
      <PageHeader title={t('Saved')} subtitle={t('Ads and searches you saved for later.')} />
      <div className="page-stack">
        <div className="mini-stats">
          <MiniStat
            icon={<Heart size={20} />}
            tone="danger"
            label={t('Saved ads')}
            value={listings.data ? formatNumber(visibleListings.length) : '-'}
            active={tab === 'ads'}
            onClick={() => setTab('ads')}
          />
          <MiniStat
            icon={<Search size={20} />}
            label={t('Saved searches')}
            value={searches.data ? formatNumber(searches.data.length) : '-'}
            active={tab === 'searches'}
            onClick={() => setTab('searches')}
          />
          <MiniStat
            icon={<BellRing size={20} />}
            tone="success"
            label={t('Alerts on')}
            value={searches.data ? formatNumber(searches.data.filter((x) => x.alertsEnabled).length) : '-'}
            hint={t('New ads that match notify you')}
          />
        </div>

        <LineTabs<'ads' | 'searches'>
          label={t('Saved items')}
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'ads', label: t('Saved ads'), count: listings.data ? visibleListings.length : undefined },
            { value: 'searches', label: t('Saved searches'), count: searches.data?.length },
          ]}
        />

        {tab === 'ads' &&
          (listings.error ? (
            <ErrorState error={listings.error} onRetry={listings.reload} />
          ) : listings.isLoading ? (
            <div className="listing-grid listing-grid--3">
              {Array.from({ length: 3 }, (_, i) => (
                <ListingCardSkeleton key={i} />
              ))}
            </div>
          ) : visibleListings.length === 0 ? (
            <div className="panel">
              <EmptyState
                icon={<Heart size={26} />}
                title={t('No saved ads')}
                text={t('Tap the heart on any ad to save it here.')}
                action={
                  <ButtonLink to="/search" variant="primary">
                    {t('Browse ads')}
                  </ButtonLink>
                }
              />
            </div>
          ) : (
            <div className="listing-grid listing-grid--3">
              {visibleListings.map((l) => (
                <ListingCard key={l.id} listing={l} />
              ))}
            </div>
          ))}

        {tab === 'searches' && (
          <Panel title={t('Saved searches')} subtitle={t('With alerts on, you get a notification when a new ad matches the search (at most one per search each hour).')} flush>
            {searches.error ? (
              <ErrorState error={searches.error} onRetry={searches.reload} />
            ) : searches.isLoading || !searches.data ? (
              <div className="panel__body">
                <SkeletonBlock height={160} />
              </div>
            ) : searches.data.length === 0 ? (
              <EmptyState
                icon={<Search size={26} />}
                title={t('No saved searches')}
                text={t('Run a search with filters, then choose Save search.')}
                action={<ButtonLink to="/search">{t('Start searching')}</ButtonLink>}
              />
            ) : (
              <ul className="saved-searches">
                {searches.data.map((s) => (
                  <li key={s.id}>
                    <Link to={savedSearchLink(s)} className="saved-searches__link">
                      <span className="saved-searches__icon">
                        <Search size={16} />
                      </span>
                      <span>
                        <strong>{s.label}</strong>
                        <span className="text-muted">
                          {t('Saved')} {formatRelative(s.createdAt)}
                        </span>
                      </span>
                    </Link>
                    <span className="saved-searches__alerts">
                      <span className="hide-sm">{s.alertsEnabled ? t('Alerts on') : t('Alerts off')}</span>
                      <Switch
                        label={s.alertsEnabled ? t('Turn off alerts for {label}', { label: s.label }) : t('Turn on alerts for {label}', { label: s.label })}
                        checked={s.alertsEnabled}
                        disabled={removing === s.id}
                        onChange={() => void toggleAlerts(s)}
                      />
                    </span>
                    <button
                      type="button"
                      className="icon-btn icon-btn--sm"
                      aria-label={t('Delete saved search {label}', {
                        label: s.label,
                      })}
                      disabled={removing === s.id}
                      onClick={() => removeSearch(s.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
