// Lenochod Lazy: ilustrace nálad (app/src/assets/lazy). Hlášky v databázi používají
// pět nálad; dalších pět je připraveno pro budoucí události.
import content from '../../assets/lazy/lazy-01-spokojeny.svg';
import teasing from '../../assets/lazy/lazy-02-popichujici.svg';
import calm from '../../assets/lazy/lazy-03-klidny.svg';
import celebrating from '../../assets/lazy/lazy-04-oslavujici.svg';
import sleeping from '../../assets/lazy/lazy-05-spici.svg';
import tired from '../../assets/lazy/lazy-06-unaveny.svg';
import proud from '../../assets/lazy/lazy-07-hrdy.svg';
import encouraging from '../../assets/lazy/lazy-08-povzbuzujici.svg';
import thoughtful from '../../assets/lazy/lazy-09-zamysleny.svg';
import guilty from '../../assets/lazy/lazy-10-provinily.svg';

export type Mood =
  | 'content'
  | 'teasing'
  | 'calm'
  | 'celebrating'
  | 'sleeping'
  | 'tired'
  | 'proud'
  | 'encouraging'
  | 'thoughtful'
  | 'guilty';

const ART: Record<Mood, { src: string; label: string }> = {
  content: { src: content, label: 'Lazy, spokojený' },
  teasing: { src: teasing, label: 'Lazy, popichuje' },
  calm: { src: calm, label: 'Lazy, v klidu' },
  celebrating: { src: celebrating, label: 'Lazy, slaví' },
  sleeping: { src: sleeping, label: 'Lazy, spí' },
  tired: { src: tired, label: 'Lazy, unavený' },
  proud: { src: proud, label: 'Lazy, hrdý' },
  encouraging: { src: encouraging, label: 'Lazy, povzbuzuje' },
  thoughtful: { src: thoughtful, label: 'Lazy, zamyšlený' },
  guilty: { src: guilty, label: 'Lazy, provinilý' },
};

export function Lazy({ mood, size = 96 }: { mood: Mood; size?: number }) {
  const art = ART[mood] ?? ART.content;
  return <img src={art.src} width={size} height={size} alt={art.label} draggable={false} style={{ flex: 'none', display: 'block' }} />;
}
