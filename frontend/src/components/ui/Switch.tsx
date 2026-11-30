interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Read out by screen readers; the visible label sits next to the switch */
  label: string;
  disabled?: boolean;
}

/** On/off toggle for a setting that takes effect when the form is saved */
export function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!checked)}>
      <span className="switch__thumb" aria-hidden="true" />
    </button>
  );
}
