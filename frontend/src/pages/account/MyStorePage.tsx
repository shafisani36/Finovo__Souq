import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { BadgeCheck, Camera, Clock, ExternalLink, FileCheck2, MapPin, ShieldAlert, Store as StoreIcon } from 'lucide-react';
import { ApiError, getErrorMessage } from '../../api/errors';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { Avatar } from '../../components/ui/Avatar';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button, ButtonLink } from '../../components/ui/Button';
import { InputField, SelectField, TextareaField } from '../../components/ui/Field';
import { Panel } from '../../components/ui/Panel';
import { ErrorState, LoadingState } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { SAUDI_CITIES } from '../../config/app.config';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { storesService } from '../../services/stores.service';
import type { Store, StorePayload } from '../../types';
import { t } from '../../i18n';

type Errors = Partial<Record<keyof StorePayload | 'logo', string>>;

const toForm = (store: Store | null): StorePayload => ({
  name: store?.name ?? '',
  description: store?.description ?? '',
  city: store?.city ?? '',
  commercialRegistration: store?.commercialRegistration ?? '',
});

const STATUS_BADGE: Record<Store['status'], { label: string; tone: BadgeTone }> = {
  pending: { label: t('Waiting for check'), tone: 'warning' },
  verified: { label: t('Verified business'), tone: 'success' },
  rejected: { label: t('Sent back'), tone: 'danger' },
  suspended: { label: t('Suspended'), tone: 'danger' },
};

const STEPS = [
  { icon: StoreIcon, title: t('Add your details'), text: t('Business name, city and a short description.') },
  { icon: FileCheck2, title: t('We check your CR'), text: t('Usually within one working day. The number is never shown to buyers.') },
  { icon: BadgeCheck, title: t('Get the badge'), text: t('A Verified business badge on every ad and your own store page.') },
];

/** Status banner for a store that is not verified: what the seller should expect or do next */
function StoreStatusNote({ store }: { store: Store }) {
  if (store.status === 'pending') {
    return (
      <div className="alert alert--warning" role="status">
        <Clock size={18} />
        <span>{t('Our team is checking your commercial registration. This usually takes one working day. Your store page goes live once it is verified.')}</span>
      </div>
    );
  }
  return (
    <div className="alert alert--danger" role="status">
      <ShieldAlert size={18} />
      <span>
        {store.status === 'rejected' ? t('Your store was not verified. ') : t('Your store is suspended. ')}
        {store.reviewNote && <strong>{store.reviewNote} </strong>}
        {store.status === 'rejected' ? t('Fix the details below and save to send it again.') : t('Contact us to restore it.')}
      </span>
    </div>
  );
}

/** Sellers open a business page here; it shows after our team checks the commercial registration */
export function MyStorePage() {
  useDocumentTitle(t('My store'));
  const toast = useToast();
  const store = useAsync(() => storesService.mine(), []);
  const [form, setForm] = useState<StorePayload | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const logoInput = useRef<HTMLInputElement>(null);

  if (store.isLoading) return <LoadingState label={t('Loading your store...')} />;
  if (store.error) return <ErrorState error={store.error} onRetry={store.reload} />;

  const current = store.data ?? null;
  const values = form ?? toForm(current);
  const locked = current?.status === 'suspended';
  const set = (patch: Partial<StorePayload>) => {
    setForm({ ...values, ...patch });
    setErrors({});
  };

  const validate = () => {
    const next: Errors = {};
    if (values.name.trim().length < 2) next.name = t('Enter your business name.');
    if (!/^\d{10}$/.test(values.commercialRegistration.replace(/\s/g, ''))) next.commercialRegistration = t('Enter the 10-digit commercial registration number.');
    if (values.description.length > 1000) next.description = t('Keep the description under 1,000 characters.');
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    setSaving(true);
    const payload = {
      ...values,
      name: values.name.trim(),
      description: values.description.trim(),
      city: values.city || null,
      commercialRegistration: values.commercialRegistration.replace(/\s/g, ''),
    };
    try {
      const saved = current ? await storesService.update(payload) : await storesService.create(payload);
      store.setData(() => saved);
      setForm(null);
      toast.show({ title: current ? t('Store saved') : t('Store sent for verification'), message: saved.status === 'pending' ? t('Our team will check your details soon.') : undefined });
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fieldErrors).length) setErrors(error.fieldErrors);
      else toast.show({ title: t('Could not save store'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const changeLogo = async (action: () => Promise<Store>, done: string) => {
    setLogoBusy(true);
    try {
      const updated = await action();
      store.setData(() => updated);
      toast.show({ title: done });
    } catch (error) {
      toast.show({ title: t('Could not update logo'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setLogoBusy(false);
    }
  };

  const pickLogo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void changeLogo(() => storesService.uploadLogo(file), 'Logo updated');
  };

  return (
    <>
      <PageHeader title={t('My store')} subtitle={t('A business page for shops, showrooms and agencies, with a Verified business badge on every ad.')} />
      <div className="page-stack">
        {current ? (
          <section className="panel profile-hero">
            <div className="avatar-edit">
              <Avatar name={current.name} src={current.logoUrl} size="xl" />
              <button type="button" className="avatar-edit__button" onClick={() => logoInput.current?.click()} disabled={logoBusy || locked} aria-label={t('Change logo')}>
                {logoBusy ? <span className="btn__spinner" /> : <Camera size={15} />}
              </button>
              <input ref={logoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pickLogo} />
            </div>
            <div className="profile-hero__text">
              <h2>
                <bdi>{current.name}</bdi>
              </h2>
              <p className="profile-hero__role">
                <Badge tone={STATUS_BADGE[current.status].tone} icon={current.status === 'verified' ? <BadgeCheck size={12} /> : undefined}>
                  {STATUS_BADGE[current.status].label}
                </Badge>
              </p>
              <p className="profile-hero__meta">
                <span>
                  <MapPin size={14} aria-hidden="true" />
                  {current.city ? t(current.city) : t('City not set')}
                </span>
                <span>{t('Logo: square image, JPG, PNG or WebP, up to 5 MB.')}</span>
              </p>
            </div>
            <div className="profile-hero__actions">
              {current.logoUrl && (
                <Button size="sm" variant="ghost" onClick={() => void changeLogo(() => storesService.removeLogo(), 'Logo removed')} disabled={logoBusy || locked}>
                  {t('Remove logo')}
                </Button>
              )}
              {current.status === 'verified' && (
                <ButtonLink size="sm" to={`/stores/${current.slug}`} icon={<ExternalLink size={14} />}>
                  {t('View store')}
                </ButtonLink>
              )}
            </div>
          </section>
        ) : (
          <section className="panel store-intro">
            <p className="store-intro__lead">
              {t(
                'Personal sellers do not need a store: posting ads is always free. Open one if you sell as a registered business. We check your commercial registration (CR) before the page goes live; the number is never shown to buyers.',
              )}
            </p>
            <ol className="store-steps">
              {STEPS.map((step, i) => (
                <li key={step.title}>
                  <span className="store-steps__icon" aria-hidden="true">
                    <step.icon size={18} />
                  </span>
                  <span className="store-steps__num">{i + 1}</span>
                  <strong>{step.title}</strong>
                  <span>{step.text}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {current && current.status !== 'verified' && <StoreStatusNote store={current} />}

        <form onSubmit={save} noValidate>
          <Panel
            title={t('Business details')}
            subtitle={t('Shown on your store page. A new name or CR number sends the store for checking again.')}
            actions={
              <Button type="submit" size="sm" variant="primary" isLoading={saving} disabled={locked || (Boolean(current) && !form)}>
                {current ? t('Save changes') : t('Send for verification')}
              </Button>
            }
          >
            <div className="form-grid">
              <InputField label={t('Business name')} value={values.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} maxLength={60} required disabled={locked} />
              <InputField
                label={t('Commercial registration number')}
                inputMode="numeric"
                value={values.commercialRegistration}
                onChange={(e) => set({ commercialRegistration: e.target.value.replace(/[^\d\s]/g, '') })}
                error={errors.commercialRegistration}
                hint={t('10 digits, as on your CR certificate. Changing it sends your store for checking again.')}
                maxLength={12}
                required
                disabled={locked}
              />
              <SelectField
                label={t('City')}
                value={values.city ?? ''}
                onChange={(city) => set({ city })}
                placeholder={t('Choose city')}
                options={SAUDI_CITIES.map((c) => ({ value: c, label: t(c) }))}
                disabled={locked}
              />
              <TextareaField
                label={t('About your business')}
                value={values.description}
                onChange={(e) => set({ description: e.target.value })}
                error={errors.description}
                maxLength={1000}
                rows={5}
                hint={t('What you sell, opening hours, warranty or delivery you offer.')}
                disabled={locked}
                wrapperClassName="form-grid__full"
              />
            </div>
          </Panel>
        </form>
      </div>
    </>
  );
}
