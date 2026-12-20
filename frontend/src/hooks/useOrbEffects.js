import { useCallback, useEffect, useRef, useState } from 'react';

const reducedMotion = () =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Smooth parallax. Mouse position is lerped via rAF and written as --mx/--my (-1..1)
// only to orb layers so style recalculation does not spill into cards.
// Register → ref layer; onMouseMove/onMouseLeave → spread onto the <section>.
export function useOrbParallax() {
    const layers = useRef(new Set());
    const io = useRef(null);
    const st = useRef({ tx: 0, ty: 0, cx: 0, cy: 0, raf: 0, reduced: reducedMotion() });

    const tick = useCallback(function step() {
        const s = st.current;
        s.cx += (s.tx - s.cx) * 0.07;
        s.cy += (s.ty - s.cy) * 0.07;
        const mx = s.cx.toFixed(3);
        const my = s.cy.toFixed(3);
        layers.current.forEach((el) => {
            if (!el.isConnected) { layers.current.delete(el); return; }
            el.style.setProperty('--mx', mx);
            el.style.setProperty('--my', my);
        });
        const moving = Math.abs(s.tx - s.cx) > 0.001 || Math.abs(s.ty - s.cy) > 0.001;
        s.raf = moving ? requestAnimationFrame(step) : 0;
    }, []);

    const register = useCallback((el) => {
        if (!el) return;
        layers.current.add(el);
        if (typeof IntersectionObserver === 'undefined') return;
        if (!io.current) {
            io.current = new IntersectionObserver((entries) => {
                entries.forEach((en) => en.target.setAttribute('data-paused', en.isIntersecting ? 'false' : 'true'));
            });
        }
        io.current.observe(el);
    }, []);

    const onMouseMove = useCallback((e) => {
        const s = st.current;
        if (s.reduced) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (!r.width || !r.height) return;
        s.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        s.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
        if (!s.raf) s.raf = requestAnimationFrame(tick);
    }, [tick]);

    const onMouseLeave = useCallback(() => {
        const s = st.current;
        s.tx = 0;
        s.ty = 0;
        if (!s.raf) s.raf = requestAnimationFrame(tick);
    }, [tick]);

    useEffect(() => () => {
        cancelAnimationFrame(st.current.raf);
        st.current.raf = 0;
        io.current?.disconnect();
        io.current = null;
    }, []);

    return { register, onMouseMove, onMouseLeave };
}

// Ripple counter: increments when `key` (string) changes. The first value is
// ignored, so ripples only respond to user actions.
export function useOrbPulse(key) {
    const [n, setN] = useState(0);
    const [prevKey, setPrevKey] = useState(key);

    if (key !== prevKey) {
        setPrevKey(key);
        if (!reducedMotion()) setN((c) => c + 1);
    }
    return n;
}
