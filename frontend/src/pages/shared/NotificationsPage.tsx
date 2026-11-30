import { useMemo, useState } from 'react';
import { Bell, BellRing, Sparkles, CheckCheck, CheckCircle2, FileEdit, Flag, HandCoins, Handshake, Hourglass, MessageSquare, Star, TimerOff, TrendingDown, UserPlus, XCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { notificationsService } from '../../services/notifications.service';
import type { AppNotification, NotificationType } from '../../types';
import { formatChatDay, formatNumber, formatRelative, formatTime } from '../../utils/format';
import { t, tn } from '../../i18n';

const TYPE_META: Record<NotificationType, { icon: typeof Bell; label: string }> = {
  listing_approved: { icon: CheckCircle2, label: t('Ad approved') },
  changes_required: { icon: FileEdit, label: t('Needs changes') },
  listing_rejected: { icon: XCircle, label: t('Ad rejected') },
  new_message: { icon: MessageSquare, label: t('Message') },
  report_update: { icon: Flag, label: t('Report') },
  system: { icon: Bell, label: t('Update') },
  saved_search_match: { icon: BellRing, label: t('Search alert') },
  price_drop: { icon: TrendingDown, label: t('Price drop') },
  listing_expiring: { icon: Hourglass, label: t('Expiring soon') },
  listing_expired: { icon: TimerOff, label: t('Ad expired') },
  listing_featured: { icon: Sparkles, label: t('Featured') },
  new_review: { icon: Star, label: t('Review') },
  followed_seller_ad: { icon: UserPlus, label: t('Following') },
  new_offer: { icon: HandCoins, label: t('Offer') },
  offer_answered: { icon: Handshake, label: t('Offer') },
};

type Filter = 'all' | 'unread';

/** Shows the number in a sentence in the brand colour: "You have 6 unread notifications" */
function withHighlightedNumber(text: string, count: number) {
  const number = formatNumber(count);
  const at = text.indexOf(number);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <strong className="notif__count">{number}</strong>
      {text.slice(at + number.length)}
    </>
  );
}

export function NotificationsPage() {
  useDocumentTitle(t('Notifications'));
  const navigate = useNavigate();
  const toast = useToast();
  const notifications = useAsync(() => notificationsService.list(), []);
  const [filter, setFilter] = useState<Filter>('all');
  const [markingAll, setMarkingAll] = useState(false);

  const all = notifications.data ?? [];
  const unreadCount = all.filter((n) => !n.read).length;

  // "Today", "Yesterday", then one group per date
  const groups = useMemo(() => {
    const visible = (notifications.data ?? []).filter((n) => filter === 'all' || !n.read);
    const sorted = [...visible].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return sorted.reduce<{ label: string; items: AppNotification[] }[]>((acc, n) => {
      const label = formatChatDay(n.createdAt);
      const last = acc[acc.length - 1];
      if (last && last.label === label) last.items.push(n);
      else acc.push({ label, items: [n] });
      return acc;
    }, []);
  }, [notifications.data, filter]);

  const markRead = (ids: string[]) => {
    notifications.setData((prev) => prev?.map((x) => (ids.includes(x.id) ? { ...x, read: true } : x)) ?? null);
  };

  const open = (n: AppNotification) => {
    if (!n.read) {
      markRead([n.id]);
      // Read state is not critical; a failed update simply shows as unread next time
      notificationsService.markRead(n.id).catch(() => undefined);
    }
    if (n.link) navigate(n.link);
  };

  const markAllRead = async () => {
    const ids = all.filter((n) => !n.read).map((n) => n.id);
    if (!ids.length) return;
    setMarkingAll(true);
    try {
      await notificationsService.markAllRead();
      markRead(ids);
    } catch {
      toast.show({ title: t('Notifications could not be updated'), tone: 'error' });
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t('Notifications')}
        subtitle={
          notifications.data
            ? unreadCount
              ? withHighlightedNumber(tn(unreadCount, 'You have {count} unread notification', 'You have {count} unread notifications', { count: formatNumber(unreadCount) }), unreadCount)
              : t('You are all caught up')
            : undefined
        }
        actions={
          <Button icon={<CheckCheck size={16} />} onClick={markAllRead} isLoading={markingAll} disabled={!unreadCount}>
            {t('Mark all as read')}
          </Button>
        }
      />

      <section className="notif">
        <div className="segmented notif__filters" role="tablist" aria-label={t('Filter notifications')}>
          <button type="button" role="tab" aria-selected={filter === 'all'} className="segmented__item" onClick={() => setFilter('all')}>
            {t('All')}
            <span className="segmented__count">{all.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={filter === 'unread'} className="segmented__item" onClick={() => setFilter('unread')}>
            {t('Unread')}
            <span className="segmented__count">{unreadCount}</span>
          </button>
        </div>

        {notifications.error ? (
          <ErrorState error={notifications.error} onRetry={notifications.reload} />
        ) : notifications.isLoading || !notifications.data ? (
          <div className="notif__list">
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonBlock key={i} height={76} />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={<Bell size={26} />}
              title={filter === 'unread' ? t('Nothing unread') : t('No notifications yet')}
              text={filter === 'unread' ? t('New updates about your ads and messages will show up here.') : t('Updates about your ads and messages will appear here.')}
            />
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.label} className="notif__group">
              <h2 className="notif__group-title">{group.label}</h2>
              <ul className="notif__list">
                {group.items.map((n) => {
                  const meta = TYPE_META[n.type];
                  const Icon = meta.icon;
                  return (
                    <li key={n.id}>
                      <button type="button" className={`notif__item${n.read ? '' : ' is-unread'}`} onClick={() => open(n)}>
                        <span className={`notif__icon notif__icon--${n.type}`} aria-hidden="true">
                          <Icon size={18} />
                        </span>
                        <span className="notif__body">
                          <span className="notif__top">
                            <strong>
                              <bdi>{t(n.title)}</bdi>
                            </strong>
                            <time className="notif__time" dateTime={n.createdAt} title={formatTime(n.createdAt)}>
                              {formatRelative(n.createdAt)}
                            </time>
                          </span>
                          <span className="notif__text">
                            <bdi>{n.body}</bdi>
                          </span>
                        </span>
                        <span className="notif__side">
                          <span className="notif__tag">{meta.label}</span>
                          {n.link && <span className="notif__view">{t('View')}</span>}
                        </span>
                        {!n.read && <span className="notif__dot" aria-label={t('Unread')} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </section>
    </>
  );
}
