// ── Dekorasi bulat hero (dipakai bersama oleh semua halaman) ──────────────────
// Tiap lingkaran = tiga lapis transform terpisah supaya tidak saling menimpa:
//   .orb        → masuk (scale + fade, sekali)
//   .orb-px     → parallax mouse (CSS variable --mx/--my, di-lerp lewat rAF)
//   .orb-drift  → gerak tanpa henti (melayang / berkedip / naik-memudar / bernapas)
// Hanya transform + opacity yang dianimasikan (murni compositor, aman di HP).
// Variasi antar halaman cukup lewat daftar konfigurasi (posisi, ukuran, jenis gerak).
export const ORB_CSS = `
@keyframes orb-in{from{opacity:0;transform:scale(.55)}to{opacity:1;transform:none}}
@keyframes orb-drift-a{
  0%,100%{transform:translate3d(0,0,0) scale(1);opacity:1}
  23%{transform:translate3d(-16px,12px,0) scale(1.035);opacity:.9}
  48%{transform:translate3d(-26px,-6px,0) scale(.985);opacity:1}
  74%{transform:translate3d(10px,-20px,0) scale(1.05);opacity:.88}
}
@keyframes orb-drift-b{
  0%,100%{transform:translate3d(0,0,0) scale(1);opacity:1}
  31%{transform:translate3d(24px,-14px,0) scale(1.04);opacity:.92}
  58%{transform:translate3d(14px,18px,0) scale(.97);opacity:1}
  81%{transform:translate3d(-12px,6px,0) scale(1.02);opacity:.9}
}
@keyframes orb-drift-c{
  0%,100%{transform:translate3d(0,0,0) scale(1)}
  27%{transform:translate3d(18px,10px,0) scale(1.06)}
  55%{transform:translate3d(-8px,22px,0) scale(.96)}
  79%{transform:translate3d(-20px,-8px,0) scale(1.03)}
}
@keyframes orb-float{
  0%,100%{transform:translate3d(0,0,0);opacity:.5}
  33%{transform:translate3d(6px,-14px,0);opacity:1}
  66%{transform:translate3d(-8px,-6px,0);opacity:.7}
}
@keyframes orb-twinkle{
  0%,100%{opacity:.25;transform:scale(.8)}
  50%{opacity:1;transform:scale(1.2)}
}
@keyframes orb-rise{
  0%{opacity:0;transform:translate3d(0,0,0) scale(.85)}
  18%{opacity:.9}
  55%{opacity:.7;transform:translate3d(9px,-26px,0) scale(1)}
  100%{opacity:0;transform:translate3d(-6px,-54px,0) scale(1.12)}
}
@keyframes orb-breathe{
  0%,100%{transform:scale(1);opacity:1}
  50%{transform:scale(1.035);opacity:.6}
}
@keyframes orb-ring{from{opacity:.55;transform:scale(.92)}to{opacity:0;transform:scale(1.3)}}
.orb{animation:orb-in 1200ms var(--ease-out,cubic-bezier(.22,1,.36,1)) both;animation-delay:var(--orb-delay,0ms)}
.orb-px{
  transform:translate3d(calc(var(--mx,0)*var(--depth,1)*-14px),calc(var(--my,0)*var(--depth,1)*-10px),0);
  will-change:transform;
}
.orb-drift{
  animation-duration:var(--orb-dur,24s);
  animation-delay:var(--orb-phase,0s);
  animation-timing-function:ease-in-out;
  animation-iteration-count:infinite;
}
.orb-drift-a{animation-name:orb-drift-a}
.orb-drift-b{animation-name:orb-drift-b}
.orb-drift-c{animation-name:orb-drift-c}
.orb-drift-float{animation-name:orb-float}
.orb-drift-twinkle{animation-name:orb-twinkle}
.orb-drift-rise{animation-name:orb-rise}
.orb-drift-breathe{animation-name:orb-breathe}
.orb-ring{animation:orb-ring 1500ms var(--ease-out,cubic-bezier(.22,1,.36,1)) both;animation-delay:var(--ring-delay,0ms)}
.orb-layer[data-paused="true"] .orb-drift{animation-play-state:paused}
@media (prefers-reduced-motion:reduce){
  .orb,.orb-drift,.orb-ring{animation:none}
  .orb-px{transform:none;will-change:auto}
  .orb-ring{display:none}
}
`;

export function OrbStyle() {
    return <style>{ORB_CSS}</style>;
}

// Satu lingkaran. `pulse` > 0 memunculkan dua riak tipis; berubahnya nilai (key)
// memutar ulang riak.
export function Orb({ className = '', fillClass = '', depth = 1, alpha = 1, drift = 'a', dur = 24, phase = 0, delay = 0, pulse = 0 }) {
    return (
        <div className={`orb absolute ${className}`} style={{ '--orb-delay': `${delay}ms` }}>
            <div className="orb-px h-full w-full" style={{ '--depth': depth, opacity: alpha }}>
                <div
                    className={`orb-drift orb-drift-${drift} h-full w-full rounded-full ${fillClass}`}
                    style={{ '--orb-dur': `${dur}s`, '--orb-phase': `-${phase}s` }}
                />
                {pulse > 0 && (
                    <>
                        <span key={`r1-${pulse}`} className="orb-ring pointer-events-none absolute inset-0 rounded-full border border-[var(--glass-border)]" />
                        <span key={`r2-${pulse}`} className="orb-ring pointer-events-none absolute inset-0 rounded-full border border-[var(--glass-border)]" style={{ '--ring-delay': '180ms' }} />
                    </>
                )}
            </div>
        </div>
    );
}

// Cincin konsentris tipis (garis) yang ikut masuk, parallax, dan "bernapas" bergantian.
export function OrbRings({ className = '', count = 4, step = 3, depth = 0.6, drift = 'c', dur = 31, phase = 0, delay = 0 }) {
    return (
        <div className={`orb absolute ${className}`} style={{ '--orb-delay': `${delay}ms` }}>
            <div className="orb-px h-full w-full" style={{ '--depth': depth }}>
                <div className={`orb-drift orb-drift-${drift} h-full w-full`} style={{ '--orb-dur': `${dur}s`, '--orb-phase': `-${phase}s` }}>
                    {Array.from({ length: count }, (_, i) => (
                        <div
                            key={i}
                            className="orb-drift orb-drift-breathe absolute rounded-full border border-[var(--glass-line)]"
                            style={{ inset: `${i * step}rem`, '--orb-dur': `${9 + i * 2.5}s`, '--orb-phase': `-${i * 2.2}s` }}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
}

// Layer pembungkus: daftarkan ke parallax lewat `layerRef`; `orbs` = daftar konfigurasi Orb.
// Item dengan `pulse: true` ikut menampilkan riak ketika `pulse` (angka) berubah.
export default function OrbField({ layerRef, orbs = [], pulse = 0, className = 'absolute inset-0' }) {
    return (
        <div aria-hidden="true" ref={layerRef} className={`orb-layer pointer-events-none ${className}`}>
            {orbs.map((o, i) => {
                const { pulse: wantsPulse, rings, ...rest } = o;
                return rings
                    ? <OrbRings key={i} {...rest} />
                    : <Orb key={i} {...rest} pulse={wantsPulse ? pulse : 0} />;
            })}
        </div>
    );
}