import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { morphing } from '../lib/morph';

const prefersReducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Open sheets, topmost last: one Escape / Tab trap belongs to the top one only. */
const openSheets: object[] = [];
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Modal bottom sheet: scrim, grip, scrolling content and an optional fixed footer.
 * Closes with a slide-out animation (scrim tap, Escape, drag down or flick) and then calls `onClose` once.
 * `children` and `footer` may be functions that receive `requestClose`, to close with the animation from inside.
 */
export function BottomSheet({ onClose, label, children, footer, morph }: {
  onClose: () => void;
  label: string;
  children: ComponentChildren | ((requestClose: () => void) => ComponentChildren);
  footer?: ComponentChildren | ((requestClose: () => void) => ComponentChildren);
  /** Take part in the card-to-sheet view transition (the place sheet). */
  morph?: boolean;
}) {
  const sheet = useRef<HTMLElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const closed = useRef(false);
  const closing = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const noAnim = useRef(!!morph && morphing.value); // a view transition slides the sheet in: no second CSS entrance
  const token = useRef({});
  const opener = useRef(document.activeElement as HTMLElement | null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const finish = () => {
    clearTimeout(timer.current);
    if (closed.current) return;
    closed.current = true;
    onCloseRef.current();
  };
  /** Slide out (scrim fading), then close exactly once. */
  const requestClose = () => {
    if (closed.current || closing.current) return;
    closing.current = true;
    const el = sheet.current;
    if (!el || prefersReducedMotion()) return finish();
    el.style.transition = 'transform var(--t-med) var(--ease-out)';
    el.style.transform = 'translateY(100%)';
    if (scrim.current) { scrim.current.style.transition = 'opacity var(--t-med)'; scrim.current.style.opacity = '0'; }
    timer.current = window.setTimeout(finish, 240);
  };
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;
  useEffect(() => () => clearTimeout(timer.current), []);

  // Escape closes the top sheet only (inputs can stop the event to handle Escape themselves); Tab stays inside it
  useEffect(() => {
    const me = token.current;
    openSheets.push(me);
    const el = sheet.current!;
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (openSheets[openSheets.length - 1] !== me) return;
      if (e.key === 'Escape') return closeRef.current();
      if (e.key !== 'Tab') return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => !x.closest('[inert]') && x.getClientRects().length > 0);
      if (!items.length) { e.preventDefault(); return el.focus({ preventScroll: true }); }
      const first = items[0], last = items[items.length - 1];
      const cur = document.activeElement;
      if (!el.contains(cur) || cur === el) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      openSheets.splice(openSheets.indexOf(me), 1);
      const back = opener.current;
      if (back && back !== document.body && document.contains(back) && (!document.activeElement || document.activeElement === document.body || el.contains(document.activeElement))) back.focus({ preventScroll: true });
    };
  }, []);

  // drag from the grip, or from the content when it is scrolled to the top and pulled down (1:1 with the finger)
  useEffect(() => {
    const el = sheet.current!;
    const sc = scroller.current!;
    let st: { x0: number; y0: number; grip: boolean; drag: boolean; h: number; samples: { t: number; y: number }[] } | null = null;
    const reset = (ms: number) => {
      el.style.transition = 'transform var(--t-med) var(--ease-spring)';
      el.style.transform = 'translateY(0)';
      if (scrim.current) { scrim.current.style.transition = 'opacity var(--t-med)'; scrim.current.style.opacity = ''; }
      window.setTimeout(() => {
        if (closing.current) return;
        el.style.transition = ''; el.style.transform = '';
        if (scrim.current) scrim.current.style.transition = '';
      }, ms);
    };
    const onStart = (e: TouchEvent) => {
      st = null;
      if (closing.current || e.touches.length !== 1) return;
      const tg = e.target as Element;
      const grip = !!tg.closest('.sheet-grip');
      if (!grip && (tg.closest('input,textarea,select') || sc.scrollTop > 0)) return; // normal scrolling / editing
      const p = e.touches[0];
      st = { x0: p.clientX, y0: p.clientY, grip, drag: false, h: el.offsetHeight, samples: [{ t: e.timeStamp, y: p.clientY }] };
    };
    const onMove = (e: TouchEvent) => {
      if (!st || closing.current) return;
      const p = e.touches[0];
      if (!st.drag) {
        const dy = p.clientY - st.y0;
        if (dy <= 0) { st.y0 = p.clientY; return; } // moving up: let the content scroll
        if (!st.grip && sc.scrollTop > 0) { st = null; return; }
        if (Math.abs(p.clientX - st.x0) > dy) return;
        if (e.cancelable) e.preventDefault();
        if (dy < 6) return;
        st.drag = true;
        st.y0 = p.clientY;
        el.style.transition = 'none';
        if (scrim.current) scrim.current.style.transition = 'none';
        return;
      }
      if (e.cancelable) e.preventDefault();
      const dy = Math.max(0, p.clientY - st.y0);
      el.style.transform = `translateY(${dy}px)`;
      if (scrim.current) scrim.current.style.opacity = String(Math.max(0, 1 - dy / st.h));
      st.samples.push({ t: e.timeStamp, y: p.clientY });
      while (st.samples.length > 2 && e.timeStamp - st.samples[0].t > 80) st.samples.shift();
    };
    const onEnd = (e: TouchEvent) => {
      const s = st;
      st = null;
      if (!s || !s.drag) return;
      const last = s.samples[s.samples.length - 1];
      const first = s.samples[0];
      const dy = Math.max(0, last.y - s.y0);
      const v = (last.y - first.y) / Math.max(1, last.t - first.t); // px/ms, + = down
      if (e.type === 'touchcancel' || v < -0.5) reset(260);
      else if (dy > s.h * 0.35 || v > 0.5) closeRef.current();
      else reset(260);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  return (
    <>
      <div class="scrim" ref={scrim} onClick={requestClose} />
      <section
        ref={sheet}
        class={'sheet' + (noAnim.current ? ' no-anim' : '')}
        style={morph && morphing.value ? { viewTransitionName: 'place-sheet' } : undefined}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <div class="sheet-grip">
          <span />
        </div>
        <div class="sheet-scroll" ref={scroller}>
          {typeof children === 'function' ? children(requestClose) : children}
        </div>
        {footer && <div class="sheet-footer">{typeof footer === 'function' ? footer(requestClose) : footer}</div>}
      </section>
    </>
  );
}
