import { QUALITIES, type ChordId } from '../lib/chords';
import { pcName } from '../lib/notes';
import { useSettings } from '../lib/settings';

export function ChordSelect({ label, value, onChange, disabled }: { label: string; value: ChordId; onChange: (c: ChordId) => void; disabled?: boolean }) {
  const { naming } = useSettings();
  return (
    <div className="chord-select" role="group" aria-label={label}>
      <select aria-label={`${label}, root`} disabled={disabled} value={value.root} onChange={(e) => onChange({ ...value, root: +e.target.value })}>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{pcName(i, naming)}</option>)}
      </select>
      <select aria-label={`${label}, type`} disabled={disabled} value={value.quality} onChange={(e) => onChange({ ...value, quality: e.target.value })}>
        {QUALITIES.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
      </select>
    </div>
  );
}
