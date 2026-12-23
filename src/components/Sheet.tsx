import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/** Panneau qui monte du bas de l'écran */
export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  // Clavier et lecteur d'écran : la fiche prend le focus, puis le rend au mot touché
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const from = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => from?.focus?.({ preventScroll: true });
  }, [open]);
  return (
    <>
      <div class={`sheet-backdrop ${open ? 'open' : ''}`} onClick={onClose} />
      <div class={`sheet ${open ? 'open' : ''}`} role="dialog" aria-modal="true" aria-label="Fiche" aria-hidden={!open} tabIndex={-1} ref={ref}>
        <div class="sheet-handle" onClick={onClose} />
        {children}
      </div>
    </>
  );
}
