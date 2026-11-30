import type { ReactNode } from 'react';

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface MiniStatProps {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  /** Makes the tile a filter button */
  onClick?: () => void;
  active?: boolean;
}

/** A small number tile; clickable tiles work as filters */
export function MiniStat({ icon, label, value, hint, tone = 'primary', onClick, active = false }: MiniStatProps) {
  const body = (
    <>
      <span className={`mini-stat__icon mini-stat__icon--${tone}`} aria-hidden="true">
        {icon}
      </span>
      <span className="mini-stat__text">
        <span className="mini-stat__label">{label}</span>
        <strong className="mini-stat__value tabular">{value}</strong>
        {hint && <span className="mini-stat__hint">{hint}</span>}
      </span>
    </>
  );
  if (!onClick) return <div className="mini-stat">{body}</div>;
  return (
    <button type="button" className={`mini-stat mini-stat--button${active ? ' is-active' : ''}`} aria-pressed={active} onClick={onClick}>
      {body}
    </button>
  );
}
