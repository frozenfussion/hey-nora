// The three stops share one continuous zoom coordinate. Scroll and pinch preserve
// their intermediate position when the page is reopened or the viewport resizes.
export class StageView {
  zoom = 1;
  constructor(host: HTMLElement) {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.views button')];
    const select = (zoom: number) => {
      this.zoom = Math.min(2, Math.max(0, zoom));
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === Math.round(this.zoom))));
      localStorage.setItem('nora-view', String(this.zoom));
    };
    const saved = localStorage.getItem('nora-view');
    select(saved && Number.isFinite(Number(saved)) ? Number(saved) : 1);
    buttons.forEach((button, i) => { button.onclick = () => select(i); });
    host.addEventListener('wheel', (event) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? host.clientHeight : 1;
      select(this.zoom - event.deltaY * unit * 0.0025);
    }, { passive: false });

    const touches = new Map<number, PointerEvent>();
    const span = () => {
      const [a, b] = touches.values();
      return touches.size === 2 ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
    };
    host.onpointerdown = (event) => {
      if (event.pointerType !== 'touch') return;
      host.setPointerCapture(event.pointerId);
      touches.set(event.pointerId, event);
    };
    host.onpointermove = (event) => {
      if (!touches.has(event.pointerId)) return;
      const before = span();
      touches.set(event.pointerId, event);
      const after = span();
      if (before > 1 && after > 1) select(this.zoom + 1.5 * Math.log(after / before));
    };
    host.onlostpointercapture = host.onpointercancel = host.onpointerup = (event) => {
      touches.delete(event.pointerId);
    };
  }
}
