import type { ReactNode } from 'react';

interface PanelProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Content runs edge to edge (tables, lists with their own padding) */
  flush?: boolean;
  className?: string;
  children: ReactNode;
}

/** A white card with a title bar: title and subtitle on the left, actions on the right */
export function Panel({ title, subtitle, actions, flush = false, className, children }: PanelProps) {
  return (
    <section className={['panel', className].filter(Boolean).join(' ')}>
      <header className="panel__head">
        <div className="panel__heading">
          <h2 className="panel__title">{title}</h2>
          {subtitle && <p className="panel__subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="panel__actions">{actions}</div>}
      </header>
      <div className={flush ? 'panel__body panel__body--flush' : 'panel__body'}>{children}</div>
    </section>
  );
}
