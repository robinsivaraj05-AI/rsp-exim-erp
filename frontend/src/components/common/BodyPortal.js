import { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';

// Renders pop-ups on the page body. Inside SharePoint the ERP sits in a
// scrolling web part that clips fixed overlays, and its styles only apply
// under .erp-root, so the holder carries that class too.
export default function BodyPortal({ children }) {
  const host = useMemo(() => {
    const d = document.createElement('div');
    d.className = 'erp-root erp-portal';
    d.style.cssText = 'height:0;overflow:visible;position:static';
    return d;
  }, []);
  useEffect(() => {
    document.body.appendChild(host);
    return () => host.remove();
  }, [host]);
  return createPortal(children, host);
}
