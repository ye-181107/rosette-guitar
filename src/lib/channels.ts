/** YouTube channels that teach guitar. Every address was opened and checked in December 2026. */
export interface Channel { name: string; at: string; about: string; lang?: string }
export const CHANNELS: { title: string; list: Channel[] }[] = [
  { title: 'Start from zero', list: [
    { name: 'JustinGuitar', at: 'JustinGuitar', about: 'A full free course, in order. The safest place to begin.' },
    { name: 'Andy Guitar', at: 'andycrowley', about: 'Step-by-step beginner lessons and easy songs.' },
    { name: 'Lauren Bateman', at: 'LaurenBateman', about: 'Slow, clear lessons for complete beginners.' },
  ] },
  { title: 'Learn songs', list: [
    { name: 'Marty Music', at: 'MartyMusic', about: 'Thousands of famous songs, explained simply.' },
    { name: 'Good Guitarist', at: 'Good_Guitarist', about: 'Easy songs with few chords, and strumming.' },
    { name: 'Six String Fingerpicking', at: 'SixStringFingerpicking', about: 'Playing melodies with your fingers instead of a pick.' },
  ] },
  { title: 'In French and Arabic', list: [
    { name: 'MyGuitare', at: 'MyGuitare', about: 'Cours pour débuter la guitare, pas à pas.', lang: 'fr' },
    { name: 'La Guitare avec Alexandre', at: 'LaGuitareavecAlexandre', about: 'Leçons et accords pour débutants.', lang: 'fr' },
    { name: 'Ahmed Ibrahim Guitar Academy', at: 'ahmedibrahimguitaracademy2843', about: 'دروس جيتار للمبتدئين وأغانٍ عربية.', lang: 'ar' },
  ] },
];
