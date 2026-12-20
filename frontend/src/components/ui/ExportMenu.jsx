import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';

// Tombol ekspor yang "membuka" jadi dua pilihan (CSV | PDF) di tempat yang sama.
//   Desktop : hover (atau fokus keyboard) -> tombol memanjang jadi segmented control.
//   Mobile  : tap tombol -> memanjang; tap di luar / pilih salah satu -> menutup.
// Animasi: lebar dianimasikan lewat grid-template-columns (0fr <-> 1fr) sehingga tidak perlu
// mengukur lebar konten; label "Ekspor" menyusut sementara pilihan tumbuh pada waktu yang sama.

const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EASE_MORPH = 'cubic-bezier(0.32, 0.72, 0, 1)'; // sama dengan --ease-toggle
const WIDTH_MS = 460;
const CLOSE_DELAY_MS = 140; // jeda sebelum menutup saat kursor keluar, mencegah berkedip

const prefersReducedMotion = () =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const focusInset =
    'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--royal-500)]';

export default function ExportMenu({ onCsv, onPdf, label = 'Ekspor', ariaLabel = 'Pilih format unduhan', className = '' }) {
    const [open, setOpen] = useState(false);
    const rootRef = useRef(null);
    const triggerRef = useRef(null);
    const closeTimer = useRef(0);
    const modality = useRef('pointer'); // 'pointer' | 'mouse' | 'key'
    const panelId = useId();
    const noMotion = prefersReducedMotion();

    const clearTimer = () => window.clearTimeout(closeTimer.current);
    useEffect(() => clearTimer, []);

    const close = useCallback(() => {
        clearTimer();
        setOpen(false);
    }, []);

    // Tap / klik di luar menutup.
    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => {
            if (!rootRef.current?.contains(e.target)) close();
        };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [open, close]);

    // Hover hanya berlaku untuk mouse; sentuhan memakai tap.
    const onPointerEnter = (e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimer();
        setOpen(true);
    };
    const onPointerLeave = (e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimer();
        closeTimer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
    };

    const onTriggerClick = () => {
        // Mouse sudah membuka lewat hover; klik tidak boleh langsung menutupnya lagi.
        if (modality.current === 'mouse') setOpen(true);
        else setOpen((o) => !o);
    };

    const onKeyDown = (e) => {
        modality.current = 'key';
        if (e.key === 'Escape' && open) {
            e.stopPropagation();
            close();
            triggerRef.current?.focus();
        }
    };

    // Keyboard: menutup saat fokus keluar. (Tidak dipakai untuk pointer, karena Safari tidak memfokuskan tombol saat diklik.)
    const onBlur = (e) => {
        if (modality.current !== 'key') return;
        if (!rootRef.current?.contains(e.relatedTarget)) close();
    };

    const pick = (fn) => () => {
        close();
        fn?.();
    };

    const dur = noMotion ? '0ms' : `${WIDTH_MS}ms`;
    const grid = (opened) => ({
        display: 'grid',
        gridTemplateColumns: opened ? '1fr' : '0fr',
        transition: `grid-template-columns ${dur} ${EASE_MORPH}`
    });
    // Item pilihan masuk berurutan (stagger) saat membuka, serentak saat menutup.
    const itemStyle = (i) => ({
        opacity: open ? 1 : 0,
        transform: open ? 'none' : 'translateX(-6px)',
        transition: noMotion
            ? 'none'
            : `opacity ${open ? 260 : 140}ms ease ${open ? 40 + i * 55 : 0}ms, transform 420ms ${EASE_OUT} ${open ? 40 + i * 55 : 0}ms, background-color 150ms ease`
    });

    const optionCls = `inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 text-xs font-medium text-[var(--royal-600)] transition-colors hover:bg-[var(--royal-50)] active:bg-[var(--royal-100)] max-sm:px-3 ${focusInset}`;

    return (
        <div
            ref={rootRef}
            role="group"
            aria-label={ariaLabel}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            onPointerDown={(e) => {
                modality.current = e.pointerType === 'mouse' ? 'mouse' : 'pointer';
            }}
            onKeyDown={onKeyDown}
            onBlur={onBlur}
            className={`relative inline-flex h-7 items-stretch overflow-hidden rounded-lg border bg-[var(--surface-card)] max-sm:h-8 ${className}`}
            style={{
                borderColor: open ? 'var(--royal-300)' : 'var(--royal-200)',
                boxShadow: open
                    ? '0 6px 16px -8px color-mix(in srgb, var(--royal-700) 45%, transparent)'
                    : '0 0 0 0 transparent',
                transition: noMotion ? 'none' : `border-color 240ms ease, box-shadow 320ms ease`
            }}
        >
            {/* Tombol utama: ikon tetap, label menyusut saat pilihan muncul */}
            <button
                ref={triggerRef}
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={onTriggerClick}
                className={`inline-flex cursor-pointer items-center pl-2.5 pr-2.5 text-xs font-medium text-[var(--royal-600)] transition-colors hover:bg-[var(--royal-50)] max-sm:pl-3 ${focusInset}`}
                style={{ paddingRight: open ? '0.5rem' : '0.625rem', transition: noMotion ? 'none' : `padding ${dur} ${EASE_MORPH}, background-color 150ms ease` }}
            >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span style={grid(!open)}>
                    <span
                        className="min-w-0 overflow-hidden whitespace-nowrap"
                        style={{ opacity: open ? 0 : 1, transition: noMotion ? 'none' : `opacity ${open ? 140 : 260}ms ease ${open ? 0 : 160}ms` }}
                    >
                        <span className="pl-1.5">{label}</span>
                    </span>
                </span>
            </button>

            {/* Pilihan CSV | PDF */}
            <div id={panelId} style={grid(open)} aria-hidden={!open}>
                <div className="flex min-w-0 items-stretch overflow-hidden">
                    <span aria-hidden="true" className="my-1.5 w-px shrink-0 bg-[var(--royal-100)]" />
                    <button
                        type="button"
                        tabIndex={open ? 0 : -1}
                        onClick={pick(onCsv)}
                        className={optionCls}
                        style={itemStyle(0)}
                    >
                        <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                        CSV
                    </button>
                    <span aria-hidden="true" className="my-1.5 w-px shrink-0 bg-[var(--royal-100)]" />
                    <button
                        type="button"
                        tabIndex={open ? 0 : -1}
                        onClick={pick(onPdf)}
                        className={optionCls}
                        style={itemStyle(1)}
                    >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        PDF
                    </button>
                </div>
            </div>
        </div>
    );
}