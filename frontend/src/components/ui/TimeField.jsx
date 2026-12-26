import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Clock } from 'lucide-react';
import FloatingPanel from './FloatingPanel';
import { focusRing } from './Button';
import { EASE_OUT, prefersReducedMotion } from '../../lib/motion';

const pad2 = (n) => String(n).padStart(2, '0');
const HOURS = Array.from({ length: 24 }, (_, i) => pad2(i));
const MINUTES = Array.from({ length: 60 }, (_, i) => pad2(i));
const nowHHMM = () => {
  const n = new Date();
  return `${pad2(n.getHours())}:${pad2(n.getMinutes())}`;
};

const POP_SURFACE =
  'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] shadow-[0_20px_44px_-14px_rgba(15,23,42,0.35)]';
const TRIGGER_BASE = `group relative flex h-11 w-full items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3.5 text-left text-base sm:text-sm text-[var(--text-main)] outline-none transition-[border-color,box-shadow] duration-200 hover:border-[color:var(--royal-300)] focus-visible:border-[color:var(--royal-500)] focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] disabled:cursor-not-allowed disabled:opacity-60`;
const TRIGGER_OPEN = 'border-[color:var(--royal-500)] ring-2 ring-[color:var(--royal-200)]';
const ICON_HOVER = 'transition-transform duration-200 group-hover:scale-110 motion-reduce:transition-none';

function centerItem(list, v, behavior) {
  const el = list?.querySelector(`[data-v="${v}"]`);
  if (!el) return;
  list.scrollTo({ top: el.offsetTop - (list.clientHeight - el.offsetHeight) / 2, behavior });
}

function TimeColumn({ label, values, value, onPick, listRef }) {
  const onKeyDown = (e) => {
    const i = values.indexOf(value);
    let n;
    if (e.key === 'ArrowDown') n = Math.min(values.length - 1, i + 1);
    else if (e.key === 'ArrowUp') n = Math.max(0, i - 1);
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = values.length - 1;
    else return;
    e.preventDefault();
    onPick(values[n]);
    requestAnimationFrame(() =>
      listRef.current?.querySelector(`[data-v="${values[n]}"]`)?.focus({ preventScroll: true })
    );
  };

  return (
    <div className="min-w-0 flex-1">
      <p className="mb-1 text-center text-sm text-[var(--text-muted)]">{label}</p>
      <div
        ref={listRef}
        role="listbox"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="relative h-52 overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_bottom,transparent,#000_22%,#000_78%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="space-y-0.5 px-1" style={{ paddingBlock: 84 }}>
          {values.map((v) => {
            const sel = v === value;
            return (
              <button
                key={v}
                type="button"
                role="option"
                aria-selected={sel}
                data-v={v}
                tabIndex={sel ? 0 : -1}
                onClick={() => onPick(v)}
                className={`flex h-10 w-full items-center justify-center rounded-xl text-[15px] tabular-nums outline-none transition-[background-color,color,transform] duration-200 focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] active:scale-95 motion-reduce:transition-none ${
                  sel
                    ? 'bg-[var(--royal-600)] font-semibold text-[var(--text-inverse)]'
                    : 'text-[var(--text-main)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                {v}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function TimePanel({ value, onChange, onDone }) {
  const [hh, mm] = /^\d{2}:\d{2}$/.test(value || '') ? value.split(':') : ['00', '00'];
  const hourRef = useRef(null);
  const minRef = useRef(null);
  const mounted = useRef(false);

  useLayoutEffect(() => {
    const behavior = mounted.current && !prefersReducedMotion() ? 'smooth' : 'auto';
    centerItem(hourRef.current, hh, behavior);
    centerItem(minRef.current, mm, behavior);
    mounted.current = true;
  }, [hh, mm]);

  useEffect(() => {
    const r = requestAnimationFrame(() =>
      hourRef.current?.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true })
    );
    return () => cancelAnimationFrame(r);
  }, []);

  return (
    <div className="p-4">
      <div className="flex items-baseline justify-center gap-1 pb-3 text-4xl font-semibold tracking-tight text-[var(--text-main)] tabular-nums">
        <span key={`h${hh}`} className="tick">{hh}</span>
        <span className="text-[var(--text-muted-alt)]">:</span>
        <span key={`m${mm}`} className="tick">{mm}</span>
        <span className="ml-2 text-sm font-medium tracking-normal text-[var(--text-muted)]">WIB</span>
      </div>

      <div className="flex gap-2">
        <TimeColumn label="Jam" values={HOURS} value={hh} onPick={(v) => onChange(`${v}:${mm}`)} listRef={hourRef} />
        <TimeColumn label="Menit" values={MINUTES} value={mm} onPick={(v) => onChange(`${hh}:${v}`)} listRef={minRef} />
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[var(--border-default)] pt-3">
        <button
          type="button"
          onClick={() => onChange(nowHHMM())}
          className={`group inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-[var(--royal-600)] transition-all duration-200 hover:bg-[var(--royal-50)] active:scale-95 motion-reduce:transition-none ${focusRing}`}
        >
          <Clock className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" />
          Sekarang
        </button>
        <button
          type="button"
          onClick={onDone}
          className={`rounded-xl bg-[var(--royal-600)] px-5 py-2 text-sm font-semibold text-[var(--text-inverse)] transition-all duration-200 hover:bg-[var(--royal-500)] active:scale-95 motion-reduce:transition-none ${focusRing}`}
        >
          Selesai
        </button>
      </div>
    </div>
  );
}

/**
 * Shared time picker field (HH:MM WIB) using FloatingPanel.
 */
export default function TimeField({ id, value, onChange, disabled = false, ariaLabel = 'Jam transaksi' }) {
  const [open, setOpen] = useState(false);
  const trigRef = useRef(null);
  const close = useCallback((refocus) => {
    setOpen(false);
    if (refocus) trigRef.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={trigRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`${TRIGGER_BASE} ${open ? TRIGGER_OPEN : ''}`}
      >
        <Clock className={`h-4 w-4 shrink-0 text-[var(--royal-600)] ${ICON_HOVER}`} aria-hidden="true" />
        <span className="flex-1 tabular-nums">{value || '--:--'}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-300 ${EASE_OUT} motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <FloatingPanel
        open={open}
        anchorRef={trigRef}
        onClose={() => close(false)}
        panelId={`${id}-panel`}
        role="dialog"
        ariaLabel="Pilih jam"
        className={`w-[288px] ${POP_SURFACE}`}
      >
        <TimePanel value={value} onChange={onChange} onDone={() => close(true)} />
      </FloatingPanel>
    </>
  );
}

