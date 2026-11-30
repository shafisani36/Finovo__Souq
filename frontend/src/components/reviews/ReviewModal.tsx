import { useEffect, useState } from 'react';
import { getErrorMessage } from '../../api/errors';
import { conversationsService } from '../../services/conversations.service';
import { REVIEW_TAGS, type ReviewTag } from '../../types';
import { Button } from '../ui/Button';
import { TextareaField } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { StarInput } from '../ui/Stars';
import { LoadingState } from '../ui/States';
import { useToast } from '../ui/toast-context';
import { REVIEW_TAG_LABELS } from './review-tags';
import { t } from '../../i18n';

interface ReviewModalProps {
  open: boolean;
  conversationId: string;
  /** The person being reviewed */
  name: string;
  /** The viewer's side of the deal; "Item as described" only makes sense about a seller */
  role: 'buyer' | 'seller';
  onClose: () => void;
}

/** Rate the other person in a chat; writing again replaces the earlier review */
export function ReviewModal(props: ReviewModalProps) {
  // Mounted only while open, so every opening starts from the saved review
  return props.open ? <ReviewDialog {...props} /> : null;
}

function ReviewDialog({ conversationId, name, role, onClose }: ReviewModalProps) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [canReview, setCanReview] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<ReviewTag[]>([]);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    conversationsService
      .review(conversationId)
      .then((data) => {
        if (!active) return;
        setCanReview(data.canReview);
        setIsEdit(Boolean(data.review));
        setRating(data.review?.rating ?? 0);
        setTags(data.review?.tags ?? []);
        setComment(data.review?.comment ?? '');
      })
      .catch((err: unknown) => active && setError(getErrorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [conversationId]);

  const tagOptions = REVIEW_TAGS.filter((tag) => tag !== 'as_described' || role === 'buyer');
  const toggleTag = (tag: ReviewTag) => setTags((list) => (list.includes(tag) ? list.filter((x) => x !== tag) : [...list, tag]));

  const save = async () => {
    if (!rating) return setError(t('Choose 1 to 5 stars.'));
    setSaving(true);
    setError('');
    try {
      await conversationsService.saveReview(conversationId, { rating, tags, comment: comment.trim() });
      toast.show({ title: isEdit ? t('Review updated') : t('Thanks for your review'), message: t('It helps other people choose who to deal with.') });
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={t('Rate {name}', { name })}
      description={t('Your rating and comment appear on their profile with your name.')}
      onClose={onClose}
      footer={
        canReview && !loading ? (
          <>
            <Button onClick={onClose}>{t('Cancel')}</Button>
            <Button variant="primary" isLoading={saving} onClick={() => void save()}>
              {isEdit ? t('Update review') : t('Post review')}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>{t('Close')}</Button>
        )
      }
    >
      {loading ? (
        <LoadingState label={t('Loading...')} />
      ) : !canReview ? (
        <p className="text-muted">{error || t('You can rate each other once you have both written in this chat.')}</p>
      ) : (
        <div className="review-form">
          <StarInput
            value={rating}
            onChange={(n) => {
              setRating(n);
              setError('');
            }}
            error={error}
          />
          <fieldset className="review-form__tags">
            <legend>{t('What went well? (optional)')}</legend>
            <div className="chip-row chip-row--wrap">
              {tagOptions.map((tag) => (
                <button key={tag} type="button" className="chip" aria-pressed={tags.includes(tag)} onClick={() => toggleTag(tag)}>
                  {REVIEW_TAG_LABELS[tag]}
                </button>
              ))}
            </div>
          </fieldset>
          <TextareaField label={t('Comment (optional)')} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} placeholder={t('How did it go?')} />
        </div>
      )}
    </Modal>
  );
}
