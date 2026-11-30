import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { BadgeCheck, CalendarDays, Camera, MapPin, Pencil, Save, Trash2, Undo2, X } from 'lucide-react';
import { ApiError, getErrorMessage } from '../../api/errors';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { InputField, SelectField, TextareaField } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { Panel } from '../../components/ui/Panel';
import { useToast } from '../../components/ui/toast-context';
import { SAUDI_CITIES } from '../../config/app.config';
import { useAuth } from '../../features/auth/context/useAuth';
import { normalizeSaudiPhone } from '../../features/auth/validation';
import { ROLE_LABELS } from '../../features/auth/rbac';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { authService } from '../../services/auth.service';
import type { User } from '../../types';
import { formatDate } from '../../utils/format';
import { t } from '../../i18n';

export function ProfilePage() {
  useDocumentTitle(t('Profile'));
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarInput = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ name: user?.name ?? '', phone: user?.phone ?? '', city: user?.city ?? '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  if (!user) return null;

  const dirty = form.name !== user.name || form.phone !== (user.phone ?? '') || form.city !== (user.city ?? '');

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (form.name.trim().length < 2) next.name = t('Enter your full name.');
    if (form.phone.trim() && !normalizeSaudiPhone(form.phone)) next.phone = t('Enter a Saudi mobile number, e.g. 05XXXXXXXX.');
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const updated = await authService.updateMe({ name: form.name.trim(), phone: normalizeSaudiPhone(form.phone), city: form.city || null });
      setUser(updated);
      setEditing(false);
      toast.show({ title: t('Profile updated') });
    } catch (error) {
      if (error instanceof ApiError) setErrors(error.fieldErrors);
      toast.show({ title: t('Could not save profile'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const changeAvatar = async (request: () => Promise<User>, done: string) => {
    setAvatarBusy(true);
    try {
      setUser(await request());
      toast.show({ title: done });
    } catch (error) {
      toast.show({ title: t('Could not update photo'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const pickAvatar = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      toast.show({ title: t('Choose a JPG, PNG or WebP photo up to 5 MB'), tone: 'error' });
      return;
    }
    void changeAvatar(() => authService.uploadAvatar(file), 'Profile photo updated');
  };

  const changeDeletion = async (request: () => Promise<void>, done: { title: string; message?: string }, failed: string) => {
    setDeleting(true);
    try {
      await request();
      setUser(await authService.getProfile());
      toast.show(done);
      setDeleteOpen(false);
    } catch (error) {
      toast.show({ title: failed, message: getErrorMessage(error), tone: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  const requestDeletion = () =>
    changeDeletion(
      () => authService.requestDeletion(deleteReason.trim()),
      { title: t('Request received'), message: t('Our team will delete your account within 30 days. You can cancel until then.') },
      'Could not send request',
    );

  const startEditing = () => {
    setForm({ name: user.name, phone: user.phone ?? '', city: user.city ?? '' });
    setErrors({});
    setEditing(true);
  };

  const accountLabel = user.role === 'admin' ? ROLE_LABELS.admin : user.accountType === 'seller' ? t('Seller account') : t('Buyer account');

  const cancelDeletion = () => changeDeletion(() => authService.cancelDeletion(), { title: t('Deletion request cancelled') }, 'Could not cancel the request');

  return (
    <>
      <PageHeader title={t('My profile')} subtitle={t('Your public name and city are shown on your ads.')} />
      <div className="page-stack profile">
        <section className="panel profile-hero">
          <div className="avatar-edit">
            <Avatar name={user.name} src={user.avatarUrl} size="xl" />
            <button type="button" className="avatar-edit__button" onClick={() => avatarInput.current?.click()} disabled={avatarBusy} aria-label={t('Change profile photo')}>
              {avatarBusy ? <span className="btn__spinner" /> : <Camera size={15} />}
            </button>
            <input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pickAvatar} />
          </div>
          <div className="profile-hero__text">
            <h2>
              <bdi>{user.name}</bdi>
            </h2>
            <p className="profile-hero__role">
              <Badge tone="primary">{accountLabel}</Badge>
              {user.status === 'pending' && <Badge tone="warning">{t('Waiting for approval')}</Badge>}
            </p>
            <p className="profile-hero__meta">
              <span>
                <MapPin size={14} aria-hidden="true" />
                {user.city ? t(user.city) : t('City not set')}
              </span>
              <span>
                <CalendarDays size={14} aria-hidden="true" />
                {t('Member since')} {formatDate(user.createdAt)}
              </span>
            </p>
          </div>
          <div className="profile-hero__actions">
            {user.avatarUrl && (
              <Button size="sm" variant="ghost" disabled={avatarBusy} onClick={() => void changeAvatar(() => authService.removeAvatar(), 'Profile photo removed')}>
                {t('Remove photo')}
              </Button>
            )}
            <Button size="sm" icon={<Camera size={15} />} disabled={avatarBusy} onClick={() => avatarInput.current?.click()}>
              {user.avatarUrl ? t('Change photo') : t('Add a photo')}
            </Button>
          </div>
        </section>

        <form onSubmit={save} noValidate>
          <Panel
            title={t('Personal information')}
            subtitle={t('Update how your name and location appear to others.')}
            actions={
              editing ? (
                <>
                  <Button size="sm" icon={<X size={15} />} onClick={() => setEditing(false)} disabled={saving}>
                    {t('Cancel')}
                  </Button>
                  <Button size="sm" type="submit" variant="primary" icon={<Save size={15} />} isLoading={saving} disabled={!dirty}>
                    {t('Save changes')}
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="primary" icon={<Pencil size={14} />} onClick={startEditing}>
                  {t('Edit')}
                </Button>
              )
            }
          >
            {editing ? (
              <div className="form-grid">
                <InputField label={t('Full name')} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name} maxLength={80} autoFocus />
                <InputField
                  label={t('Phone number')}
                  type="tel"
                  inputMode="tel"
                  placeholder="05XXXXXXXX"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  error={errors.phone}
                />
                <SelectField
                  label={t('City')}
                  value={form.city}
                  onChange={(city) => setForm({ ...form, city })}
                  placeholder={t('Choose city')}
                  options={SAUDI_CITIES.map((c) => ({ value: c, label: t(c) }))}
                />
              </div>
            ) : (
              <dl className="info-grid">
                <div>
                  <dt>{t('Full name')}</dt>
                  <dd>
                    <bdi>{user.name}</bdi>
                  </dd>
                </div>
                <div>
                  <dt>{t('Phone number')}</dt>
                  <dd className={user.phone ? 'tabular' : 'is-empty'} dir={user.phone ? 'ltr' : undefined}>
                    {user.phone ?? t('Not added')}
                  </dd>
                </div>
                <div>
                  <dt>{t('City')}</dt>
                  <dd className={user.city ? undefined : 'is-empty'}>{user.city ? t(user.city) : t('Not set')}</dd>
                </div>
              </dl>
            )}
          </Panel>
        </form>

        <Panel title={t('Sign-in and account')} subtitle={t('You sign in with this email, so it cannot be changed here.')}>
          <dl className="info-grid">
            <div>
              <dt>{t('Email')}</dt>
              <dd>
                {user.email}
                {user.isEmailVerified && (
                  <Badge tone="success" icon={<BadgeCheck size={12} />}>
                    {t('Verified')}
                  </Badge>
                )}
              </dd>
            </div>
            <div>
              <dt>{t('Account type')}</dt>
              <dd>{accountLabel}</dd>
            </div>
            <div>
              <dt>{t('Member since')}</dt>
              <dd>{formatDate(user.createdAt)}</dd>
            </div>
          </dl>
        </Panel>

        {user.role !== 'admin' && (
          <Panel title={t('Delete account')} className="panel--danger">
            {user.deletionRequestedAt ? (
              <div className="setting-row setting-row--bare">
                <div className="setting-row__text">
                  <h3>{t('Deletion requested')}</h3>
                  <p>
                    {t('You asked on')} {formatDate(user.deletionRequestedAt)} {t('for your account to be deleted. Our team will process it within 30 days; you can cancel until then.')}
                  </p>
                </div>
                <div className="setting-row__control">
                  <Button icon={<Undo2 size={16} />} isLoading={deleting} onClick={() => void cancelDeletion()}>
                    {t('Cancel request')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="setting-row setting-row--bare">
                <div className="setting-row__text">
                  <h3>{t('Delete my account')}</h3>
                  <p>{t('Send a request to delete your account and ads. This cannot be undone once processed.')}</p>
                </div>
                <div className="setting-row__control">
                  <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => setDeleteOpen(true)}>
                    {t('Request deletion')}
                  </Button>
                </div>
              </div>
            )}
          </Panel>
        )}
      </div>

      <Modal
        open={deleteOpen}
        title={t('Request account deletion?')}
        description={t('Your ads will be removed and you will lose your messages and saved items.')}
        onClose={() => setDeleteOpen(false)}
        footer={
          <>
            <Button onClick={() => setDeleteOpen(false)}>{t('Cancel')}</Button>
            <Button variant="danger" isLoading={deleting} onClick={() => void requestDeletion()}>
              {t('Send request')}
            </Button>
          </>
        }
      >
        <TextareaField label={t('Reason (optional)')} value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} maxLength={500} />
      </Modal>
    </>
  );
}
