import { GitCompareArrows, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { ButtonLink } from '../../components/ui/Button';
import { compareList, MAX_COMPARE } from './stored-list';
import { t, tn } from '../../i18n';

/** Floating bar while ads are picked to compare; hidden on the compare page itself */
export function CompareBar() {
  const ids = compareList.useItems();
  const { pathname } = useLocation();
  if (!ids.length || pathname === '/compare') return null;
  return (
    <div className="compare-bar" role="region" aria-label={t('Compare ads')}>
      <GitCompareArrows size={18} aria-hidden="true" />
      <span className="compare-bar__text">{tn(ids.length, '{count} ad to compare', '{count} ads to compare')}</span>
      <span className="compare-bar__hint">{ids.length < 2 ? t('Add one more ad') : t('Up to {count}', { count: MAX_COMPARE })}</span>
      <ButtonLink to="/compare" variant="primary" size="sm">
        {t('Compare')}
      </ButtonLink>
      <button type="button" className="icon-btn icon-btn--sm" onClick={compareList.clear} aria-label={t('Clear compare list')}>
        <X size={16} />
      </button>
    </div>
  );
}
