import { formatNumber } from '../../utils/format';

export interface LineTab<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface LineTabsProps<T extends string> {
  tabs: LineTab<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}

/** Text tabs with an underline under the selected one, and an optional count */
export function LineTabs<T extends string>({ tabs, value, onChange, label }: LineTabsProps<T>) {
  return (
    <div className="line-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button key={tab.value} type="button" role="tab" aria-selected={tab.value === value} className="line-tabs__item" onClick={() => onChange(tab.value)}>
          {tab.label}
          {tab.count !== undefined && <span className="line-tabs__count">{formatNumber(tab.count)}</span>}
        </button>
      ))}
    </div>
  );
}
