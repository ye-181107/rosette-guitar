import { pcName, type NoteNaming } from '../lib/notes';

const Sharp = () => <svg className="acc" viewBox="0 0 20 34" aria-hidden><path d="M6.5 5v26M13.5 3v26M2 13.5l16-4M2 24.5l16-4" stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none" /></svg>;
const Flat = () => <svg className="acc" viewBox="0 0 20 34" aria-hidden><path d="M5 2v28c6-3.5 11-7.5 11-12.200 0-5.500-6.500-6-11-1.300" stroke="currentColor" strokeWidth="3.200" strokeLinecap="round" strokeLinejoin="round" fill="none" /></svg>;

/** Big display version of a note name, with drawn sharp and flat signs. */
export function NoteName({ pc, naming, suffix = '' }: { pc: number; naming: NoteNaming; suffix?: string }) {
  const name = pcName(pc, naming);
  const sharp = name.endsWith('#');
  const flat = name.length > 1 && name.endsWith('b');
  const letter = sharp || flat ? name.slice(0, -1) : name;
  return (
    <span className={`note-name ${letter.length > 1 ? 'is-long' : ''}`}>
      <span className="sr">{letter}{sharp ? ' sharp' : flat ? ' flat' : ''}{suffix && ` ${suffix}`}</span>
      <span aria-hidden>{letter}{sharp && <Sharp />}{flat && <Flat />}{suffix && <span className="suffix">{suffix}</span>}</span>
    </span>
  );
}
