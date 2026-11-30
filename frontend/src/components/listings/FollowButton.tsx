import { useState } from 'react';
import { UserCheck, UserPlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getErrorMessage } from '../../api/errors';
import { useAuth } from '../../features/auth/context/useAuth';
import { sellersService } from '../../services/sellers.service';
import { Button } from '../ui/Button';
import { useToast } from '../ui/toast-context';
import { t } from '../../i18n';

interface FollowButtonProps {
  sellerId: string;
  following: boolean;
  onChange: (state: { following: boolean; followers: number }) => void;
  block?: boolean;
}

/** Follow a seller to be told about their new ads; guests are sent to sign in first */
export function FollowButton({ sellerId, following, onChange, block = false }: FollowButtonProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  // Admins and the seller themself have nothing to follow
  if (user && (user.role !== 'user' || user.id === sellerId)) return null;

  const toggle = async () => {
    if (!user) return navigate(`/login?redirect=${encodeURIComponent(window.location.pathname)}`);
    setBusy(true);
    try {
      const state = await sellersService.setFollowing(sellerId, !following);
      onChange(state);
      if (state.following) toast.show({ title: t('Following'), message: t('We will tell you when this seller posts a new ad.') });
    } catch (error) {
      toast.show({ title: t('Could not update'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      variant={following ? 'default' : 'primary'}
      block={block}
      isLoading={busy}
      icon={following ? <UserCheck size={16} /> : <UserPlus size={16} />}
      aria-pressed={following}
      onClick={() => void toggle()}
    >
      {following ? t('Following') : t('Follow')}
    </Button>
  );
}
