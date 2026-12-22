import { useEffect, useSyncExternalStore } from 'react';
import { AudioLines, Mic, MicOff, Music, Settings as Cog, Sparkles, X } from 'lucide-react';
import { AmpIcon, ChordIcon, StrumIcon, TunerIcon } from './components/icons';
import { PageGuard } from './components/PageGuard';
import { SettingsPanel } from './components/SettingsPanel';
import { engine, useEngine } from './lib/engine';
import { Chords } from './views/Chords';
import { Extras } from './views/Extras';
import { Listen } from './views/Listen';
import { Songs } from './views/Songs';
import { Strum } from './views/Strum';
import { Tones } from './views/Tones';
import { Tuner } from './views/Tuner';

const VIEWS = [
  { id: 'listen', label: 'Listen', Icon: AudioLines, View: Listen },
  { id: 'tuner', label: 'Tuner', Icon: TunerIcon, View: Tuner },
  { id: 'chords', label: 'Chords', Icon: ChordIcon, View: Chords },
  { id: 'strum', label: 'Strum', Icon: StrumIcon, View: Strum },
  { id: 'songs', label: 'Songs', Icon: Music, View: Songs },
  { id: 'tones', label: 'Tones', Icon: AmpIcon, View: Tones },
  { id: 'extras', label: 'Extras', Icon: Sparkles, View: Extras },
];
const onHash = (l: () => void) => { addEventListener('hashchange', l); return () => removeEventListener('hashchange', l); };
const useRoute = () => useSyncExternalStore(onHash, () => location.hash.replace(/^#\/?/, '').split('/')[0]);

export function App() {
  const route = useRoute();
  const { mic, error } = useEngine();
  const current = VIEWS.find((v) => v.id === route) ?? VIEWS[0];
  useEffect(() => { document.title = `${current.label}, Rosette`; scrollTo(0, 0); engine.silence(); }, [current]);
  const on = mic === 'on';
  return (
    <>
      <header className="bar">
        <a className="brand" href="#/listen">Rosette</a>
        <nav aria-label="Main">
          {VIEWS.map(({ id, label, Icon }) => (
            <a key={id} href={`#/${id}`} aria-current={id === current.id ? 'page' : undefined}>
              <Icon size={20} strokeWidth={2} aria-hidden /> <span>{label}</span>
            </a>
          ))}
        </nav>
        <div className="bar-end">
          <button className={`mic ${on ? 'is-on' : ''}`} disabled={mic === 'starting'} onClick={() => (on ? engine.stop() : engine.start())}>
            {on ? <Mic size={18} aria-hidden /> : <MicOff size={18} aria-hidden />}
            <span>{on ? 'Mic on' : mic === 'starting' ? 'Starting' : 'Mic off'}</span>
          </button>
          <button className="icon-btn" popoverTarget="settings" aria-label="Settings"><Cog size={20} aria-hidden /></button>
        </div>
        {error && <div className="mic-error"><p role="alert">{error}</p><button className="icon-btn" aria-label="Close this message" onClick={() => engine.stop()}><X size={20} aria-hidden /></button></div>}
      </header>
      <SettingsPanel />
      <main><PageGuard key={current.id} title={current.label}><current.View /></PageGuard></main>
    </>
  );
}
