import { X } from 'lucide-react';
import { engine, useEngine } from '../lib/engine';
import { setSettings, useSettings } from '../lib/settings';

export function SettingsPanel() {
  const s = useSettings();
  const { devices, mic } = useEngine();
  return (
    <div id="settings" popover="auto" className="settings" role="dialog" aria-labelledby="settings-title">
      <div className="settings-head">
        <h2 id="settings-title">Settings</h2>
        <button className="icon-btn" popoverTarget="settings" popoverTargetAction="hide" aria-label="Close settings"><X size={20} aria-hidden /></button>
      </div>
      <fieldset>
        <legend>Note names</legend>
        <div className="seg">
          {([['letters', 'C D E'], ['solfege', 'Do Ré Mi']] as const).map(([v, t]) => (
            <label key={v}><input type="radio" name="naming" checked={s.naming === v} onChange={() => setSettings({ naming: v })} /><span>{t}</span></label>
          ))}
        </div>
      </fieldset>
      <label className="field">Microphone
        <select value={s.micId} disabled={!devices.length} onChange={(e) => { setSettings({ micId: e.target.value }); if (mic !== 'off') void engine.start(); }}>
          <option value="">{devices.length ? 'Default microphone' : 'Turn on the mic to choose'}</option>
          {devices.filter((d) => d.deviceId && d.deviceId !== 'default').map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>)}
        </select>
      </label>
      <label className="field"><span className="row">Sensitivity <output>{s.sensitivity}</output></span>
        <input type="range" min="1" max="10" value={s.sensitivity} onChange={(e) => setSettings({ sensitivity: +e.target.value })} />
        <small>Raise it if soft notes are missed. Lower it if room noise shows up as notes.</small>
      </label>
      <label className="field"><span className="row">Reference pitch, A4 <output>{s.a4} Hz</output></span>
        <input type="range" min="430" max="450" value={s.a4} onChange={(e) => setSettings({ a4: +e.target.value })} />
        <small>Leave it at 440 unless you play along with something tuned differently.</small>
      </label>
      <p className="privacy">Sound is analysed on this device and never sent anywhere. The only recordings are the ones you make in Tones, and they stay in this browser. Playing a real recording in Songs loads YouTube’s player, and YouTube can see that you watched it.</p>
    </div>
  );
}
