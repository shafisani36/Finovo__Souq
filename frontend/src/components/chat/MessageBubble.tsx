import { useState, type ReactNode } from 'react';
import { Check, CheckCheck, ShieldAlert, Trash2 } from 'lucide-react';
import type { Message, MessageRisk } from '../../types';
import { formatTime } from '../../utils/format';
import { ChatSafetyNotice } from './ChatSafetyNotice';
import { OfferCard, type OfferAction } from './OfferCard';
import { VoicePlayer } from './VoicePlayer';
import { t } from '../../i18n';

const RISK_LABELS: Record<MessageRisk, string> = {
  payment: t('Payment request'),
  link: t('Link'),
  off_platform: t('Moving off the app'),
  code: t('Verification code'),
  meeting: t('Meeting up'),
};

interface MessageBubbleProps {
  message: Message;
  /** Shown on the right, in the brand colour */
  mine: boolean;
  /** Read ticks; left out when the viewer is not the sender */
  read?: boolean;
  /** Profile picture beside the last message of a run; `null` keeps the space so bubbles line up */
  avatar?: ReactNode | null;
  onOpenImage: (url: string) => void;
  onDelete?: (message: Message) => void;
  /** Safety team view: deleted text stays readable and scam signs are listed for both sides */
  reviewer?: boolean;
  /** Answers a waiting offer; left out where nobody may answer */
  onOfferAction?: (message: Message, action: OfferAction) => void;
  offerBusy?: boolean;
}

export function MessageBubble({ message, mine, read, avatar, onOpenImage, onDelete, reviewer = false, onOfferAction, offerBusy }: MessageBubbleProps) {
  const [confirming, setConfirming] = useState(false);
  const { attachment } = message;
  const hidden = message.deleted && !reviewer;
  const risks = message.risks ?? [];

  return (
    <div className={`msg${mine ? ' msg--mine' : ''}`}>
      {avatar !== undefined && <span className="msg__avatar">{avatar}</span>}
      <div className="msg__stack">
        <div
          className={`bubble bubble--${message.type}${mine ? ' bubble--mine' : ''}${message.deleted ? ' bubble--deleted' : ''}${reviewer && risks.length ? ' bubble--flagged' : ''}`}
          onMouseLeave={() => setConfirming(false)}
        >
          {hidden ? (
            <p className="bubble__deleted">{t('This message was deleted')}</p>
          ) : (
            <>
              {message.type === 'image' && attachment && (
                <button type="button" className="bubble__image" onClick={() => onOpenImage(attachment.url)} aria-label={t('Open photo')}>
                  <img src={attachment.url} alt="" width={attachment.width ?? undefined} height={attachment.height ?? undefined} loading="lazy" />
                </button>
              )}
              {message.type === 'voice' && attachment && <VoicePlayer src={attachment.url} duration={attachment.duration ?? 0} />}
              {message.type === 'offer' && <OfferCard message={message} mine={mine} busy={offerBusy} onAction={onOfferAction && ((action) => onOfferAction(message, action))} />}
              {message.body && (
                <p className="bubble__text" dir="auto">
                  {message.body}
                </p>
              )}
              {reviewer && message.deleted && !message.body && !attachment && <p className="bubble__deleted">{t('Erased after 90 days')}</p>}
            </>
          )}
          <span className="bubble__meta">
            {reviewer && message.deleted && <span className="bubble__tag">{t('Deleted by sender')}</span>}
            <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
            {mine &&
              read !== undefined &&
              !message.deleted &&
              (read ? <CheckCheck size={14} className="bubble__tick bubble__tick--read" aria-label={t('Read')} /> : <Check size={14} className="bubble__tick" aria-label={t('Sent')} />)}
          </span>
          {mine && onDelete && !message.deleted && (
            <button
              type="button"
              className={`bubble__delete${confirming ? ' is-confirming' : ''}`}
              onClick={() => (confirming ? onDelete(message) : setConfirming(true))}
              aria-label={confirming ? t('Confirm delete message') : t('Delete message')}
            >
              <Trash2 size={13} />
              {confirming && <span>{t('Delete?')}</span>}
            </button>
          )}
        </div>
        {reviewer
          ? risks.length > 0 && (
              <p className="msg__risks">
                <ShieldAlert size={13} aria-hidden="true" />
                {risks.map((r) => RISK_LABELS[r]).join(' · ')}
              </p>
            )
          : !message.deleted && risks.length > 0 && <ChatSafetyNotice risks={risks} mine={mine} />}
      </div>
    </div>
  );
}
