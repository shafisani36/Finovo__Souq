import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ExternalLink, Eye, MessageSquare, Mic, Search, ShieldAlert, ShieldCheck, UserX } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { getErrorMessage } from '../../api/errors';
import { MessageBubble } from '../../components/chat/MessageBubble';
import { chatPreview } from '../../components/chat/preview';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, LoadingState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { useAsync } from '../../hooks/useAsync';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { adminService } from '../../services/admin.service';
import type { AdminChatMessage, AdminChatPerson, AdminChatView, AdminConversation } from '../../types';
import { formatChatDay, formatChatTime } from '../../utils/format';
import { t, tn } from '../../i18n';

const VIEWS: { value: AdminChatView; label: string }[] = [
  { value: 'review', label: t('To review') },
  { value: 'flagged', label: t('Flagged') },
  { value: 'voice', label: t('Voice') },
  { value: 'all', label: t('All') },
];

const ACCOUNT_STATUS: Record<AdminChatPerson['status'], string> = {
  pending: t('Pending'),
  active: '',
  suspended: t('Suspended'),
  deleted: t('Deleted'),
};

const isView = (value: string | null): value is AdminChatView => VIEWS.some((v) => v.value === value);

function PersonChip({ person, role }: { person: AdminChatPerson | null; role: string }) {
  if (!person) return <span className="chat-person chat-person--gone">{t('Former member')}</span>;
  return (
    <Link to={`/admin/users?q=${encodeURIComponent(person.email)}`} className="chat-person" title={t('Open in Users')}>
      <Avatar name={person.name} src={person.avatarUrl} size="sm" />
      <span className="chat-person__text">
        <span className="chat-person__role">{role}</span>
        <strong>
          <bdi>{person.name}</bdi>
        </strong>
        <span className="chat-person__email">{person.email}</span>
      </span>
      {person.status !== 'active' && <span className="chat-person__status">{ACCOUNT_STATUS[person.status]}</span>}
    </Link>
  );
}

function ReviewBadges({ conversation }: { conversation: AdminConversation }) {
  const { review } = conversation;
  return (
    <span className="chat-review">
      {review.flags > 0 && (
        <span className="chat-review__item chat-review__item--flag" title={t('Messages with scam signs')}>
          <ShieldAlert size={12} aria-hidden="true" />
          {review.flags}
        </span>
      )}
      {review.voiceNotes > 0 && (
        <span className="chat-review__item" title={t('Voice messages')}>
          <Mic size={12} aria-hidden="true" />
          {review.voiceNotes}
        </span>
      )}
      {conversation.blocked && (
        <span className="chat-review__item" title={t('One person blocked the other')}>
          <UserX size={12} aria-hidden="true" />
        </span>
      )}
      {!review.needed && review.reviewedAt && (
        <span className="chat-review__item chat-review__item--done" title={t('Reviewed')}>
          <CheckCircle2 size={12} aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

interface ReadOnlyThreadProps {
  conversationId: string;
  onUpdated: (conversation: AdminConversation) => void;
}

/** One chat for the safety team: read-only, buyer on the left and seller on the right */
function ReadOnlyThread({ conversationId, onUpdated }: ReadOnlyThreadProps) {
  const toast = useToast();
  const [conversation, setConversation] = useState<AdminConversation | null>(null);
  const [messages, setMessages] = useState<AdminChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    adminService
      .conversationMessages(conversationId)
      .then((page) => {
        if (!active) return;
        setConversation(page.conversation);
        setMessages(page.items);
        setHasMore(page.hasMore);
      })
      .catch((error: unknown) => active && setLoadError(error));
    return () => {
      active = false;
    };
  }, [conversationId]);

  const loadOlder = async () => {
    try {
      const page = await adminService.conversationMessages(conversationId, messages[0]?.id);
      setMessages((list) => [...page.items, ...list]);
      setHasMore(page.hasMore);
    } catch (error) {
      toast.show({ title: t('Could not load messages'), message: getErrorMessage(error), tone: 'error' });
    }
  };

  const markReviewed = async () => {
    setSaving(true);
    try {
      const updated = await adminService.markConversationReviewed(conversationId);
      setConversation(updated);
      onUpdated(updated);
      toast.show({ title: t('Chat marked as reviewed') });
    } catch (error) {
      toast.show({ title: t('Could not update chat'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (loadError) return <ErrorState error={loadError} />;
  if (!conversation) return <LoadingState label={t('Loading messages...')} />;

  const people = { buyer: conversation.buyer, seller: conversation.seller };
  const days = messages.reduce<{ day: string; items: AdminChatMessage[] }[]>((groups, m) => {
    const day = formatChatDay(m.createdAt);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(m);
    else groups.push({ day, items: [m] });
    return groups;
  }, []);

  return (
    <div className="thread">
      <header className="thread__head chat-monitor__head">
        <Link to="?" className="icon-btn icon-btn--sm show-md" aria-label={t('Back to chats')}>
          <ArrowLeft size={16} />
        </Link>
        <PersonChip person={conversation.buyer} role={t('Buyer')} />
        <PersonChip person={conversation.seller} role={t('Seller')} />
        <div className="thread__actions">
          {conversation.listing && (
            <Link to={`/listings/${conversation.listing.id}`} className="icon-btn icon-btn--sm" aria-label={t('Open the ad')} title={t('Open the ad')}>
              <ExternalLink size={16} />
            </Link>
          )}
          {conversation.review.needed ? (
            <Button size="sm" variant="primary" icon={<CheckCircle2 size={15} />} isLoading={saving} onClick={() => void markReviewed()}>
              {t('Mark as reviewed')}
            </Button>
          ) : (
            <span className="chat-monitor__done">
              <CheckCircle2 size={15} aria-hidden="true" />
              {t('Reviewed')}
            </span>
          )}
        </div>
      </header>

      {conversation.listing && (
        <p className="chat-monitor__ad">
          {t('Chat about')}{' '}
          <Link to={`/listings/${conversation.listing.id}`} dir="auto">
            {conversation.listing.title}
          </Link>
        </p>
      )}

      <div className="thread__messages chat-scroll">
        <p className="thread__safety">
          <Eye size={14} aria-hidden="true" />
          {t('Read-only. Deleted messages are shown for 90 days, and opening a chat is recorded in the activity log.')}
        </p>
        {hasMore && (
          <button type="button" className="thread__older" onClick={() => void loadOlder()}>
            {t('Load earlier messages')}
          </button>
        )}
        {days.length === 0 && <p className="thread__empty">{t('No messages in this chat yet.')}</p>}
        {days.map((group) => (
          <div key={group.day} className="thread__day-group">
            <p className="thread__day">
              <span>{group.day}</span>
            </p>
            {group.items.map((m, i) => {
              const next = group.items[i + 1];
              const person = people[m.senderRole];
              return (
                <MessageBubble
                  key={m.id}
                  message={m}
                  mine={m.senderRole === 'seller'}
                  avatar={!next || next.senderRole !== m.senderRole ? <Avatar name={person?.name ?? '?'} src={person?.avatarUrl} size="sm" /> : null}
                  onOpenImage={setViewer}
                  reviewer
                />
              );
            })}
          </div>
        ))}
      </div>

      <Modal open={Boolean(viewer)} title={t('Photo')} onClose={() => setViewer(null)} maxWidth={900}>
        {viewer && <img className="photo-viewer" src={viewer} alt={t('Photo sent in this conversation')} />}
      </Modal>
    </div>
  );
}

/** Chat monitoring: the safety team reads chats with scam signs or voice messages and stops deals moving off the app */
export function ChatsPage() {
  useDocumentTitle(t('Chat monitoring'));
  const [searchParams, setSearchParams] = useSearchParams();
  const view: AdminChatView = isView(searchParams.get('view')) ? (searchParams.get('view') as AdminChatView) : 'review';
  const page = Number(searchParams.get('page')) || 1;
  const activeId = searchParams.get('c');
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const debouncedQuery = useDebouncedValue(query.trim());

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if ((searchParams.get('q') ?? '') !== debouncedQuery) update({ q: debouncedQuery || null, page: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery]);

  const listKey = `${view}|${searchParams.get('q') ?? ''}|${page}`;
  const chats = useAsync(() => adminService.conversations({ view, q: searchParams.get('q') || undefined, page }), [listKey]);
  const linkTo = (id: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('c', id);
    return `?${next.toString()}`;
  };

  const onUpdated = (updated: AdminConversation) => chats.setData((prev) => (prev ? { ...prev, items: prev.items.map((c) => (c.id === updated.id ? updated : c)) } : prev));

  return (
    <>
      <PageHeader
        title={t('Chat monitoring')}
        subtitle={t('Chats with scam signs or voice messages wait here. Read them, then suspend the account or hide the ad if someone tries to take the deal off Finovo Souq.')}
      />
      <div className={`messages chat-monitor${activeId ? ' messages--open' : ''}`}>
        <aside className="messages__list chat-panel" aria-label={t('Chats')}>
          <div className="chat-panel__head">
            <h2>{t('Chats')}</h2>
            {view === 'review' && chats.data && chats.data.total > 0 && <span className="count-pill">{chats.data.total}</span>}
          </div>
          <label className="messages__search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">{t('Search chats')}</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Name, email or ad title')} />
          </label>
          <div className="chat-filters" role="tablist" aria-label={t('Filter chats')}>
            {VIEWS.map((v) => (
              <button
                key={v.value}
                type="button"
                role="tab"
                aria-selected={view === v.value}
                className="chat-filters__item"
                onClick={() => update({ view: v.value === 'review' ? null : v.value, page: null })}
              >
                {v.label}
              </button>
            ))}
          </div>
          <div className="messages__rows chat-scroll">
            {chats.error ? (
              <ErrorState error={chats.error} onRetry={chats.reload} />
            ) : !chats.data ? (
              <div className="messages__skeleton">
                {Array.from({ length: 5 }, (_, i) => (
                  <SkeletonBlock key={i} height={72} />
                ))}
              </div>
            ) : chats.data.items.length === 0 ? (
              <EmptyState
                icon={view === 'review' ? <ShieldCheck size={26} /> : <MessageSquare size={26} />}
                title={view === 'review' ? t('Nothing to review') : t('No chats found')}
                text={view === 'review' ? t('New chats with scam signs or voice messages will appear here.') : t('Try another filter or search.')}
              />
            ) : (
              <>
                <ul>
                  {chats.data.items.map((c) => (
                    <li key={c.id}>
                      <Link to={linkTo(c.id)} className={`conversation chat-monitor__row${c.id === activeId ? ' is-active' : ''}${c.review.needed ? ' is-unread' : ''}`}>
                        <span className="chat-monitor__pair" aria-hidden="true">
                          <Avatar name={c.buyer?.name ?? '?'} src={c.buyer?.avatarUrl} size="sm" />
                          <Avatar name={c.seller?.name ?? '?'} src={c.seller?.avatarUrl} size="sm" />
                        </span>
                        <span className="conversation__body">
                          <span className="conversation__row">
                            <strong>
                              <bdi>{c.buyer?.name ?? t('Former member')}</bdi> · <bdi>{c.seller?.name ?? t('Former member')}</bdi>
                            </strong>
                            <time className="conversation__time" dateTime={c.lastMessageAt}>
                              {formatChatTime(c.lastMessageAt)}
                            </time>
                          </span>
                          <span className="conversation__ad">
                            <bdi>{c.listing?.title ?? t('Deleted ad')}</bdi>
                          </span>
                          <span className="conversation__row">
                            <span className="conversation__text">
                              <bdi>{c.lastMessage ? chatPreview(c.lastMessage) : t('No messages yet')}</bdi>
                            </span>
                            <ReviewBadges conversation={c} />
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <Pagination page={chats.data.page} totalPages={chats.data.totalPages} onChange={(p) => update({ page: String(p) })} />
                <p className="chat-monitor__count">{tn(chats.data.total, '{count} chat', '{count} chats')}</p>
              </>
            )}
          </div>
        </aside>
        <section className="messages__thread chat-panel">
          {activeId ? (
            <ReadOnlyThread key={activeId} conversationId={activeId} onUpdated={onUpdated} />
          ) : (
            <EmptyState icon={<Eye size={26} />} title={t('Select a chat')} text={t('Pick a chat to read the whole conversation, including photos, voice messages and deleted messages.')} />
          )}
        </section>
      </div>
    </>
  );
}
