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

  const size = () => {
    if (height === 'fill') {
      const top = host.getBoundingClientRect().top + window.scrollY;
      host.style.height = `${Math.max(560, window.innerHeight - Math.max(0, top - window.scrollY) - 8)}px`;
    } else {
      host.style.height = `${Number(height) || 800}px`;
    }
  };
  size();
  window.addEventListener('resize', size);

  const reactRoot = createRoot(root);
  reactRoot.render(<SharePointApp siteUrl={siteUrl} preview={preview} previewUser={previewUser} seedDemo={seedDemo} />);

  return function unmount() {
    window.removeEventListener('resize', size);
    reactRoot.unmount();
    element.innerHTML = '';
  };
}

export { seedDemoData } from './demoData';
