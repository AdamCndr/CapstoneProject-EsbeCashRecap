import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../lib/motion';

/**
 * Sliding segmented control with dynamic spring overshoot based on travel distance.
 *
 * @param {object} props
 * @param {Array<{ value: string, label: string, hint?: string }>} props.options
 * @param {string} props.value
 * @param {(value: string) => void} props.onChange
 * @param {string} [props.ariaLabel]
 * @param {boolean} [props.compact=false]
 * @param {string} [props.className='']
 */
export default function SegmentedControl({
  options,
  value,
  onChange,
  ariaLabel = 'Pilihan',
  compact = false,
  className = ''
}) {
  const wrapRef = useRef(null);
  const btnRefs = useRef({});
  const [ind, setInd] = useState(null);
  const [ready, setReady] = useState(false);

  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    const btn = btnRefs.current[value];
    if (!wrap || !btn) return;
    const wr = wrap.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    const nextX = br.left - wr.left;
    setInd((prev) => {
      const dist = prev ? Math.abs(nextX - prev.x) : 0;
      // Overshoot lebih halus untuk jarak geser yang lebih jauh.
      const y1 = Math.max(1.16, Math.min(1.42, 1.48 - dist / 460));
      return { x: nextX, w: br.width, y1 };
    });
  }, [value]);

  useLayoutEffect(() => {
    measure();
    if (!ready) {
      const raf = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [measure, ready]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [measure]);

  const spring = `cubic-bezier(0.34, ${(ind?.y1 ?? 1.35).toFixed(3)}, 0.64, 1)`;

  return (
    <div
      ref={wrapRef}
      role="group"
      aria-label={ariaLabel}
      className={`relative isolate flex w-full overflow-hidden items-stretch gap-1 bg-[var(--surface-app)] shadow-[var(--shadow-inset-hero)] ${
        compact ? 'min-h-10 rounded-xl p-1' : 'min-h-12 sm:min-h-14 rounded-2xl p-1.5'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`absolute left-0 bg-[var(--royal-600)] shadow-[var(--shadow-indicator)] ${
          compact ? 'top-1 bottom-1 rounded-lg' : 'top-1.5 bottom-1.5 rounded-xl'
        }`}
        style={{
          width: ind?.w ?? 0,
          transform: `translateX(${ind?.x ?? 0}px)`,
          opacity: ind ? 1 : 0,
          transition:
            ready && !prefersReducedMotion()
              ? `transform 420ms ${spring}, width 420ms ${spring}`
              : 'none'
        }}
      />
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              btnRefs.current[opt.value] = el;
            }}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 flex flex-1 cursor-pointer flex-col items-center justify-center rounded-xl px-3 text-center transition-colors duration-200 ${
              compact ? 'py-1.5 text-xs' : 'py-2 text-sm'
            } ${
              active
                ? 'font-semibold text-white'
                : 'font-medium text-[var(--text-main)] hover:text-[var(--royal-700)]'
            }`}
          >
            <span>{opt.label}</span>
            {opt.hint && (
              <span
                className={`text-[11px] leading-tight ${
                  active ? 'text-white/80' : 'text-[var(--text-muted)]'
                }`}
              >
                {opt.hint}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

