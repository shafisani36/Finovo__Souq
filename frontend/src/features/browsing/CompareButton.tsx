import { GitCompareArrows } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/toast-context';
import { compareList, MAX_COMPARE } from './stored-list';
import { t } from '../../i18n';

/** Adds the ad to, or removes it from, the list of ads to compare */
export function CompareButton({ listingId, block = false }: { listingId: string; block?: boolean }) {
  const toast = useToast();
  const ids = compareList.useItems();
  const added = ids.includes(listingId);

  const toggle = () => {
    if (added) return compareList.remove(listingId);
    if (!compareList.append(listingId)) {
      toast.show({ title: t('You can compare up to {count} ads', { count: MAX_COMPARE }), message: t('Remove one from the compare bar first.'), tone: 'info' });
    }
  };

  return (
    <Button size="sm" variant={added ? 'primary' : 'default'} block={block} icon={<GitCompareArrows size={15} />} aria-pressed={added} onClick={toggle}>
      {added ? t('Added to compare') : t('Compare')}
    </Button>
  );
}
