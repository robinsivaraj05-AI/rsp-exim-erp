// Entry point of the SharePoint bundle (built by scripts/build-sharepoint.js).
// The SharePoint web part calls mount(element, { siteUrl, height }).
import React from 'react';
import { createRoot } from 'react-dom/client';
import SharePointApp from './SharePointApp';
import css from 'erp-styles'; // scoped CSS text, injected by the build script

const STYLE_ID = 'rsp-exim-erp-styles';

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = css;
  document.head.appendChild(style);
}

// height: a number of pixels, or 'fill' to use the rest of the browser window
export function mount(element, { siteUrl, height = 'fill', preview = false, previewUser, seedDemo } = {}) {
  injectStyles();
  // The host is a "containing block" for position:fixed (transform), so the
  // ERP's fixed sidebar, dialogs and toasts stay inside the web part instead of
  // covering the SharePoint page.
  const host = document.createElement('div');
  host.className = 'erp-host';
  const root = document.createElement('div');
  root.className = 'erp-root';
  host.appendChild(root);
  element.innerHTML = '';
  element.appendChild(host);

  // SharePoint pages scroll inside their own container, not the window
  const scrollParent = () => {
    for (let p = host.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return null;
  };
  const size = () => {
    let h;
    if (height === 'fill') {
      // Fill from the top of the ERP (as if the page were scrolled to the top)
      // to the bottom of the visible area.
      const sp = scrollParent();
      const top = host.getBoundingClientRect().top + (sp ? sp.scrollTop : window.scrollY);
      const bottom = sp ? sp.getBoundingClientRect().bottom : window.innerHeight;
      h = Math.max(560, Math.floor(bottom - top - 8));
    } else {
      h = Number(height) || 800;
    }
    if (Math.abs((parseFloat(host.style.height) || 0) - h) > 2) {
      host.style.height = `${h}px`;
      // 1 "vh" inside the ERP = 1% of the web part, so dialogs sized in vh fit in it
      host.style.setProperty('--erp-vh', `${h / 100}px`);
    }
  };
  size();
  // The layout around the web part can change without the window resizing
  // (full-screen/focus mode, the page header collapsing, edit mode), so check
  // again regularly as well as on resize.
  window.addEventListener('resize', size);
  const timer = setInterval(size, 500);

  // Dialogs written with an inline max-height in vh (90vh, 92vh…) are sized to
  // the window, but they sit in the web part, which is shorter: SharePoint's
  // header is above it, so their top and bottom were cut off. Measure them
  // against the web part instead.
  const fitVh = (el) => {
    const v = el.style && el.style.maxHeight;
    if (v && v.includes('vh') && !v.includes('var(')) el.style.maxHeight = v.replace(/(\d*\.?\d+)vh\b/g, 'calc(var(--erp-vh, 1vh) * $1)');
  };
  const observer = new MutationObserver((changes) => {
    for (const c of changes) {
      if (c.type === 'attributes') fitVh(c.target);
      else c.addedNodes.forEach((n) => { if (n.nodeType === 1) { fitVh(n); n.querySelectorAll('[style*="vh"]').forEach(fitVh); } });
    }
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });

  const reactRoot = createRoot(root);
  reactRoot.render(<SharePointApp siteUrl={siteUrl} preview={preview} previewUser={previewUser} seedDemo={seedDemo} />);

  return function unmount() {
    window.removeEventListener('resize', size);
    clearInterval(timer);
    observer.disconnect();
    reactRoot.unmount();
    element.innerHTML = '';
  };
}

export { seedDemoData } from './demoData';
