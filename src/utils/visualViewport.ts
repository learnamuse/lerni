/**
 * Keeps CSS custom properties `--vv-top` and `--vv-bottom` aligned with the
 * browser's visual viewport so full-screen modals and sticky action bars stay
 * reachable above on-screen keyboards (especially on iOS Safari and browsers
 * that do not shrink the layout viewport for `interactive-widget`).
 */
export function initVisualViewportInsets(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const root = document.documentElement;
  const vv = window.visualViewport;
  let lastTop = -1;
  let lastBottom = -1;
  let rafId: number | null = null;

  const update = () => {
    rafId = null;
    if (!vv || vv.scale > 1.01) {
      if (lastTop !== 0) {
        root.style.setProperty('--vv-top', '0px');
        lastTop = 0;
      }
      if (lastBottom !== 0) {
        root.style.setProperty('--vv-bottom', '0px');
        lastBottom = 0;
      }
      return;
    }

    const top = Math.max(0, Math.round(vv.offsetTop));
    const bottom = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));

    if (top !== lastTop) {
      root.style.setProperty('--vv-top', `${top}px`);
      lastTop = top;
    }
    if (bottom !== lastBottom) {
      root.style.setProperty('--vv-bottom', `${bottom}px`);
      lastBottom = bottom;
    }
  };

  const scheduleUpdate = () => {
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(update);
  };

  update();

  vv?.addEventListener('resize', scheduleUpdate);
  vv?.addEventListener('scroll', scheduleUpdate);
  window.addEventListener('resize', scheduleUpdate);
  window.addEventListener('orientationchange', scheduleUpdate);
  window.addEventListener('focusout', scheduleUpdate);

  return () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
    }
    vv?.removeEventListener('resize', scheduleUpdate);
    vv?.removeEventListener('scroll', scheduleUpdate);
    window.removeEventListener('resize', scheduleUpdate);
    window.removeEventListener('orientationchange', scheduleUpdate);
    window.removeEventListener('focusout', scheduleUpdate);
    root.style.setProperty('--vv-top', '0px');
    root.style.setProperty('--vv-bottom', '0px');
  };
}
