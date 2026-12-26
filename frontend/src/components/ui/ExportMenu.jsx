import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { EASE_MORPH, prefersReducedMotion } from '../../lib/motion';

// Tombol ekspor yang "membuka" jadi dua pilihan (CSV | PDF) di tempat yang sama.
//   Desktop : hover (atau fokus keyboard) -> tombol memanjang jadi segmented control.
//   Sentuh  : CSV | PDF langsung tampil.
// Animasi: lebar dianimasikan lewat grid-template-columns (0fr <-> 1fr) sehingga tidak perlu
// mengukur lebar konten; label "Ekspor" menyusut sementara pilihan tumbuh pada waktu yang sama.

const WIDTH_MS = 460;
const CLOSE_DELAY_MS = 140; // jeda sebelum menutup saat kursor keluar, mencegah berkedip

const focusInset =
    'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--royal-500)]';

export default function ExportMenu({ onCsv, onPdf, label = 'Ekspor', ariaLabel = 'Pilih format unduhan', className = '' }) {
    const [hoverOpen, setOpen] = useState(false);
    // Tampilan mobile (max-sm): CSV | PDF | ikon unduh langsung tampil statis.
    const [isMobile, setIsMobile] = useState(() =>
        typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 639px)').matches
    );
    useEffect(() => {
        const mq = window.matchMedia?.('(max-width: 639px)');
        if (!mq) return undefined;
        const onChange = (e) => setIsMobile(e.matches);
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);
    const open = isMobile || hoverOpen;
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
        if (!hoverOpen) return undefined;
        const onDown = (e) => {
            if (!rootRef.current?.contains(e.target)) close();
        };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [hoverOpen, close]);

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
    // order 0 = paling dekat ikon (PDF): masuk paling dulu, keluar paling akhir.
    const itemStyle = (order) => {
        const delay = open ? 40 + order * 70 : (1 - order) * 60;
        return {
            opacity: open ? 1 : 0,
            transition: noMotion
                ? 'none'
                : `opacity ${open ? 260 : 160}ms ease ${delay}ms, background-color 150ms ease`
        };
    };

    const optionCls = `inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 text-xs font-medium text-[var(--royal-600)] transition-colors hover:bg-[var(--royal-50)] active:bg-[var(--royal-100)] max-sm:px-4 ${focusInset}`;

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
            className={`relative ml-auto inline-flex h-9 items-stretch overflow-hidden rounded-lg border bg-[var(--surface-card)] max-sm:h-10 ${className}`}
            style={{
                borderColor: open ? 'var(--royal-300)' : 'var(--royal-200)',
                boxShadow: open
                    ? '0 6px 16px -8px color-mix(in srgb, var(--royal-700) 45%, transparent)'
                    : '0 0 0 0 transparent',
                transition: noMotion ? 'none' : `border-color 240ms ease, box-shadow 320ms ease`
            }}
        >
            {/* Pilihan CSV | PDF */}
            <div id={panelId} style={grid(open)} aria-hidden={!open}>
                <div className="flex min-w-0 items-stretch justify-end overflow-hidden">
                    <button
                        type="button"
                        tabIndex={open ? 0 : -1}
                        onClick={pick(onCsv)}
                        className={optionCls}
                        style={itemStyle(1)}
                    >
                        <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                        CSV
                    </button>
                    <span aria-hidden="true" className="my-1.5 w-px shrink-0 bg-[var(--royal-100)]" />
                    <button
                        type="button"
                        tabIndex={open ? 0 : -1}
                        onClick={pick(onPdf)}
                        className={optionCls}
                        style={itemStyle(0)}
                    >
                        <FileText className="h-4 w-4" aria-hidden="true" />
                        PDF
                    </button>
                    <span aria-hidden="true" className="my-1.5 w-px shrink-0 bg-[var(--royal-100)]" />
                </div>
            </div>

            <button
                ref={triggerRef}
                type="button"
                aria-label={label}
                title={open ? undefined : label}
                aria-expanded={open}
                aria-controls={panelId}
                onClick={onTriggerClick}
                className={`inline-flex w-10 shrink-0 cursor-pointer items-center justify-center text-[var(--royal-600)] transition-colors hover:bg-[var(--royal-50)] ${focusInset}`}
            >
                <Download className="h-4 w-4" aria-hidden="true" />
            </button>
        </div>
    );
}