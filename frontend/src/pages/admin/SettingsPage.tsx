import { useState, type ReactNode } from 'react';
import { AtSign, Eye, ExternalLink, FileText, LayoutList, Megaphone, Pencil, Save, Sparkles, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiError, getErrorMessage } from '../../api/errors';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { Button } from '../../components/ui/Button';
import { InputField, TextareaField } from '../../components/ui/Field';
import { Select } from '../../components/ui/Select';
import { RichText } from '../../components/ui/RichText';
import { Switch } from '../../components/ui/Switch';
import { ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { settingsService } from '../../services/settings.service';
import type { AdminSettings, LegalPageSlug, SocialNetwork } from '../../types';
import { formatDate } from '../../utils/format';
import { t, tn } from '../../i18n';

type Tab = 'general' | 'announcement' | 'ads' | 'promotions' | 'pages';
type Errors = Record<string, string>;

const TABS: { value: Tab; label: string; icon: LucideIcon }[] = [
  { value: 'general', label: t('Contact & social'), icon: AtSign },
  { value: 'announcement', label: t('Announcement'), icon: Megaphone },
  { value: 'ads', label: t('Ads'), icon: LayoutList },
  { value: 'promotions', label: t('Paid promotion'), icon: Sparkles },
  { value: 'pages', label: t('Pages'), icon: FileText },
];

const SOCIAL: { key: SocialNetwork; label: string; placeholder: string }[] = [
  { key: 'x', label: t('X (Twitter)'), placeholder: 'https://x.com/finovosouq' },
  { key: 'instagram', label: t('Instagram'), placeholder: 'https://instagram.com/finovosouq' },
  { key: 'facebook', label: t('Facebook'), placeholder: 'https://facebook.com/finovosouq' },
  { key: 'tiktok', label: t('TikTok'), placeholder: 'https://tiktok.com/@finovosouq' },
  { key: 'youtube', label: t('YouTube'), placeholder: 'https://youtube.com/@finovosouq' },
];

const PROMOTION_DAYS = [3, 7, 14, 30];

const PAGES: { value: LegalPageSlug; label: string }[] = [
  { value: 'help', label: t('Help centre') },
  { value: 'safety', label: t('Safety tips') },
  { value: 'terms', label: t('Terms of use') },
  { value: 'privacy', label: t('Privacy policy') },
];

const toErrors = (error: unknown): Errors => (error instanceof ApiError && Object.keys(error.fieldErrors).length ? error.fieldErrors : { form: getErrorMessage(error) });

/** One setting: what it is on the left, the control on the right (below it on small screens) */
function SettingRow({ title, text, children, wide = false }: { title: string; text?: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`setting-row${wide ? ' setting-row--wide' : ''}`}>
      <div className="setting-row__text">
        <h3>{title}</h3>
        {text && <p>{text}</p>}
      </div>
      <div className="setting-row__control">{children}</div>
    </div>
  );
}

function Section({ title, text, children, onSave, saving, errors }: { title: string; text: string; children: ReactNode; onSave: () => void; saving: boolean; errors: Errors }) {
  return (
    <section className="settings-section" role="tabpanel">
      <div className="settings-section__head">
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      {errors.form && (
        <div className="alert alert--danger" role="alert">
          {errors.form}
        </div>
      )}
      {children}
      <div className="settings-section__actions">
        <Button variant="primary" icon={<Save size={16} />} isLoading={saving} onClick={onSave}>
          {t('Save changes')}
        </Button>
      </div>
    </section>
  );
}

/** The editable copy of the settings; reset from the server each time the page opens */
function SettingsForm({ initial }: { initial: AdminSettings }) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('general');
  const [contact, setContact] = useState(initial.contact);
  const [social, setSocial] = useState(initial.social);
  const [announcement, setAnnouncement] = useState(initial.announcement);
  const [maxPhotos, setMaxPhotos] = useState(String(initial.listings.maxPhotos));
  const [expiryDays, setExpiryDays] = useState(String(initial.listings.expiryDays ?? 30));
  const [promotionsOn, setPromotionsOn] = useState(initial.promotions.enabled);
  // One row per package length; an empty price means the package is not offered
  const [prices, setPrices] = useState<Record<number, string>>(() =>
    Object.fromEntries(PROMOTION_DAYS.map((days) => [days, String(initial.promotions.packages.find((p) => p.days === days)?.price ?? '')])),
  );
  const [pages, setPages] = useState(initial.pages);
  const [pageSlug, setPageSlug] = useState<LegalPageSlug>('help');
  const [previewing, setPreviewing] = useState(false);
  const [pageLanguage, setPageLanguage] = useState<'en' | 'ar'>('en');
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const page = pages[pageSlug];

  const save = async (request: () => Promise<void>, message: string) => {
    setSaving(true);
    setErrors({});
    try {
      await request();
      toast.show({ title: t(message) });
    } catch (error) {
      setErrors(toErrors(error));
    } finally {
      setSaving(false);
    }
  };

  const savePage = () =>
    save(async () => {
      const saved = await settingsService.adminSavePage(pageSlug, { title: page.title, body: page.body, titleAr: page.titleAr ?? '', bodyAr: page.bodyAr ?? '' });
      setPages((p) => ({ ...p, [pageSlug]: saved }));
    }, 'Page published');

  const switchTab = (next: Tab) => {
    setTab(next);
    setErrors({});
  };

  return (
    <div className="card settings">
      <nav className="settings__nav" role="tablist" aria-label={t('Settings sections')} aria-orientation="vertical">
        {TABS.map((item) => (
          <button key={item.value} type="button" role="tab" aria-selected={tab === item.value} className="settings__tab" onClick={() => switchTab(item.value)}>
            <item.icon size={17} aria-hidden="true" />
            {item.label}
          </button>
        ))}
      </nav>
      <div className="settings__panel">
        {tab === 'general' && (
          <Section
            title={t('Contact & social')}
            text={t('Shown in the footer, on the Contact page and in the FAQ.')}
            onSave={() => save(() => settingsService.adminSave({ contact, social }), 'Contact details saved')}
            saving={saving}
            errors={errors}
          >
            <SettingRow title={t('Support email')} text={t('Where buyers and sellers can write to your team.')}>
              <InputField
                aria-label={t('Support email')}
                required
                type="email"
                value={contact.email}
                onChange={(e) => setContact({ ...contact, email: e.target.value })}
                error={errors['contact.email']}
              />
            </SettingRow>
            <SettingRow title={t('Support phone')} text={t('Leave empty to hide it.')}>
              <InputField
                aria-label={t('Support phone')}
                value={contact.phone}
                onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                error={errors['contact.phone']}
                placeholder="+966 11 000 0000"
              />
            </SettingRow>
            <SettingRow title={t('Support hours')} text={t('For example: Sunday to Thursday, 9 am to 6 pm.')}>
              <InputField aria-label={t('Support hours')} value={contact.hours} onChange={(e) => setContact({ ...contact, hours: e.target.value })} error={errors['contact.hours']} maxLength={80} />
            </SettingRow>
            <SettingRow title={t('Office city')}>
              <InputField aria-label={t('Office city')} value={t(contact.city)} onChange={(e) => setContact({ ...contact, city: e.target.value })} error={errors['contact.city']} maxLength={60} />
            </SettingRow>
            <h3 className="settings-section__subtitle">{t('Social links')}</h3>
            {SOCIAL.map((network) => (
              <SettingRow key={network.key} title={network.label}>
                <InputField
                  aria-label={network.label}
                  type="url"
                  value={social[network.key]}
                  onChange={(e) => setSocial({ ...social, [network.key]: e.target.value })}
                  error={errors[`social.${network.key}`]}
                  placeholder={network.placeholder}
                />
              </SettingRow>
            ))}
          </Section>
        )}

        {tab === 'announcement' && (
          <Section
            title={t('Announcement bar')}
            text={t('A short message at the top of every public page, for example a holiday notice or a new feature.')}
            onSave={() => save(() => settingsService.adminSave({ announcement }), 'Announcement saved')}
            saving={saving}
            errors={errors}
          >
            <SettingRow title={t('Show the announcement')} text={t('Turn it off to hide the bar without losing the message.')}>
              <Switch label={t('Show the announcement')} checked={announcement.enabled} onChange={(enabled) => setAnnouncement({ ...announcement, enabled })} />
            </SettingRow>
            <SettingRow title={t('Message')} text={`${announcement.text.length}/200`} wide>
              <TextareaField
                aria-label={t('Message')}
                rows={2}
                value={announcement.text}
                onChange={(e) => setAnnouncement({ ...announcement, text: e.target.value })}
                error={errors['announcement.text']}
                maxLength={200}
              />
            </SettingRow>
            <SettingRow title={t('Style')} text={t('Purple for news, amber for warnings.')}>
              <Select
                aria-label={t('Style')}
                value={announcement.tone}
                onChange={(tone) => setAnnouncement({ ...announcement, tone: tone as 'info' | 'warning' })}
                options={[
                  { value: 'info', label: t('Information (purple)') },
                  { value: 'warning', label: t('Warning (amber)') },
                ]}
              />
            </SettingRow>
            <SettingRow title={t('Link (optional)')} text={t('A page on this site such as /safety, or a full https address.')}>
              <InputField
                aria-label={t('Link (optional)')}
                value={announcement.link}
                onChange={(e) => setAnnouncement({ ...announcement, link: e.target.value })}
                error={errors['announcement.link']}
                placeholder="/safety or https://..."
              />
            </SettingRow>
            {announcement.text.trim() && (
              <div className="settings-preview">
                <p className="field__label">{t('Preview')}</p>
                <div className={`announcement announcement--${announcement.tone}`}>
                  <div className="announcement__inner">
                    <Megaphone size={16} aria-hidden="true" />
                    <p>
                      {announcement.text}
                      {announcement.link && <span className="announcement__link">{t('Learn more')}</span>}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </Section>
        )}

        {tab === 'ads' && (
          <Section
            title={t('Ads')}
            text={t('Rules for every new ad and photo upload.')}
            onSave={() => save(() => settingsService.adminSave({ listings: { maxPhotos: Number(maxPhotos), expiryDays: Number(expiryDays) } }), 'Ad settings saved')}
            saving={saving}
            errors={errors}
          >
            <SettingRow title={t('Photos per ad')} text={t('Between 1 and 20. Existing ads keep their photos.')}>
              <InputField aria-label={t('Photos per ad')} type="number" min={1} max={20} value={maxPhotos} onChange={(e) => setMaxPhotos(e.target.value)} error={errors['listings.maxPhotos']} />
            </SettingRow>
            <SettingRow title={t('Days an ad stays live')} text={t('Between 7 and 180. Sellers get a reminder 3 days before and can renew with one click.')}>
              <InputField
                aria-label={t('Days an ad stays live')}
                type="number"
                min={7}
                max={180}
                value={expiryDays}
                onChange={(e) => setExpiryDays(e.target.value)}
                error={errors['listings.expiryDays']}
              />
            </SettingRow>
          </Section>
        )}

        {tab === 'promotions' && (
          <Section
            title={t('Paid promotion')}
            text={t('Sellers pay by card to show an ad at the top of search and on the home page. Prices are in riyals and include any tax.')}
            onSave={() =>
              save(
                () =>
                  settingsService.adminSave({
                    promotions: {
                      enabled: promotionsOn,
                      packages: PROMOTION_DAYS.filter((days) => prices[days].trim()).map((days) => ({ days, price: Number(prices[days]) })),
                    },
                  }),
                'Promotion prices saved',
              )
            }
            saving={saving}
            errors={errors}
          >
            {!initial.promotions.paymentsConfigured && (
              <div className="alert alert--warning" role="status">
                {t('Card payments are not set up on the server yet (STRIPE_SECRET_KEY), so sellers cannot buy a promotion. You can still feature ads for free from Promotions.')}
              </div>
            )}
            <SettingRow title={t('Let sellers buy a promotion')} text={t('Turn it off to stop new purchases. Promotions already paid for keep running.')}>
              <Switch label={t('Let sellers buy a promotion')} checked={promotionsOn} onChange={setPromotionsOn} />
            </SettingRow>
            {errors['promotions.packages'] && <p className="field__error">{errors['promotions.packages']}</p>}
            <h3 className="settings-section__subtitle">{t('Packages')}</h3>
            <p className="settings-section__note">{t('Leave a price empty to stop offering that package. A new purchase adds its days after any promotion the ad already has.')}</p>
            {PROMOTION_DAYS.map((days) => (
              <SettingRow key={days} title={tn(days, '{count} day', '{count} days')} text={t('Featured at the top of search and on the home page.')}>
                <InputField
                  aria-label={tn(days, '{count} day', '{count} days')}
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={5000}
                  suffix={<span className="text-muted">{t('SAR')}</span>}
                  placeholder={t('Not offered')}
                  value={prices[days]}
                  onChange={(e) => setPrices((p) => ({ ...p, [days]: e.target.value }))}
                  error={errors[`promotions.price${days}`]}
                />
              </SettingRow>
            ))}
          </Section>
        )}

        {tab === 'pages' && (
          <Section title={t('Pages')} text={t('Help centre, safety tips, terms and privacy policy, shown to every visitor.')} onSave={savePage} saving={saving} errors={errors}>
            <div className="settings-pages__bar">
              <div className="segmented" role="tablist" aria-label={t('Page')}>
                {PAGES.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    role="tab"
                    aria-selected={pageSlug === p.value}
                    className="segmented__item"
                    onClick={() => {
                      setPageSlug(p.value);
                      setErrors({});
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="segmented" role="tablist" aria-label={t('Language')}>
                {(['en', 'ar'] as const).map((lang) => (
                  <button key={lang} type="button" role="tab" aria-selected={pageLanguage === lang} className="segmented__item" onClick={() => setPageLanguage(lang)}>
                    {lang === 'en' ? 'English' : 'العربية'}
                  </button>
                ))}
              </div>
              <div className="settings-pages__tools">
                <span className="text-muted">
                  {t('Updated')} {formatDate(page.updatedAt)}
                </span>
                <Button size="sm" icon={previewing ? <Pencil size={14} /> : <Eye size={14} />} onClick={() => setPreviewing((v) => !v)}>
                  {previewing ? t('Edit') : t('Preview')}
                </Button>
                <Link to={`/${pageSlug}`} target="_blank" className="link settings-pages__open">
                  {t('Open page')} <ExternalLink size={13} />
                </Link>
              </div>
            </div>
            {pageLanguage === 'ar' && <p className="text-muted settings-pages__note">{t('Leave the Arabic version empty to show the English page on the Arabic site.')}</p>}
            <InputField
              label={pageLanguage === 'ar' ? t('Arabic title') : t('Title')}
              dir={pageLanguage === 'ar' ? 'rtl' : 'ltr'}
              value={(pageLanguage === 'ar' ? page.titleAr : page.title) ?? ''}
              onChange={(e) => setPages({ ...pages, [pageSlug]: { ...page, [pageLanguage === 'ar' ? 'titleAr' : 'title']: e.target.value } })}
              error={pageLanguage === 'ar' ? errors.titleAr : errors.title}
              maxLength={80}
            />
            {previewing ? (
              <div className="settings-preview settings-preview--page" dir={pageLanguage === 'ar' ? 'rtl' : 'ltr'}>
                <RichText text={(pageLanguage === 'ar' ? page.bodyAr : page.body) ?? ''} />
              </div>
            ) : (
              <TextareaField
                label={pageLanguage === 'ar' ? t('Arabic content') : t('Content')}
                rows={18}
                dir={pageLanguage === 'ar' ? 'rtl' : 'ltr'}
                className="settings-pages__editor"
                value={(pageLanguage === 'ar' ? page.bodyAr : page.body) ?? ''}
                onChange={(e) => setPages({ ...pages, [pageSlug]: { ...page, [pageLanguage === 'ar' ? 'bodyAr' : 'body']: e.target.value } })}
                error={pageLanguage === 'ar' ? errors.bodyAr : errors.body}
                maxLength={20000}
                hint={t('Start a line with "## " for a heading and "- " for a list item. Wrap words in **double stars** for bold. Leave an empty line between paragraphs.')}
              />
            )}
          </Section>
        )}
      </div>
    </div>
  );
}

export function SettingsPage() {
  useDocumentTitle(t('Settings'));
  const settings = useAsync(() => settingsService.adminGet(), []);

  return (
    <>
      <PageHeader title={t('Settings')} subtitle={t('Site-wide details that change without a new release.')} />
      {settings.error ? (
        <ErrorState error={settings.error} onRetry={settings.reload} />
      ) : settings.isLoading || !settings.data ? (
        <SkeletonBlock height={420} />
      ) : (
        <SettingsForm initial={settings.data} />
      )}
    </>
  );
}
