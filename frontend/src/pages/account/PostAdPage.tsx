import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, ImagePlus, MapPin, Send, Star, Trash2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError, getErrorMessage } from '../../api/errors';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { CategoryPicker } from '../../components/listings/CategoryPicker';
import { ListingImage } from '../../components/listings/ListingImage';
import { ListingStatusBadge } from '../../components/ui/Badge';
import { Button, ButtonLink } from '../../components/ui/Button';
import { InputField, SelectField, TextareaField } from '../../components/ui/Field';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { LISTING_PHOTO_LIMITS, SAUDI_CITIES } from '../../config/app.config';
import { useAuth } from '../../features/auth/context/useAuth';
import { canSell } from '../../features/auth/rbac';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { categoriesService } from '../../services/categories.service';
import { settingsService } from '../../services/settings.service';
import { listingsService } from '../../services/listings.service';
import type { Category, Listing, ListingDraftPayload, ListingPhoto, ListingType } from '../../types';
import { trailOf } from '../../utils/categories';
import { formatNumber, formatPrice, LISTING_TYPE_LABELS } from '../../utils/format';
import { t } from '../../i18n';

type Step = 0 | 1 | 2 | 3;
const STEPS = ['Category', 'Details', 'Photos', 'Preview'];

interface FormState {
  categoryId: string;
  listingType: ListingType;
  title: string;
  description: string;
  price: string;
  negotiable: boolean;
  city: string;
  district: string;
  attributes: Record<string, string>;
}

interface NewPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

const EMPTY_FORM: FormState = { categoryId: '', listingType: 'sale', title: '', description: '', price: '', negotiable: false, city: '', district: '', attributes: {} };

function allowedTypes(category: Category | undefined): ListingType[] {
  return category?.listingTypes.length ? category.listingTypes : ['sale'];
}

function formFromListing(l: Listing): FormState {
  return {
    categoryId: l.categoryId,
    listingType: l.listingType,
    title: l.title,
    description: l.description,
    price: String(l.price),
    negotiable: l.negotiable,
    city: l.city,
    district: l.district,
    attributes: Object.fromEntries(Object.entries(l.attributes).map(([k, v]) => [k, String(v)])),
  };
}

function validateDetails(form: FormState, category: Category | undefined): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = form.title.trim();
  if (title.length < 10) errors.title = t('Use at least 10 characters so buyers know what it is.');
  if (title.length > 90) errors.title = t('Keep the title under 90 characters.');
  const price = Number(form.price);
  if (!form.price || !Number.isFinite(price) || price <= 0) errors.price = t('Enter a price greater than 0.');
  else if (price > 100_000_000) errors.price = t('Check the price; it looks too high.');
  if (!form.city) errors.city = t('Choose a city.');
  if (!form.district.trim()) errors.district = t('Enter the district or area.');
  if (form.description.trim().length < 30) errors.description = t('Describe the item in at least 30 characters.');
  category?.fields.forEach((field) => {
    const value = form.attributes[field.fieldKey]?.trim() ?? '';
    if (field.required && !value)
      errors[`attributes.${field.fieldKey}`] = t('{label} is required.', {
        label: field.label,
      });
    if (value && field.inputType === 'number') {
      const n = Number(value);
      const max = field.fieldKey === 'year' ? Math.min(field.max ?? Infinity, new Date().getFullYear() + 1) : field.max;
      const key = `attributes.${field.fieldKey}`;
      if (!Number.isFinite(n) || n < 0)
        errors[key] = t('{label} must be a positive number.', {
          label: field.label,
        });
      else if (field.min !== undefined && n < field.min)
        errors[key] = t('{label} must be at least {min}.', {
          label: field.label,
          min: field.min,
        });
      else if (max !== undefined && n > max)
        errors[key] = t('{label} must be at most {max}.', {
          label: field.label,
          max,
        });
    }
  });
  return errors;
}

function toPayload(form: FormState, category: Category): ListingDraftPayload {
  const attributes: Record<string, string | number> = {};
  category.fields.forEach((field) => {
    const value = form.attributes[field.fieldKey]?.trim();
    if (value) attributes[field.fieldKey] = field.inputType === 'number' ? Number(value) : value;
  });
  return {
    categoryId: category.id,
    listingType: form.listingType,
    title: form.title.trim(),
    description: form.description.trim(),
    price: Number(form.price),
    negotiable: form.negotiable,
    city: form.city,
    district: form.district.trim(),
    attributes,
  };
}

export function PostAdPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  useDocumentTitle(isEdit ? 'Edit ad' : 'Post an ad');
  const { user } = useAuth();
  const categories = useAsync(() => categoriesService.list(), []);
  const settings = useAsync(() => settingsService.get(), []);
  const existing = useAsync(() => (id ? listingsService.getById(id) : Promise.resolve(null)), [id]);

  if (!canSell(user)) {
    return (
      <div className="card">
        <EmptyState
          title={t('Only seller accounts can post ads')}
          text={t('Your account is set up for buying. To sell, create a seller account; our team approves it before you can post.')}
          action={
            <ButtonLink to="/search" variant="primary">
              {t('Browse ads')}
            </ButtonLink>
          }
        />
      </div>
    );
  }
  if (categories.isLoading || settings.isLoading || (isEdit && existing.isLoading)) return <LoadingState label={t('Loading...')} />;
  if (categories.error || !categories.data) return <ErrorState error={categories.error} onRetry={categories.reload} />;
  if (settings.error || !settings.data) return <ErrorState error={settings.error} onRetry={settings.reload} />;
  if (isEdit && (existing.error || !existing.data)) return <ErrorState error={existing.error} onRetry={existing.reload} title={t('We could not load this ad')} />;
  if (existing.data && !['draft', 'changes_required', 'published', 'pending_review'].includes(existing.data.status)) {
    return (
      <div className="card">
        <EmptyState
          title={t('This ad cannot be edited')}
          text={t('Withdrawn, hidden or rejected ads cannot be changed. You can post a new ad instead.')}
          action={
            <ButtonLink to="/account/listings/new" variant="primary">
              {t('Post a new ad')}
            </ButtonLink>
          }
        />
      </div>
    );
  }

  if (existing.data && !categories.data.some((c) => c.id === existing.data?.categoryId)) {
    return (
      <div className="card">
        <EmptyState
          title={t('This category is no longer available')}
          text={t('Our team has closed the category this ad was in, so it cannot be edited right now. You can post a new ad in another category.')}
          action={
            <ButtonLink to="/account/listings/new" variant="primary">
              {t('Post a new ad')}
            </ButtonLink>
          }
        />
      </div>
    );
  }
  return <PostAdForm key={id ?? 'new'} categories={categories.data} maxPhotos={settings.data.listings.maxPhotos} existing={existing.data ?? null} />;
}

function PostAdForm({ categories, maxPhotos, existing }: { categories: Category[]; maxPhotos: number; existing: Listing | null }) {
  const isEdit = Boolean(existing);
  const navigate = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState<Step>(existing ? 1 : 0);
  const [form, setForm] = useState<FormState>(() => (existing ? formFromListing(existing) : EMPTY_FORM));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<NewPhoto[]>([]);
  // Photos already on the server; changes to them are saved straight away
  const [savedPhotos, setSavedPhotos] = useState<ListingPhoto[]>(existing?.photos ?? []);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [submitting, setSubmitting] = useState<'draft' | 'submit' | null>(null);
  const [result, setResult] = useState<Listing | null>(null);
  const [formError, setFormError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  // Preview URLs are released when the page closes
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl)), []);

  const category = categories.find((c) => c.id === form.categoryId);
  const existingPhotoCount = savedPhotos.length;
  const totalPhotos = existingPhotoCount + photos.length;
  const photosRequired = !category || allowedTypes(category).some((type) => type !== 'service');
  const categoryTrail = trailOf(categories, category)
    .map((c) => c.name)
    .join(' › ');

  const previewListing = useMemo(
    () => ({ photos: photos.map((p, i) => ({ id: p.id, url: p.previewUrl, position: i })), categoryIcon: category?.icon ?? 'tag', title: form.title }),
    [photos, category?.icon, form.title],
  );

  const setField = (key: keyof FormState, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  };

  const setAttribute = (key: string, value: string) => {
    setForm((f) => ({ ...f, attributes: { ...f.attributes, [key]: value } }));
    setErrors((e) => ({
      ...e,
      [`attributes.${key}`]: '',
    }));
  };

  const chooseCategory = (c: Category) => {
    setForm((f) => ({ ...EMPTY_FORM, ...f, categoryId: c.id, listingType: allowedTypes(c)[0], attributes: f.categoryId === c.id ? f.attributes : {} }));
    setStep(1);
  };

  const goToPhotos = () => {
    const next = validateDetails(form, category);
    setErrors(next);
    if (Object.keys(next).length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setStep(2);
  };

  const goToPreview = () => {
    if (photosRequired && totalPhotos === 0) {
      setPhotoError(t('Add at least one photo. Ads with photos get far more replies.'));
      return;
    }
    setStep(3);
  };

  const addFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    const problems: string[] = [];
    const accepted: NewPhoto[] = [];
    let slots = maxPhotos - totalPhotos;
    files.forEach((file) => {
      if (!(LISTING_PHOTO_LIMITS.acceptedTypes as readonly string[]).includes(file.type))
        problems.push(
          t('{name}: use JPG, PNG or WebP.', {
            name: file.name,
          }),
        );
      else if (file.size > LISTING_PHOTO_LIMITS.maxSizeBytes)
        problems.push(
          t('{name}: larger than {maxSizeBytes} MB.', {
            name: file.name,
            maxSizeBytes: LISTING_PHOTO_LIMITS.maxSizeBytes / 1024 / 1024,
          }),
        );
      else if (slots <= 0)
        problems.push(
          t('Only {maxPhotos} photos are allowed.', {
            maxPhotos,
          }),
        );
      else {
        accepted.push({ id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`, file, previewUrl: URL.createObjectURL(file) });
        slots -= 1;
      }
    });
    setPhotos((p) => [...p, ...accepted]);
    setPhotoError([...new Set(problems)].join(' '));
  };

  const changeSavedPhotos = async (request: () => Promise<Listing>) => {
    setPhotoBusy(true);
    setPhotoError('');
    try {
      setSavedPhotos((await request()).photos);
    } catch (error) {
      setPhotoError(getErrorMessage(error));
    } finally {
      setPhotoBusy(false);
    }
  };

  const deleteSavedPhoto = (photoId: string) => existing && changeSavedPhotos(() => listingsService.deletePhoto(existing.id, photoId));

  const makeCover = (photoId: string) => existing && changeSavedPhotos(() => listingsService.reorderPhotos(existing.id, [photoId, ...savedPhotos.map((p) => p.id).filter((id) => id !== photoId)]));

  const removePhoto = (photoId: string) => {
    setPhotos((list) => {
      const target = list.find((p) => p.id === photoId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return list.filter((p) => p.id !== photoId);
    });
  };

  const save = async (mode: 'draft' | 'submit') => {
    if (!category) return;
    setSubmitting(mode);
    setFormError('');
    try {
      const payload = toPayload(form, category);
      let listing = existing ? await listingsService.update(existing.id, payload) : await listingsService.createDraft(payload);
      if (photos.length)
        await listingsService.uploadPhotos(
          listing.id,
          photos.map((p) => p.file),
        );
      if (mode === 'submit' && (listing.status === 'draft' || listing.status === 'changes_required')) {
        listing = await listingsService.submit(listing.id);
      }
      setResult(listing);
      toast.show({ title: mode === 'draft' ? t('Draft saved') : t('Ad sent for review') });
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fieldErrors).length) {
        setErrors(error.fieldErrors);
        setStep(1);
      }
      setFormError(getErrorMessage(error));
    } finally {
      setSubmitting(null);
    }
  };

  if (result) {
    const inReview = result.status === 'pending_review';
    return (
      <div className="card post-result">
        <EmptyState
          icon={inReview ? <Clock size={26} /> : <CheckCircle2 size={26} />}
          title={inReview ? t('Your ad is in review') : t('Draft saved')}
          text={
            inReview
              ? t('Our team checks every ad before it goes live. You will get a notification as soon as it is approved or if anything needs changing.')
              : t('You can finish and submit it any time from My ads.')
          }
          action={
            <div className="post-result__actions">
              <ButtonLink to="/account/listings" variant="primary">
                {t('Go to my ads')}
              </ButtonLink>
              {!isEdit && (
                <Button
                  onClick={() => {
                    setResult(null);
                    setForm(EMPTY_FORM);
                    setPhotos([]);
                    setStep(0);
                  }}
                >
                  {t('Post another ad')}
                </Button>
              )}
            </div>
          }
        />
      </div>
    );
  }

  const typeOptions = allowedTypes(category);

  return (
    <>
      <PageHeader
        title={isEdit ? t('Edit ad') : t('Post an ad')}
        subtitle={
          isEdit && existing ? (
            <>
              {t('Current status:')} <ListingStatusBadge status={existing.status} />
              {existing.status === 'published' && t(' Changing a live ad sends it back for review.')}
            </>
          ) : (
            t('Always free to post, with no commission when it sells. Every ad is reviewed before it goes live.')
          )
        }
      />

      <ol className="stepper" aria-label={t('Progress')}>
        {STEPS.map((label, index) => (
          <li key={label} className={`stepper__item${index === step ? ' is-current' : ''}${index < step ? ' is-done' : ''}`} aria-current={index === step ? 'step' : undefined}>
            <span className="stepper__dot">{index < step ? <CheckCircle2 size={16} /> : index + 1}</span>
            <span className="stepper__label">{t(label)}</span>
          </li>
        ))}
      </ol>

      {existing?.moderationNote && existing.status === 'changes_required' && (
        <div className="alert alert--warning" style={{ marginBottom: 'var(--space-5)' }}>
          <strong>{t('Moderator note:')}</strong>&nbsp;{existing.moderationNote}
        </div>
      )}
      {formError && (
        <div className="alert alert--danger" role="alert" style={{ marginBottom: 'var(--space-5)' }}>
          {formError}
        </div>
      )}

      {step === 0 && (
        <section className="card">
          <h2 className="card-title">{t('What are you posting?')}</h2>
          <p className="card-subtitle">{t('Choose the category, then the most specific subcategory. It decides which details buyers can filter by.')}</p>
          <CategoryPicker categories={categories} value={form.categoryId} onSelect={chooseCategory} />
        </section>
      )}

      {step === 1 && category && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">{t('Ad details')}</h2>
              <p className="card-subtitle">
                {t('Category:')} <strong>{categoryTrail}</strong>
                {!isEdit && (
                  <button type="button" className="link link--button" onClick={() => setStep(0)} style={{ marginInlineStart: 8 }}>
                    {t('Change')}
                  </button>
                )}
              </p>
            </div>
          </div>
          <div className="form-grid">
            {typeOptions.length > 1 && (
              <div className="field form-grid__full">
                <span className="field__label">{t('Ad type')}</span>
                <div className="segmented" role="radiogroup" aria-label={t('Ad type')}>
                  {typeOptions.map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={form.listingType === t}
                      aria-pressed={form.listingType === t}
                      className="segmented__item"
                      onClick={() => setField('listingType', t)}
                    >
                      {LISTING_TYPE_LABELS[t]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <InputField
              wrapperClassName="form-grid__full"
              label={t('Title')}
              required
              value={form.title}
              onChange={(e) => setField('title', e.target.value)}
              error={errors.title}
              maxLength={90}
              hint={t('{count}/90 - include brand, model and key detail', {
                count: form.title.trim().length,
              })}
              placeholder={category.slug === 'cars' ? t('e.g. Toyota Camry GLE 2022, single owner') : t('A short, clear title')}
            />
            <InputField
              label={form.listingType === 'rent' ? t('Rent per year (SAR)') : form.listingType === 'service' ? t('Price or starting price (SAR)') : t('Price (SAR)')}
              required
              type="number"
              inputMode="numeric"
              min={1}
              value={form.price}
              onChange={(e) => setField('price', e.target.value)}
              error={errors.price}
            />
            <label className="checkbox post-ad__negotiable">
              <input type="checkbox" checked={form.negotiable} onChange={(e) => setForm((f) => ({ ...f, negotiable: e.target.checked }))} />
              {t('Price is negotiable (buyers can send you offers)')}
            </label>
            <SelectField
              label={t('City')}
              required
              value={form.city}
              onChange={(city) => setField('city', city)}
              placeholder={t('Choose city')}
              options={SAUDI_CITIES.map((c) => ({ value: c, label: t(c) }))}
              error={errors.city}
            />
            <InputField
              label={t('District / area')}
              required
              value={form.district}
              onChange={(e) => setField('district', e.target.value)}
              error={errors.district}
              maxLength={60}
              icon={<MapPin size={16} />}
            />
            {category.fields.map((field) =>
              field.inputType === 'select' ? (
                <SelectField
                  key={field.fieldKey}
                  label={field.label}
                  required={field.required}
                  value={form.attributes[field.fieldKey] ?? ''}
                  onChange={(next) => setAttribute(field.fieldKey, next)}
                  placeholder={t('Choose {value}', {
                    value: field.label.toLowerCase(),
                  })}
                  options={(field.options ?? []).map((o) => ({ value: o, label: t(o) }))}
                  error={errors[`attributes.${field.fieldKey}`]}
                />
              ) : (
                <InputField
                  key={field.fieldKey}
                  label={field.unit ? `${field.label} (${field.unit})` : field.label}
                  required={field.required}
                  type={field.inputType === 'number' ? 'number' : 'text'}
                  inputMode={field.inputType === 'number' ? 'numeric' : undefined}
                  min={field.inputType === 'number' ? (field.min ?? 0) : undefined}
                  max={field.inputType === 'number' ? field.max : undefined}
                  value={form.attributes[field.fieldKey] ?? ''}
                  onChange={(e) => setAttribute(field.fieldKey, e.target.value)}
                  error={errors[`attributes.${field.fieldKey}`]}
                  maxLength={80}
                />
              ),
            )}
            <TextareaField
              wrapperClassName="form-grid__full"
              label={t('Description')}
              required
              rows={6}
              value={form.description}
              onChange={(e) => setField('description', e.target.value)}
              error={errors.description}
              maxLength={4000}
              hint={t('Condition, history, what is included and how to view it. Do not add phone numbers; buyers message you here.')}
            />
          </div>
          <div className="wizard-actions">
            {!isEdit ? (
              <Button icon={<ArrowLeft size={16} />} onClick={() => setStep(0)}>
                {t('Back')}
              </Button>
            ) : (
              <span />
            )}
            <Button variant="primary" onClick={goToPhotos}>
              {t('Continue')} <ArrowRight size={16} />
            </Button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="card">
          <h2 className="card-title">{t('Photos')}</h2>
          <p className="card-subtitle">
            {t('Up to')} {maxPhotos} {t('photos, JPG, PNG or WebP, max')} {LISTING_PHOTO_LIMITS.maxSizeBytes / 1024 / 1024} {t('MB each. The first photo is the cover.')}
          </p>
          <div className="photo-grid">
            {savedPhotos.map((p, index) => (
              <div key={p.id} className="photo-grid__item">
                <img
                  src={p.url}
                  alt={t('Photo {index}', {
                    index: index + 1,
                  })}
                />
                {index === 0 ? (
                  <span className="photo-grid__tag">{t('Cover')}</span>
                ) : (
                  <button type="button" className="photo-grid__cover" onClick={() => void makeCover(p.id)} disabled={photoBusy}>
                    <Star size={13} /> {t('Make cover')}
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn icon-btn--sm photo-grid__remove"
                  onClick={() => void deleteSavedPhoto(p.id)}
                  disabled={photoBusy}
                  aria-label={t('Delete photo {index}', {
                    index: index + 1,
                  })}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {photos.map((p, index) => (
              <div key={p.id} className="photo-grid__item">
                <img
                  src={p.previewUrl}
                  alt={t('New photo {index}', {
                    index: index + 1,
                  })}
                />
                {existingPhotoCount === 0 && index === 0 && <span className="photo-grid__tag">{t('Cover')}</span>}
                <button
                  type="button"
                  className="icon-btn icon-btn--sm photo-grid__remove"
                  onClick={() => removePhoto(p.id)}
                  aria-label={t('Remove photo {index}', {
                    index: index + 1,
                  })}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {totalPhotos < maxPhotos && (
              <button type="button" className="photo-grid__add" onClick={() => fileInput.current?.click()}>
                <ImagePlus size={26} />
                <span>{t('Add photos')}</span>
                <span className="text-muted tabular">
                  {totalPhotos}/{maxPhotos}
                </span>
              </button>
            )}
          </div>
          <input ref={fileInput} type="file" accept={LISTING_PHOTO_LIMITS.acceptedTypes.join(',')} multiple hidden onChange={addFiles} />
          {photoError && (
            <p className="field__error" role="alert" style={{ marginTop: 'var(--space-3)' }}>
              {photoError}
            </p>
          )}
          <div className="wizard-actions">
            <Button icon={<ArrowLeft size={16} />} onClick={() => setStep(1)}>
              {t('Back')}
            </Button>
            <Button variant="primary" onClick={goToPreview}>
              {t('Preview')} <ArrowRight size={16} />
            </Button>
          </div>
        </section>
      )}

      {step === 3 && category && (
        <section className="card">
          <h2 className="card-title">{t('Preview')}</h2>
          <p className="card-subtitle">{t('This is how buyers will see your ad once it is approved.')}</p>
          <div className="ad-preview">
            <div className="ad-preview__media">
              <ListingImage listing={savedPhotos.length ? { ...previewListing, photos: savedPhotos } : previewListing} iconSize={72} />
            </div>
            <div className="ad-preview__body">
              <span className="badge badge--primary">
                {category.name} - {LISTING_TYPE_LABELS[form.listingType]}
              </span>
              <h3 className="detail__title">{form.title}</h3>
              <p className="detail__price tabular">
                {formatPrice(Number(form.price), form.listingType)}
                {form.negotiable && <span className="negotiable-tag">{t('Negotiable')}</span>}
              </p>
              <p className="text-muted">
                <MapPin size={14} /> {form.district}, {form.city}
              </p>
              <dl className="spec-grid spec-grid--compact">
                {category.fields.map((f) =>
                  form.attributes[f.fieldKey] ? (
                    <div key={f.fieldKey}>
                      <dt>{f.label}</dt>
                      <dd>
                        {f.inputType === 'number' && f.fieldKey !== 'year' ? formatNumber(Number(form.attributes[f.fieldKey])) : t(form.attributes[f.fieldKey])}
                        {f.unit ? ` ${f.unit}` : ''}
                      </dd>
                    </div>
                  ) : null,
                )}
              </dl>
              <p className="detail__description">{form.description}</p>
            </div>
          </div>
          <div className="wizard-actions">
            <Button icon={<ArrowLeft size={16} />} onClick={() => setStep(2)} disabled={Boolean(submitting)}>
              {t('Back')}
            </Button>
            <div className="wizard-actions__group">
              {(!existing || existing.status === 'draft') && (
                <Button onClick={() => save('draft')} isLoading={submitting === 'draft'} disabled={Boolean(submitting)}>
                  {t('Save as draft')}
                </Button>
              )}
              <Button variant="primary" icon={<Send size={16} />} onClick={() => save('submit')} isLoading={submitting === 'submit'} disabled={Boolean(submitting)}>
                {existing?.status === 'pending_review' ? t('Save changes') : t('Submit for review')}
              </Button>
            </div>
          </div>
        </section>
      )}

      {step > 0 && !isEdit && (
        <p className="text-muted" style={{ marginTop: 'var(--space-4)', fontSize: 'var(--text-sm)' }}>
          {t('Leaving this page discards unsaved changes.')}
          <button type="button" className="link link--button" style={{ marginInlineStart: 6 }} onClick={() => navigate('/account/listings')}>
            {t('Cancel')}
          </button>
        </p>
      )}
    </>
  );
}
