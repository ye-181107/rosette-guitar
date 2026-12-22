export function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, t]) => <label key={v}><input type="radio" name={label} checked={v === value} onChange={() => onChange(v)} /><span>{t}</span></label>)}
    </div>
  );
}
