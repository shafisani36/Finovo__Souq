import { BadgeCheck, Ban, CheckCircle2, Eye, EyeOff, FileEdit, History, MessageSquare, RotateCcw, Sparkles, Store, Trash2, UserCheck, UserX, XCircle, type LucideIcon } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { Avatar } from '../../components/ui/Avatar';
import { LineTabs } from '../../components/ui/LineTabs';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { adminService } from '../../services/admin.service';
import type { ModerationAction, ModerationLogEntry } from '../../types';
import { formatChatDay, formatNumber, formatTime } from '../../utils/format';
import { t } from '../../i18n';

type LogType = 'all' | 'listings' | 'users' | 'chats';
type Tone = 'success' | 'warning' | 'danger' | 'primary' | 'info' | 'neutral';

const TABS: { value: LogType; label: string }[] = [
  { value: 'all', label: t('All') },
  { value: 'listings', label: t('Ads') },
  { value: 'users', label: t('Accounts') },
  { value: 'chats', label: t('Chats') },
];

const ACTIONS: Record<ModerationAction, { label: string; tone: Tone; icon: LucideIcon }> = {
  listing_approved: { label: t('Ad approved'), tone: 'success', icon: CheckCircle2 },
  listing_changes_requested: { label: t('Changes requested'), tone: 'warning', icon: FileEdit },
  listing_rejected: { label: t('Ad rejected'), tone: 'danger', icon: XCircle },
  listing_hidden: { label: t('Ad hidden'), tone: 'danger', icon: EyeOff },
  seller_approved: { label: t('Seller approved'), tone: 'success', icon: UserCheck },
  user_suspended: { label: t('Account suspended'), tone: 'danger', icon: UserX },
  user_reactivated: { label: t('Account reactivated'), tone: 'info', icon: RotateCcw },
  listing_featured: { label: t('Ad featured'), tone: 'primary', icon: Sparkles },
  listing_unfeatured: { label: t('Promotion stopped'), tone: 'neutral', icon: Sparkles },
  user_deleted: { label: t('Account deleted'), tone: 'danger', icon: Trash2 },
  promotion_approved: { label: t('Paid promotion approved'), tone: 'primary', icon: Sparkles },
  promotion_rejected: { label: t('Paid promotion refunded'), tone: 'warning', icon: RotateCcw },
  store_verified: { label: t('Store verified'), tone: 'success', icon: BadgeCheck },
  store_rejected: { label: t('Store sent back'), tone: 'warning', icon: Store },
  store_suspended: { label: t('Store suspended'), tone: 'danger', icon: Ban },
  chat_opened: { label: t('Chat opened'), tone: 'neutral', icon: Eye },
  chat_reviewed: { label: t('Chat reviewed'), tone: 'success', icon: MessageSquare },
};

const isLogType = (value: string): value is LogType => TABS.some((tab) => tab.value === value);
const statusLabel = (status: string) => t(status.replace(/_/g, ' '));

function Target({ entry }: { entry: ModerationLogEntry }) {
  if (entry.conversationId)
    return (
      <Link to={`/admin/chats?view=all&c=${entry.conversationId}`} className="link">
        <bdi>{entry.listing?.title ?? t('Open chat')}</bdi>
      </Link>
    );
  if (entry.listing)
    return (
      <Link to={`/listings/${entry.listing.id}`} className="link">
        <bdi>{entry.listing.title}</bdi>
      </Link>
    );
  if (entry.user)
    return (
      <Link to={`/admin/users?q=${encodeURIComponent(entry.user.email)}`} className="link">
        <bdi>{entry.user.name}</bdi>
      </Link>
    );
  return <span className="text-muted">{t('Deleted')}</span>;
}

/** Audit trail of admin decisions on ads, accounts and chats, grouped by day */
export function HistoryPage() {
  useDocumentTitle(t('Activity log'));
  const [searchParams, setSearchParams] = useSearchParams();
  const rawType = searchParams.get('type') ?? 'all';
  const type: LogType = isLogType(rawType) ? rawType : 'all';
  const page = Number(searchParams.get('page')) || 1;
  const history = useAsync(() => adminService.history({ type, page }), [type, page]);

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([k, v]) => (v && v !== 'all' ? next.set(k, v) : next.delete(k)));
    setSearchParams(next, { replace: true });
  };

  const days = (history.data?.items ?? []).reduce<{ day: string; items: ModerationLogEntry[] }[]>((groups, entry) => {
    const day = formatChatDay(entry.createdAt);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(entry);
    else groups.push({ day, items: [entry] });
    return groups;
  }, []);

  return (
    <>
      <PageHeader title={t('Activity log')} subtitle={t('Every approval, rejection, hidden ad and account change, with who made it and why.')} />
      <div className="page-stack">
        <LineTabs<LogType> label={t('Show')} value={type} onChange={(value) => update({ type: value, page: null })} tabs={TABS} />

        {history.error ? (
          <ErrorState error={history.error} onRetry={history.reload} />
        ) : history.isLoading || !history.data ? (
          <SkeletonBlock height={360} />
        ) : history.data.items.length === 0 ? (
          <div className="panel">
            <EmptyState icon={<History size={26} />} title={t('Nothing here yet')} text={t('Decisions made by admins will be listed here.')} />
          </div>
        ) : (
          <>
            {days.map((group) => (
              <section key={group.day} className="log-day">
                <h2 className="log-day__title">
                  {group.day}
                  <span>{formatNumber(group.items.length)}</span>
                </h2>
                <ol className="log">
                  {group.items.map((entry) => {
                    const action = ACTIONS[entry.action];
                    return (
                      <li key={entry.id} className="log__item">
                        <span className={`log__icon log__icon--${action.tone}`} aria-hidden="true">
                          <action.icon size={16} />
                        </span>
                        <div className="log__body">
                          <p className="log__line">
                            <strong>{action.label}</strong>
                            <span className="log__target">
                              <Target entry={entry} />
                            </span>
                          </p>
                          {entry.reason && (
                            <p className="log__reason">
                              <bdi>{entry.reason}</bdi>
                            </p>
                          )}
                          <p className="log__status">
                            <span>{statusLabel(entry.previousStatus)}</span>
                            <span aria-hidden="true">→</span>
                            <span>{statusLabel(entry.newStatus)}</span>
                          </p>
                        </div>
                        <div className="log__meta">
                          <span className="log__admin">
                            <Avatar name={entry.admin?.name ?? '?'} size="sm" />
                            <bdi>{entry.admin?.name ?? t('Former admin')}</bdi>
                          </span>
                          <time dateTime={entry.createdAt} title={new Date(entry.createdAt).toLocaleString()}>
                            {formatTime(entry.createdAt)}
                          </time>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
            <Pagination page={history.data.page} totalPages={history.data.totalPages} onChange={(p) => update({ page: p > 1 ? String(p) : null })} />
          </>
        )}
      </div>
    </>
  );
}
