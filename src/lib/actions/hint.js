/**
 * Accessible singleton hint tooltip.
 *
 *   <button use:hint={{ text: 'Fokusmodus beenden', shortcut: 'Esc' }}>
 *
 * - Single shared DOM node: nested or sibling hints never overlap.
 * - Hover shows after a short delay; keyboard focus-visible shows immediately.
 * - Touch pointers are ignored; pointerdown / click / contextmenu hide immediately.
 * - Global scroll/resize listeners are attached only while a tooltip is visible.
 */

const HOVER_DELAY = 350;
const HIDE_DELAY = 80;
const GAP = 8;
const TOOLTIP_ID = 'studyhub-hint-tooltip';

let tooltipEl = null;
let activeOwner = null;
let showTimer = null;
let hideTimer = null;
let listenersBound = false;

function normalize(value) {
  if (typeof value === 'string') return { text: value };
  return value || {};
}

function ensureTooltip() {
  if (tooltipEl) return tooltipEl;
  tooltipEl = document.createElement('div');
  tooltipEl.className = 'hint-tooltip';
  tooltipEl.id = TOOLTIP_ID;
  tooltipEl.setAttribute('role', 'tooltip');
  tooltipEl.hidden = true;
  document.body.appendChild(tooltipEl);
  return tooltipEl;
}

function positionFor(node, opts) {
  if (!tooltipEl || tooltipEl.hidden || !node?.isConnected) return;
  const rect = node.getBoundingClientRect();
  const tip = tooltipEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const fitsTop = rect.top >= tip.height + GAP;
  const fitsBottom = vh - rect.bottom >= tip.height + GAP;
  let placement = opts.placement || 'top';
  if (placement === 'top' && !fitsTop && fitsBottom) placement = 'bottom';
  if (placement === 'bottom' && !fitsBottom && fitsTop) placement = 'top';

  let top = placement === 'top' ? rect.top - tip.height - GAP : rect.bottom + GAP;
  let left = rect.left + rect.width / 2 - tip.width / 2;
  left = Math.max(GAP, Math.min(left, vw - tip.width - GAP));
  top = Math.max(GAP, Math.min(top, vh - tip.height - GAP));

  tooltipEl.style.top = `${Math.round(top)}px`;
  tooltipEl.style.left = `${Math.round(left)}px`;
  tooltipEl.dataset.placement = placement;
}

function renderContent(opts) {
  const el = ensureTooltip();
  el.replaceChildren();
  if (opts.text) {
    const text = document.createElement('span');
    text.textContent = opts.text;
    el.appendChild(text);
  }
  if (opts.shortcut) {
    const kbd = document.createElement('kbd');
    kbd.className = 'hint-kbd';
    kbd.textContent = opts.shortcut;
    el.appendChild(kbd);
  }
}

function onViewportChange() {
  if (activeOwner) positionFor(activeOwner.node, activeOwner.getOpts());
}

function onGlobalDismiss() {
  hideNow();
}

function bindGlobalListeners() {
  if (listenersBound) return;
  listenersBound = true;
  window.addEventListener('scroll', onViewportChange, true);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('pointerdown', onGlobalDismiss, true);
  window.addEventListener('contextmenu', onGlobalDismiss, true);
}

function unbindGlobalListeners() {
  if (!listenersBound) return;
  listenersBound = false;
  window.removeEventListener('scroll', onViewportChange, true);
  window.removeEventListener('resize', onViewportChange);
  window.removeEventListener('pointerdown', onGlobalDismiss, true);
  window.removeEventListener('contextmenu', onGlobalDismiss, true);
}

function restoreAria(owner) {
  if (!owner?.node) return;
  if (owner.previousDescribedBy) owner.node.setAttribute('aria-describedby', owner.previousDescribedBy);
  else owner.node.removeAttribute('aria-describedby');
}

export function hideNow() {
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  if (activeOwner) {
    restoreAria(activeOwner);
    activeOwner = null;
  }
  if (tooltipEl) tooltipEl.hidden = true;
  unbindGlobalListeners();
}

export function hint(node, options = {}) {
  let opts = normalize(options);
  const previousDescribedBy = node.getAttribute('aria-describedby');
  const owner = { node, previousDescribedBy, getOpts: () => opts };

  function show(immediate = false) {
    if (!opts.text) return;
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    const reveal = () => {
      if (!node.isConnected || !opts.text) return;
      if (activeOwner && activeOwner !== owner) restoreAria(activeOwner);
      activeOwner = owner;
      const el = ensureTooltip();
      renderContent(opts);
      el.hidden = false;
      node.setAttribute(
        'aria-describedby',
        previousDescribedBy ? `${previousDescribedBy} ${TOOLTIP_ID}` : TOOLTIP_ID,
      );
      positionFor(node, opts);
      bindGlobalListeners();
    };
    if (immediate) reveal();
    else showTimer = setTimeout(reveal, HOVER_DELAY);
  }

  function scheduleHide() {
    clearTimeout(showTimer);
    if (activeOwner !== owner) return;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (activeOwner === owner) hideNow();
    }, HIDE_DELAY);
  }

  const canHover = (event) =>
    event?.pointerType !== 'touch' && window.matchMedia?.('(hover: hover)').matches;

  function onEnter(event) {
    if (!canHover(event)) return;
    event.stopPropagation();
    show(false);
  }
  function onLeave() {
    scheduleHide();
  }
  function onPointerDown() {
    hideNow();
  }
  function onClick() {
    hideNow();
  }
  function onFocus() {
    if (node.matches?.(':focus-visible')) show(true);
  }
  function onBlur() {
    scheduleHide();
  }
  function onKeydown(event) {
    if (event.key === 'Escape' && activeOwner === owner) {
      event.stopPropagation();
      hideNow();
    }
  }

  node.addEventListener('pointerenter', onEnter);
  node.addEventListener('pointerleave', onLeave);
  node.addEventListener('pointerdown', onPointerDown);
  node.addEventListener('click', onClick);
  node.addEventListener('focusin', onFocus);
  node.addEventListener('focusout', onBlur);
  node.addEventListener('keydown', onKeydown);

  return {
    update(next) {
      opts = normalize(next);
      if (!opts.text) {
        if (activeOwner === owner) hideNow();
        return;
      }
      if (activeOwner === owner) {
        renderContent(opts);
        positionFor(node, opts);
      }
    },
    destroy() {
      if (activeOwner === owner) hideNow();
      node.removeEventListener('pointerenter', onEnter);
      node.removeEventListener('pointerleave', onLeave);
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('click', onClick);
      node.removeEventListener('focusin', onFocus);
      node.removeEventListener('focusout', onBlur);
      node.removeEventListener('keydown', onKeydown);
      restoreAria(owner);
    },
  };
}
