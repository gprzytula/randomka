import { signal } from '@preact/signals';

/** True while a card-to-sheet view transition runs: the sheet names its emoji/body for the transition. */
export const morphing = signal(false);

type VT = { finished: Promise<void> };
type VTDoc = Document & { startViewTransition?: (cb: () => Promise<void> | void) => VT };

/** Run `open` (which must navigate to the sheet) as a view transition morphing `el` into the sheet's emoji. */
export function morphOpen(el: HTMLElement | null, open: () => void): void {
  const doc = document as VTDoc;
  if (!el || !doc.startViewTransition || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return open();
  el.style.viewTransitionName = 'place-emoji';
  const tr = doc.startViewTransition(async () => {
    // the old state is captured by now: free the name so only the sheet's emoji carries it
    el.style.viewTransitionName = '';
    morphing.value = true;
    open();
    // requestAnimationFrame does not fire inside the update callback, so wait for the Preact render
    await new Promise((r) => setTimeout(r, 60));
  });
  const done = () => { el.style.viewTransitionName = ''; morphing.value = false; };
  tr.finished.then(done, done);
}
