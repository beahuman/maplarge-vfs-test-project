/**
 * Makes a floating panel or toolbar draggable by a grip handle.
 * Converts CSS right/bottom/transform alignment into explicit left/top on first drag
 * and clamps the panel within the viewport.
 */
export function makeDraggable(panelEl, handleEl) {
  if (!panelEl || !handleEl) return;
  handleEl.style.cursor = 'grab';
  handleEl.setAttribute('title', handleEl.getAttribute('title') || 'Drag to reposition');

  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;
  let dragging = false;

  const onMouseMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const rect = panelEl.getBoundingClientRect();
    const maxL = Math.max(0, window.innerWidth - rect.width);
    const maxT = Math.max(0, window.innerHeight - rect.height);
    const nextLeft = Math.max(0, Math.min(maxL, origLeft + dx));
    const nextTop = Math.max(0, Math.min(maxT, origTop + dy));
    panelEl.style.left = `${nextLeft}px`;
    panelEl.style.top = `${nextTop}px`;
  };

  const onMouseUp = () => {
    if (!dragging) return;
    dragging = false;
    handleEl.style.cursor = 'grab';
    document.body.style.userSelect = '';
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
  };

  handleEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('button, input, select, a, label') && e.target.closest('button, input, select, a, label') !== handleEl) return;
    e.preventDefault();
    const rect = panelEl.getBoundingClientRect();
    const parentRect = panelEl.offsetParent ? panelEl.offsetParent.getBoundingClientRect() : { left: 0, top: 0 };
    const isFixed = getComputedStyle(panelEl).position === 'fixed';
    origLeft = isFixed ? rect.left : rect.left - parentRect.left;
    origTop = isFixed ? rect.top : rect.top - parentRect.top;

    if (!isFixed) panelEl.style.position = 'fixed';
    origLeft = rect.left;
    origTop = rect.top;
    panelEl.style.left = `${origLeft}px`;
    panelEl.style.top = `${origTop}px`;
    panelEl.style.right = 'auto';
    panelEl.style.bottom = 'auto';
    panelEl.style.margin = '0';
    panelEl.style.transform = 'none';
    panelEl.style.width = `${rect.width}px`;
    panelEl.style.height = `${rect.height}px`;

    startX = e.clientX;
    startY = e.clientY;
    dragging = true;
    handleEl.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  });
}
