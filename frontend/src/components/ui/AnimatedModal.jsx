import { useEffect, useState } from 'react';

const EXIT_MS = 180;

/**
 * Wrapper modal yang menjaga elemen tetap ter-mount selama animasi keluar (180ms)
 * sehingga animasi in & out (fade + blur + scale) berjalan mulus.
 */
export default function AnimatedModal({
  open,
  onClose,
  backdropClassName = 'fixed inset-0 z-50 flex items-center justify-center bg-transparent p-4 backdrop-blur-[2px]',
  panelClassName = '',
  backdropAnimClass = 'modal-backdrop-smooth',
  panelAnimClass = 'modal-panel-smooth',
  ariaLabel,
  ariaLabelledBy,
  children,
}) {
  const [rendered, setRendered] = useState(open);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setLeaving(false);
      return undefined;
    }
    if (!rendered) return undefined;
    setLeaving(true);
    const timer = setTimeout(() => {
      setRendered(false);
      setLeaving(false);
    }, EXIT_MS);
    return () => clearTimeout(timer);
  }, [open, rendered]);

  if (!rendered) return null;

  return (
    <div
      className={`${backdropAnimClass} ${leaving ? 'is-leaving' : ''} ${backdropClassName}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
    >
      <div
        className={`${panelAnimClass} ${leaving ? 'is-leaving' : ''} ${panelClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

