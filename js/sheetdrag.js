// Dragging the bottom sheet by its handle: down closes it, up makes it tall, a small move springs back.
// The handle is also a button, so the keyboard and screen readers can make the sheet tall.
export function makeDraggable(sheet, handle, { onClose, enabled = () => true }) {
  let from = null;
  const settle = () => { sheet.style.transition = ''; sheet.style.transform = ''; };
  handle.addEventListener('pointerdown', (e) => {
    if (!enabled() || (e.button !== undefined && e.button !== 0)) return;
    from = { id: e.pointerId, y: e.clientY, t: e.timeStamp, dy: 0 };
    handle.setPointerCapture?.(e.pointerId);
    sheet.style.transition = 'none';
  });
  handle.addEventListener('pointermove', (e) => {
    if (!from || e.pointerId !== from.id) return;
    from.dy = e.clientY - from.y;
    sheet.style.transform = `translateY(${from.dy > 0 ? from.dy : from.dy / 6}px)`;
  });
  const end = (e) => {
    if (!from || e.pointerId !== from.id) return;
    const { dy, t } = from, v = dy / Math.max(1, e.timeStamp - t); // px per ms
    from = null;
    settle();
    if (e.type === 'pointercancel') return;
    if (dy > 110 || (dy > 30 && v > 0.6)) {
      if (sheet.classList.contains('tall') && dy < 260 && v < 1.2) sheet.classList.remove('tall');
      else onClose();
    } else if (dy < -30) sheet.classList.add('tall');
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sheet.classList.toggle('tall'); } });
}
