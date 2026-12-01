import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';

/** Panneau qui monte du bas de l'écran */
export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <>
      <div class={`sheet-backdrop ${open ? 'open' : ''}`} onClick={onClose} />
      <div class={`sheet ${open ? 'open' : ''}`} role="dialog" aria-modal="true">
        <div class="sheet-handle" onClick={onClose} />
        {children}
      </div>
    </>
  );
}
