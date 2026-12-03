(() => {
  'use strict';

  const picker = document.getElementById('country-select');
  const selection = document.getElementById('country-selection');
  const map = document.getElementById('world-map');
  const mapView = document.getElementById('map-view');
  const viewport = document.getElementById('map-viewport');
  const liveControls = document.getElementById('map-live-controls');
  const stage = document.getElementById('map-stage');
  const tooltip = document.getElementById('map-tooltip');
  const zoomIn = document.getElementById('map-zoom-in');
  const zoomOut = document.getElementById('map-zoom-out');
  const reset = document.getElementById('map-reset');
  const visitedButtons = document.querySelectorAll('[data-select-country]');
  const shapes = new Map();
  const countries = new Map();
  const pointers = new Map();
  if (!window.PointerEvent || !map.viewBox.baseVal.width) return;
  const { x: originalX, y: originalY, width: originalWidth, height: originalHeight } = map.viewBox.baseVal;
  const maxZoom = 8;
  const zoomStep = 1.4;
  let zoom = 1;
  let viewX = originalX;
  let viewY = originalY;
  let suppressCountryClick = false;
  let selected = '';
  let hoverTarget = null;
  let hoveredCode = '';

  for (const shape of map.querySelectorAll('[data-map-country]')) {
    const code = shape.dataset.mapCountry;
    if (!shapes.has(code)) shapes.set(code, []);
    shapes.get(code).push(shape);
  }

  for (const option of picker.options) {
    if (option.value) {
      countries.set(option.value, {
        name: option.textContent.trim(),
        visited: option.hasAttribute('data-visited'),
      });
    }
  }

  function setShapeState(code, className, active) {
    for (const shape of shapes.get(code) || []) {
      shape.classList.toggle(className, active);
    }
  }

  function selectCountry(code) {
    if (code && !countries.has(code)) return;

    setShapeState(selected, 'is-selected', false);
    selected = code;
    setShapeState(selected, 'is-selected', true);
    picker.value = code;

    for (const button of visitedButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.selectCountry === code));
    }

    const country = countries.get(code);
    selection.textContent = country ? `${country.name}${country.visited ? ' · Visited' : ''}` : '';
  }

  function setHovered(code) {
    if (code === hoveredCode) return;
    setShapeState(hoveredCode, 'is-hovered', false);
    hoveredCode = code;
    setShapeState(hoveredCode, 'is-hovered', true);
  }

  function hideTooltip() {
    tooltip.hidden = true;
    setHovered('');
  }

  function showTooltip(event) {
    const country = event.target.closest('[data-map-country]');
    if (country !== hoverTarget) {
      hoverTarget = country;
      if (country) {
        const code = country.dataset.mapCountry;
        tooltip.textContent = countries.get(code).name;
        tooltip.hidden = false;
        setHovered(code);
      } else {
        hideTooltip();
      }
    }
    if (tooltip.hidden) return;

    const bounds = stage.getBoundingClientRect();
    const x = Math.min(Math.max(4, event.clientX - bounds.left + 12), bounds.width - tooltip.offsetWidth - 4);
    const above = event.clientY - bounds.top - tooltip.offsetHeight - 8;
    const y = above > 4 ? above : event.clientY - bounds.top + 14;
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function setView(nextZoom, x, y) {
    const width = originalWidth / nextZoom;
    const height = originalHeight / nextZoom;
    x = clamp(x, originalX, originalX + originalWidth - width);
    y = clamp(y, originalY, originalY + originalHeight - height);
    if (nextZoom === zoom && x === viewX && y === viewY) return false;

    zoom = nextZoom;
    viewX = x;
    viewY = y;
    map.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
    map.classList.toggle('is-zoomed', zoom > 1);
    zoomIn.disabled = zoom === maxZoom;
    zoomOut.disabled = reset.disabled = zoom === 1;
    hoverTarget = null;
    hideTooltip();
    return true;
  }

  // Keep the same world point under the cursor or moving pinch midpoint.
  function moveView(from, to, factor = 1) {
    const nextZoom = clamp(zoom * factor, 1, maxZoom);
    const box = map.getBoundingClientRect();
    const position = (point) => ({ x: (point.x - box.left) / box.width, y: (point.y - box.top) / box.height });
    const before = position(from);
    const after = position(to);
    const x = viewX + originalWidth * (before.x / zoom - after.x / nextZoom);
    const y = viewY + originalHeight * (before.y / zoom - after.y / nextZoom);
    return setView(nextZoom, x, y);
  }

  function zoomFromCenter(factor) {
    const box = map.getBoundingClientRect();
    const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    moveView(center, center, factor);
  }

  function resetView() {
    setView(1, originalX, originalY);
  }

  function pinchGeometry() {
    const [first, second] = pointers.values();
    return {
      center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      distance: Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)),
    };
  }

  function beginDrag() {
    suppressCountryClick = true;
    map.classList.add('is-dragging');
    hoverTarget = null;
    hideTooltip();
  }

  function onPointerDown(event) {
    if (event.button !== 0 || pointers.size === 2) return;
    if (!pointers.size) suppressCountryClick = false;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      beginDrag();
      for (const id of pointers.keys()) map.setPointerCapture(id);
    }
  }

  function onPointerMove(event) {
    const before = pointers.get(event.pointerId);
    if (!before) {
      if (!pointers.size && event.pointerType !== 'touch') showTooltip(event);
      return;
    }

    const after = { x: event.clientX, y: event.clientY };
    if (pointers.size === 2) {
      const previous = pinchGeometry();
      pointers.set(event.pointerId, after);
      const current = pinchGeometry();
      moveView(previous.center, current.center, current.distance / previous.distance);
      return;
    }

    if (!suppressCountryClick) {
      if (Math.hypot(after.x - before.x, after.y - before.y) < 5) return;
      beginDrag();
      map.setPointerCapture(event.pointerId);
    }
    pointers.set(event.pointerId, after);
    moveView(before, after);
  }

  function endPointer(event) {
    if (pointers.delete(event.pointerId) && !pointers.size) map.classList.remove('is-dragging');
  }

  picker.addEventListener('change', () => selectCountry(picker.value));
  for (const button of visitedButtons) {
    button.addEventListener('click', () => selectCountry(button.dataset.selectCountry));
  }
  zoomIn.addEventListener('click', () => zoomFromCenter(zoomStep));
  zoomOut.addEventListener('click', () => zoomFromCenter(1 / zoomStep));
  reset.addEventListener('click', resetView);

  map.addEventListener('click', (event) => {
    if (suppressCountryClick) return;
    const country = event.target.closest('[data-map-country]');
    if (country) selectCountry(country.dataset.mapCountry);
  });

  map.addEventListener('pointerdown', onPointerDown);
  map.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  map.addEventListener('lostpointercapture', (event) => {
    if (event.target === map) endPointer(event);
  });
  map.addEventListener('wheel', (event) => {
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? map.clientHeight : 1;
    const delta = clamp(event.deltaY * unit, -250, 250);
    const point = { x: event.clientX, y: event.clientY };
    if (moveView(point, point, Math.exp(-delta * 0.0025)) || event.ctrlKey) event.preventDefault();
  }, { passive: false });
  map.addEventListener('keydown', (event) => {
    const stepX = originalWidth / zoom * 0.15;
    const stepY = originalHeight / zoom * 0.15;
    switch (event.key) {
      case '+':
      case '=': zoomFromCenter(zoomStep); break;
      case '-': zoomFromCenter(1 / zoomStep); break;
      case 'Home': resetView(); break;
      case 'ArrowLeft': setView(zoom, viewX - stepX, viewY); break;
      case 'ArrowRight': setView(zoom, viewX + stepX, viewY); break;
      case 'ArrowUp': setView(zoom, viewX, viewY - stepY); break;
      case 'ArrowDown': setView(zoom, viewX, viewY + stepY); break;
      default: return;
    }
    event.preventDefault();
  });

  map.addEventListener('pointerleave', () => {
    hoverTarget = null;
    hideTooltip();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hideTooltip();
  });

  mapView.classList.add('is-live');
  liveControls.hidden = false;
  viewport.removeAttribute('tabindex');
  viewport.removeAttribute('role');
  viewport.removeAttribute('aria-label');
  viewport.removeAttribute('aria-describedby');
  map.setAttribute('tabindex', '0');
  map.setAttribute('aria-describedby', 'map-help');
})();
