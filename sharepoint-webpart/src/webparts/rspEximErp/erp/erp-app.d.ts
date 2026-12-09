// Types for the ERP bundle built by frontend/scripts/build-sharepoint.js
export interface IErpMountOptions {
  siteUrl: string;
  height?: number | 'fill';
}
export function mount(element: HTMLElement, options: IErpMountOptions): () => void;
