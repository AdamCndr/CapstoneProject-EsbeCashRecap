import { useCallback, useEffect, useState } from 'react';
import OrbField, { OrbStyle } from '../components/ui/HeroOrbs';
import { useOrbParallax } from '../hooks/useOrbEffects';
import './WelcomePage.css';

const WELCOME_ORBS = [
  { className: '-bottom-36 -left-36 h-[28rem] w-[28rem]', fillClass: 'bg-white/10', depth: 0.5, drift: 'a', dur: 30, phase: 4, delay: 0 },
  { className: '-top-32 -right-28 h-96 w-96', fillClass: 'bg-white/[0.07]', depth: 0.7, drift: 'b', dur: 34, phase: 10, delay: 120 },
  { className: 'top-1/3 left-1/4 h-64 w-64', fillClass: 'bg-[rgba(147,197,253,0.10)]', depth: 0.85, drift: 'c', dur: 28, phase: 7, delay: 220 },
];

const HOLD_MS = 1900; // lama "Welcome" tampil sebelum mulai transisi
const FADE_MS = 700; // sinkron dengan durasi cross-fade di CSS

export default function WelcomePage({ user, onReveal, onDone }) {
  const [leaving, setLeaving] = useState(false);
  const orbParallax = useOrbParallax();

  const finish = useCallback(() => onDone(), [onDone]);

  // Kunci scroll saat sambutan tampil agar overlay benar-benar menutup viewport
  useEffect(() => {
    document.body.classList.add('welcome-open');
    return () => document.body.classList.remove('welcome-open');
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const hold = reduced ? 250 : HOLD_MS;
    const fade = reduced ? 120 : FADE_MS;

    // Mulai membuka aplikasi (cross-fade) sebelum overlay benar-benar hilang
    const revealTimer = setTimeout(() => {
      setLeaving(true);
      onReveal();
    }, hold);
    const doneTimer = setTimeout(finish, hold + fade);

    return () => {
      clearTimeout(revealTimer);
      clearTimeout(doneTimer);
    };
  }, [onReveal, finish]);

  const fullName = user?.name || user?.username || (user?.role === 'Pemilik' ? 'Pemilik' : 'Karyawan');

  return (
    <div
      className={`welcome-overlay ${leaving ? 'is-leaving' : ''}`}
      onMouseMove={orbParallax.onMouseMove}
      onMouseLeave={orbParallax.onMouseLeave}
    >
      <OrbStyle />
      <OrbField orbs={WELCOME_ORBS} register={orbParallax.register} />

      <div className="welcome-content">
        <h1 className="welcome-title">Welcome</h1>
        <p className="welcome-name">{fullName}</p>
      </div>
    </div>
  );
}
