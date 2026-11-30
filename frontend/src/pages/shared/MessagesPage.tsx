import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowLeft, ExternalLink, HandCoins, ImagePlus, MessageSquare, Mic, Search, Send, ShieldAlert, ShieldCheck, Star, Trash2, UserX } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { getErrorMessage } from '../../api/errors';
import { MessageBubble } from '../../components/chat/MessageBubble';
import type { OfferAction } from '../../components/chat/OfferCard';
import { OfferModal } from '../../components/chat/OfferModal';
import { ReviewModal } from '../../components/reviews/ReviewModal';
import { chatPreview } from '../../components/chat/preview';
import { MAX_VOICE_SECONDS, useVoiceRecorder, type VoiceRecording } from '../../components/chat/useVoiceRecorder';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { CategoryIcon } from '../../components/listings/CategoryIcon';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, ErrorState, LoadingState, SkeletonBlock } from '../../components/ui/States';
import { useAuth } from '../../features/auth/context/useAuth';
import { useSocket, useSocketEvent } from '../../features/realtime/realtime-context';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { conversationsService } from '../../services/conversations.service';
import type { Conversation, Message } from '../../types';
import { formatChatDay, formatChatTime, formatPrice } from '../../utils/format';
import { t } from '../../i18n';

const MAX_LENGTH = 2000;
const TYPING_SHOWN_MS = 3000;
const TYPING_SENT_EVERY_MS = 1500;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
// Messages from the same person this close together share one profile picture
const RUN_GAP_MS = 5 * 60 * 1000;

// Ready-made first messages; tapping one puts it in the message box so it can still be changed
const QUICK_REPLIES = {
  buyer: [t('Is this still available?'), t('What is your best price?'), t('Where can I see it?'), t('Can you send more photos?')],
  seller: [t('Yes, it is still available.'), t('Sorry, it has been sold.'), t('The price is final.'), t('When would you like to see it?')],
};

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Adds or replaces a message by id, keeping the list in time order */
const upsertMessage = (list: Message[], message: Message) => (list.some((m) => m.id === message.id) ? list.map((m) => (m.id === message.id ? message : m)) : [...list, message]);

function ListingThumb({ conversation }: { conversation: Conversation }) {
  return conversation.listingPhotoUrl ? (
    <img className="chat-thumb" src={conversation.listingPhotoUrl} alt="" />
  ) : (
    <span className="chat-thumb chat-thumb--empty">
      <CategoryIcon icon={conversation.listingCategoryIcon} size={18} />
    </span>
  );
}

interface ThreadProps {
  conversation: Conversation;
  onConversation: (conversation: Conversation) => void;
}

function Thread({ conversation, onConversation }: ThreadProps) {
  const { user } = useAuth();
  const socket = useSocket();
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const typingTimer = useRef<number | undefined>(undefined);
  const [viewer, setViewer] = useState<string | null>(null);
  const [blockOpen, setBlockOpen] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [answering, setAnswering] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const lastTypingSent = useRef(0);
  const stickToBottom = useRef(true);
  const blocked = conversation.blockedByMe || conversation.blockedByThem;

  // Latest page; loading it also marks the conversation as read on the server
  useEffect(() => {
    let active = true;
    conversationsService
      .messages(conversation.id)
      .then((page) => {
        if (!active) return;
        stickToBottom.current = true;
        setMessages(page.items);
        setHasMore(page.hasMore);
      })
      .catch((err: unknown) => active && setLoadError(err))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [conversation.id]);

  // New messages scroll into view only when the reader is already at the bottom
  useEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  useEffect(() => () => window.clearTimeout(typingTimer.current), []);

  const showTyping = (on: boolean) => {
    window.clearTimeout(typingTimer.current);
    setIsTyping(on);
    if (on) typingTimer.current = window.setTimeout(() => setIsTyping(false), TYPING_SHOWN_MS);
  };

  useSocketEvent('message:new', ({ message }) => {
    if (message.conversationId !== conversation.id) return;
    setMessages((list) => upsertMessage(list, message));
    if (message.senderId !== user?.id) {
      showTyping(false);
      if (document.visibilityState === 'visible') void conversationsService.markRead(conversation.id).catch(() => undefined);
    }
  });
  useSocketEvent('message:deleted', ({ message }) => {
    if (message.conversationId === conversation.id) setMessages((list) => upsertMessage(list, message));
  });
  useSocketEvent('message:updated', ({ message }) => {
    if (message.conversationId === conversation.id) setMessages((list) => upsertMessage(list, message));
  });
  useSocketEvent('typing', ({ conversationId }) => {
    if (conversationId === conversation.id) showTyping(true);
  });

  const loadOlder = async () => {
    const el = listRef.current;
    const previousHeight = el?.scrollHeight ?? 0;
    try {
      const page = await conversationsService.messages(conversation.id, messages[0]?.id);
      stickToBottom.current = false;
      setMessages((list) => [...page.items, ...list]);
      setHasMore(page.hasMore);
      // Keep the message the reader was looking at in the same place
      requestAnimationFrame(() => el && (el.scrollTop = el.scrollHeight - previousHeight));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const deliver = async (request: () => Promise<Message>) => {
    setSending(true);
    setError('');
    try {
      stickToBottom.current = true;
      const message = await request();
      setMessages((list) => upsertMessage(list, message));
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    } finally {
      setSending(false);
    }
  };

  const sendText = async (event?: FormEvent) => {
    event?.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    if (await deliver(() => conversationsService.send(conversation.id, body))) setDraft('');
  };

  const sendPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setError(t('Send a JPG, PNG or WebP photo.'));
    if (file.size > MAX_PHOTO_BYTES) return setError(t('Photos can be up to 8 MB.'));
    void deliver(() => conversationsService.sendAttachment(conversation.id, file, 'image'));
  };

  const recorder = useVoiceRecorder(({ blob, seconds }: VoiceRecording) => {
    void deliver(() => conversationsService.sendAttachment(conversation.id, blob, 'voice', seconds));
  });

  const onDraftChange = (value: string) => {
    setDraft(value);
    const now = Date.now();
    if (value && socket && now - lastTypingSent.current > TYPING_SENT_EVERY_MS) {
      lastTypingSent.current = now;
      socket.emit('typing', { conversationId: conversation.id });
    }
  };

  const deleteMessage = async (message: Message) => {
    try {
      const updated = await conversationsService.deleteMessage(conversation.id, message.id);
      setMessages((list) => upsertMessage(list, updated));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const sendOffer = (amount: number) => deliver(() => conversationsService.makeOffer(conversation.id, amount));

  const answerOffer = async (message: Message, action: OfferAction) => {
    setAnswering(true);
    setError('');
    try {
      const updated = await conversationsService.answerOffer(conversation.id, message.id, action);
      setMessages((list) => upsertMessage(list, updated));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setAnswering(false);
    }
  };

  const applyQuickReply = (text: string) => {
    onDraftChange(text);
    inputRef.current?.focus();
  };

  const toggleBlock = async () => {
    try {
      await conversationsService.setBlocked(conversation.id, !conversation.blockedByMe);
      onConversation({ ...conversation, blockedByMe: !conversation.blockedByMe });
      setBlockOpen(false);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const readUntil = conversation.counterpartLastReadAt ?? '';
  const hasPendingOffer = messages.some((m) => m.type === 'offer' && m.offer?.status === 'pending' && m.senderId === user?.id);
  const canOffer = conversation.role === 'buyer' && conversation.listingAvailable;
  const days = messages.reduce<{ day: string; items: Message[] }[]>((groups, m) => {
    const day = formatChatDay(m.createdAt);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(m);
    else groups.push({ day, items: [m] });
    return groups;
  }, []);

  return (
    <div className="thread">
      <header className="thread__head">
        <Link to="?" className="icon-btn icon-btn--sm show-md" aria-label={t('Back to conversations')}>
          <ArrowLeft size={16} />
        </Link>
        <Avatar name={conversation.counterpart.name} src={conversation.counterpart.avatarUrl} />
        <div className="thread__who">
          <strong>
            <bdi>{conversation.counterpart.name}</bdi>
          </strong>
          <span className={isTyping ? 'thread__typing' : 'thread__role'}>{isTyping ? t('typing...') : conversation.role === 'buyer' ? t('Seller') : t('Interested buyer')}</span>
        </div>
        <div className="thread__actions">
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            onClick={() => setReviewOpen(true)}
            aria-label={t('Rate {name}', { name: conversation.counterpart.name })}
            title={t('Rate {name}', { name: conversation.counterpart.name })}
          >
            <Star size={16} />
          </button>
          <Link to={`/listings/${conversation.listingId}`} className="icon-btn icon-btn--sm" aria-label={t('Open the ad')} title={t('Open the ad')}>
            <ExternalLink size={16} />
          </Link>
          <button
            type="button"
            className={`icon-btn icon-btn--sm${conversation.blockedByMe ? ' is-active' : ''}`}
            onClick={() => setBlockOpen(true)}
            aria-label={conversation.blockedByMe ? t('Unblock') : t('Block')}
            title={conversation.blockedByMe ? t('Unblock') : t('Block')}
          >
            <UserX size={16} />
          </button>
        </div>
      </header>

      <Link to={`/listings/${conversation.listingId}`} className="thread__ad">
        <ListingThumb conversation={conversation} />
        <span className="thread__ad-text">
          <strong>
            <bdi>{conversation.listingTitle}</bdi>
          </strong>
          <span className="tabular">{conversation.listingAvailable ? formatPrice(conversation.listingPrice) : t('No longer available')}</span>
        </span>
        <span className="thread__ad-cta">{t('View ad')}</span>
      </Link>

      <div className="thread__messages chat-scroll" ref={listRef} aria-live="polite">
        <p className="thread__safety">
          <ShieldCheck size={14} aria-hidden="true" />
          {t('Keep chats on Finovo Souq and never pay in advance. Our safety team may review chats to stop scams.')}
        </p>
        {loading ? (
          <LoadingState label={t('Loading messages...')} />
        ) : loadError ? (
          <ErrorState error={loadError} />
        ) : (
          <>
            {hasMore && (
              <button type="button" className="thread__older" onClick={() => void loadOlder()}>
                {t('Load earlier messages')}
              </button>
            )}
            {days.length === 0 && <p className="thread__empty">{t('Say hello and ask about the ad.')}</p>}
            {days.map((group) => (
              <div key={group.day} className="thread__day-group">
                <p className="thread__day">
                  <span>{group.day}</span>
                </p>
                {group.items.map((m, i) => {
                  const mine = m.senderId === user?.id;
                  const next = group.items[i + 1];
                  const endsRun = !next || next.senderId !== m.senderId || Date.parse(next.createdAt) - Date.parse(m.createdAt) > RUN_GAP_MS;
                  const person = mine ? { name: user?.name ?? '', avatarUrl: user?.avatarUrl } : conversation.counterpart;
                  return (
                    <MessageBubble
                      key={m.id}
                      message={m}
                      mine={mine}
                      read={mine ? m.createdAt <= readUntil : undefined}
                      avatar={endsRun ? <Avatar name={person.name} src={person.avatarUrl} size="sm" /> : null}
                      onOpenImage={setViewer}
                      onDelete={(msg) => void deleteMessage(msg)}
                      onOfferAction={blocked ? undefined : (msg, action) => void answerOffer(msg, action)}
                      offerBusy={answering}
                    />
                  );
                })}
              </div>
            ))}
          </>
        )}
      </div>

      {blocked ? (
        <div className="thread__blocked">
          <ShieldAlert size={18} aria-hidden="true" />
          <span>{conversation.blockedByMe ? t('You blocked this person. They cannot message you here.') : t('You can no longer reply in this conversation.')}</span>
          {conversation.blockedByMe && (
            <Button size="sm" onClick={() => void toggleBlock()}>
              {t('Unblock')}
            </Button>
          )}
        </div>
      ) : (
        <form className="composer" onSubmit={sendText}>
          {(error || recorder.error) && (
            <p className="field__error composer__error" role="alert">
              {error || recorder.error}
            </p>
          )}
          {!recorder.recording && !draft && (
            <div className="quick-replies chip-row" aria-label={t('Quick replies')}>
              {canOffer && (
                <button type="button" className="chip quick-replies__offer" onClick={() => setOfferOpen(true)}>
                  <HandCoins size={14} aria-hidden="true" /> {t('Make an offer')}
                </button>
              )}
              {QUICK_REPLIES[conversation.role].map((text) => (
                <button key={text} type="button" className="chip" onClick={() => applyQuickReply(text)}>
                  {text}
                </button>
              ))}
            </div>
          )}
          {recorder.recording ? (
            <div className="composer__recording" role="status">
              <button type="button" className="composer__icon" onClick={() => recorder.stop(false)} aria-label={t('Cancel recording')}>
                <Trash2 size={18} />
              </button>
              <span className="composer__rec-dot" aria-hidden="true" />
              <span className="composer__rec-time tabular">
                {clock(recorder.seconds)} / {clock(MAX_VOICE_SECONDS)}
              </span>
              <span className="composer__rec-label">{t('Recording voice message')}</span>
              <button type="button" className="composer__send" onClick={() => recorder.stop(true)} aria-label={t('Send voice message')}>
                <Send size={18} />
              </button>
            </div>
          ) : (
            <div className="composer__box">
              <label className="sr-only" htmlFor="message-input">
                {t('Message')}
              </label>
              <textarea
                ref={inputRef}
                id="message-input"
                className="composer__input"
                rows={1}
                value={draft}
                maxLength={MAX_LENGTH}
                placeholder={t('Type a message...')}
                onChange={(e) => onDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendText();
                  }
                }}
              />
              <button type="button" className="composer__icon" onClick={() => void recorder.start()} disabled={sending} aria-label={t('Record a voice message')} title={t('Voice message')}>
                <Mic size={18} />
              </button>
              <button type="button" className="composer__icon" onClick={() => photoInput.current?.click()} disabled={sending} aria-label={t('Send a photo')} title={t('Photo')}>
                <ImagePlus size={18} />
              </button>
              <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={sendPhoto} />
              <span className="composer__divider" aria-hidden="true" />
              <button type="submit" className="composer__send" disabled={sending || !draft.trim()} aria-label={t('Send message')}>
                {sending ? <span className="btn__spinner" /> : <Send size={17} />}
              </button>
            </div>
          )}
        </form>
      )}

      <OfferModal open={offerOpen} askingPrice={conversation.listingPrice} hasPendingOffer={hasPendingOffer} onClose={() => setOfferOpen(false)} onSubmit={sendOffer} />
      <ReviewModal open={reviewOpen} conversationId={conversation.id} name={conversation.counterpart.name} role={conversation.role} onClose={() => setReviewOpen(false)} />

      <Modal open={Boolean(viewer)} title={t('Photo')} onClose={() => setViewer(null)} maxWidth={900}>
        {viewer && <img className="photo-viewer" src={viewer} alt={t('Photo sent in this conversation')} />}
      </Modal>

      <Modal
        open={blockOpen}
        title={
          conversation.blockedByMe
            ? t('Unblock {name}?', {
                name: conversation.counterpart.name,
              })
            : t('Block {name}?', {
                name: conversation.counterpart.name,
              })
        }
        description={
          conversation.blockedByMe
            ? t('You will both be able to send messages in this conversation again.')
            : t('Neither of you will be able to send messages in this conversation. You can unblock at any time.')
        }
        onClose={() => setBlockOpen(false)}
        footer={
          <>
            <Button onClick={() => setBlockOpen(false)}>{t('Cancel')}</Button>
            <Button variant={conversation.blockedByMe ? 'primary' : 'danger'} onClick={() => void toggleBlock()}>
              {conversation.blockedByMe ? t('Unblock') : t('Block')}
            </Button>
          </>
        }
      >
        <p className="text-muted">{t('Use “Report this ad” on the ad page if you think it is a scam.')}</p>
      </Modal>
    </div>
  );
}

type InboxFilter = 'all' | 'unread' | 'buying' | 'selling';

const FILTERS: { value: InboxFilter; label: string }[] = [
  { value: 'all', label: t('All') },
  { value: 'unread', label: t('Unread') },
  { value: 'buying', label: t('Buying') },
  { value: 'selling', label: t('Selling') },
];

const matchesFilter = (c: Conversation, filter: InboxFilter) => filter === 'all' || (filter === 'unread' ? c.unreadCount > 0 : filter === 'buying' ? c.role === 'buyer' : c.role === 'seller');

export function MessagesPage() {
  useDocumentTitle(t('Messages'));
  const [searchParams] = useSearchParams();
  const activeId = searchParams.get('c');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<InboxFilter>('all');
  const conversations = useAsync(() => conversationsService.list(), []);

  // Every chat event carries the inbox row as this user sees it
  const upsert = (conversation: Conversation) =>
    conversations.setData((list) => [conversation, ...(list ?? []).filter((c) => c.id !== conversation.id)].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt)));
  useSocketEvent('message:new', ({ conversation }) => upsert(conversation));
  useSocketEvent('message:deleted', ({ conversation }) => upsert(conversation));
  useSocketEvent('conversation:read', ({ conversation }) => upsert(conversation));
  useSocketEvent('conversation:updated', ({ conversation }) => upsert(conversation));

  const all = conversations.data ?? [];
  const active = all.find((c) => c.id === activeId) ?? null;
  const unread = all.reduce((sum, c) => sum + c.unreadCount, 0);
  const q = query.trim().toLowerCase();
  const visible = all.filter((c) => matchesFilter(c, filter) && (!q || c.counterpart.name.toLowerCase().includes(q) || c.listingTitle.toLowerCase().includes(q)));
  const filtered = Boolean(q) || filter !== 'all';

  return (
    <>
      <PageHeader title={t('Messages')} subtitle={t('Chats with buyers and sellers. Keep every deal here: our safety team can review chats to stop scams.')} />
      <div className={`messages${active ? ' messages--open' : ''}`}>
        <aside className="messages__list chat-panel" aria-label={t('Conversations')}>
          <div className="chat-panel__head">
            <h2>{t('Chats')}</h2>
            {unread > 0 && <span className="count-pill">{unread}</span>}
          </div>
          <label className="messages__search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">{t('Search conversations')}</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search by name or ad')} />
          </label>
          <div className="chat-filters" role="tablist" aria-label={t('Filter conversations')}>
            {FILTERS.map((f) => (
              <button key={f.value} type="button" role="tab" aria-selected={filter === f.value} className="chat-filters__item" onClick={() => setFilter(f.value)}>
                {f.label}
              </button>
            ))}
          </div>
          <div className="messages__rows chat-scroll">
            {conversations.error ? (
              <ErrorState error={conversations.error} onRetry={conversations.reload} />
            ) : conversations.isLoading || !conversations.data ? (
              <div className="messages__skeleton">
                {Array.from({ length: 5 }, (_, i) => (
                  <SkeletonBlock key={i} height={64} />
                ))}
              </div>
            ) : visible.length === 0 ? (
              <EmptyState
                icon={<MessageSquare size={26} />}
                title={filtered ? t('No matches') : t('No conversations yet')}
                text={filtered ? t('Try another filter, name or ad title.') : t('When you message a seller, or a buyer messages you, the chat appears here.')}
              />
            ) : (
              <ul>
                {visible.map((c) => (
                  <li key={c.id}>
                    <Link
                      to={`?c=${c.id}`}
                      className={`conversation${c.id === activeId ? ' is-active' : ''}${c.unreadCount ? ' is-unread' : ''}`}
                      aria-current={c.id === activeId ? 'true' : undefined}
                    >
                      <span className="conversation__media">
                        <Avatar name={c.counterpart.name} src={c.counterpart.avatarUrl} />
                        <ListingThumb conversation={c} />
                      </span>
                      <span className="conversation__body">
                        <span className="conversation__row">
                          <strong>
                            <bdi>{c.counterpart.name}</bdi>
                          </strong>
                          <time className="conversation__time" dateTime={c.lastMessageAt}>
                            {formatChatTime(c.lastMessageAt)}
                          </time>
                        </span>
                        <span className="conversation__ad">
                          <bdi>{c.listingTitle}</bdi>
                        </span>
                        <span className="conversation__row">
                          <span className="conversation__text">
                            {c.lastMessageMine && c.lastMessage && t('You: ')}
                            <bdi>{c.lastMessage ? chatPreview(c.lastMessage) : t('No messages yet')}</bdi>
                          </span>
                          {c.unreadCount > 0 && <span className="count-pill">{c.unreadCount}</span>}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
        <section className="messages__thread chat-panel">
          {active ? (
            <Thread key={active.id} conversation={active} onConversation={upsert} />
          ) : (
            <EmptyState icon={<MessageSquare size={26} />} title={t('Select a conversation')} text={t('Choose a chat to read and reply. You can send text, photos and voice messages.')} />
          )}
        </section>
      </div>
    </>
  );
}
