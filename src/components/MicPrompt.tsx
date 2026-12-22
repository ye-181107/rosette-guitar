import { engine, useEngine } from '../lib/engine';

/** What the sound hole shows before the microphone is on. */
export function MicPrompt({ what }: { what: string }) {
  const { mic } = useEngine();
  return (
    <div className="prompt">
      <p>{what}</p>
      <button className="btn brass" disabled={mic === 'starting'} onClick={() => engine.start()}>
        {mic === 'starting' ? 'Starting' : mic === 'error' ? 'Try again' : 'Turn on the mic'}
      </button>
    </div>
  );
}
