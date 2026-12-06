import { Version } from '@microsoft/sp-core-library';
import {
  type IPropertyPaneConfiguration,
  PropertyPaneTextField,
  PropertyPaneToggle,
  PropertyPaneSlider,
  PropertyPaneLabel
} from '@microsoft/sp-property-pane';
import { BaseClientSideWebPart } from '@microsoft/sp-webpart-base';
import type { IReadonlyTheme } from '@microsoft/sp-component-base';
import { escape } from '@microsoft/sp-lodash-subset';

import styles from './RspEximErpWebPart.module.scss';
import * as strings from 'RspEximErpWebPartStrings';

export interface IRspEximErpWebPartProps {
  // Built-in ERP (default): runs inside this web part, data in SharePoint lists
  dataSiteUrl: string;
  // Optional: show an ERP website instead (the older iframe mode)
  useExternalUrl: boolean;
  erpUrl: string;
  title: string;
  showHeader: boolean;
  fillScreen: boolean;
  height: number;
}

// Runs the RSP EXIM ERP (HR & Payroll) inside a SharePoint page, a full-page
// SharePoint app or a Teams tab. The ERP's screens and business rules run in
// the browser; its data is kept in SharePoint lists on this site. The person's
// SharePoint sign-in is their ERP sign-in, and SharePoint groups decide what
// they can do. No server or Azure subscription is needed.
export default class RspEximErpWebPart extends BaseClientSideWebPart<IRspEximErpWebPartProps> {
  private _unmount: (() => void) | undefined;

  public render(): void {
    this._dispose();
    // In Teams there's no page around the web part, so always fill the space
    const fill = this.properties.fillScreen || this.context.sdks.microsoftTeams !== undefined;

    if (this.properties.useExternalUrl) {
      this._renderFrame(fill);
      return;
    }

    const title = escape(this.properties.title || 'RSP EXIM ERP');
    this.domElement.innerHTML = `
      <section class="${styles.rspEximErp}">
        ${this.properties.showHeader ? `
        <header class="${styles.header}">
          <div class="${styles.brand}">
            <span class="${styles.logo}" aria-hidden="true">RSP</span>
            <span class="${styles.title}">${title}</span>
          </div>
        </header>` : ''}
        <div data-role="erp"><div class="${styles.loading}" style="position:static;padding:40px">${escape(strings.Loading)}</div></div>
      </section>`;
    const target = this.domElement.querySelector('[data-role="erp"]') as HTMLElement;
    const siteUrl = this._dataSite();

    // The ERP is a separate script file in the package, loaded on demand
    import(/* webpackChunkName: 'rsp-exim-erp-app' */ './erp/erp-app.js')
      .then((erp) => {
        this._unmount = erp.mount(target, { siteUrl, height: fill ? 'fill' : (this.properties.height || 900) });
      })
      .catch((e: Error) => {
        target.innerHTML = `<div class="${styles.placeholder}"><h2>${escape(strings.LoadFailed)}</h2><p>${escape(e.message)}</p></div>`;
      });
  }

  // The site that holds the ERP lists: this site unless another one is set
  private _dataSite(): string {
    const own = this.context.pageContext.web.absoluteUrl;
    const raw = (this.properties.dataSiteUrl || '').trim().replace(/\/$/, '');
    if (!raw) return own;
    try {
      const u = new URL(raw);
      return u.origin === new URL(own).origin ? `${u.origin}${u.pathname}` : own;
    } catch {
      return own;
    }
  }

  private _renderFrame(fill: boolean): void {
    const url = this._getSafeUrl();
    const height = fill ? 'calc(100vh - 160px)' : `${this.properties.height || 800}px`;
    if (!url) {
      this.domElement.innerHTML = `
        <section class="${styles.rspEximErp}">
          <div class="${styles.placeholder}">
            <div class="${styles.placeholderIcon}" aria-hidden="true">RSP</div>
            <h2>${escape(strings.PlaceholderTitle)}</h2>
            <p>${escape(strings.PlaceholderText)}</p>
            ${this.displayMode === 2 ? '' : `<button type="button" class="${styles.button}" data-action="configure">${escape(strings.ConfigureButton)}</button>`}
          </div>
        </section>`;
      const btn = this.domElement.querySelector('[data-action="configure"]');
      if (btn) btn.addEventListener('click', () => this.context.propertyPane.open());
      return;
    }
    const title = escape(this.properties.title || 'RSP EXIM ERP');
    this.domElement.innerHTML = `
      <section class="${styles.rspEximErp}">
        <div class="${styles.frameWrap}" style="height:${height}">
          <div class="${styles.loading}" data-role="loading">${escape(strings.Loading)}</div>
          <iframe class="${styles.frame}" src="${escape(url)}" title="${title}"
            allow="clipboard-read; clipboard-write; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe>
        </div>
      </section>`;
    const frame = this.domElement.querySelector('iframe') as HTMLIFrameElement;
    const loading = this.domElement.querySelector('[data-role="loading"]') as HTMLElement;
    frame.addEventListener('load', () => { loading.style.display = 'none'; });
  }

  // Only https addresses (or localhost for testing) are allowed in the frame
  private _getSafeUrl(): string {
    const raw = (this.properties.erpUrl || '').trim();
    if (!raw) return '';
    try {
      const u = new URL(raw);
      return u.protocol === 'https:' || u.hostname === 'localhost' ? u.toString() : '';
    } catch {
      return '';
    }
  }

  private _validateUrl(value: string): string {
    if (!value || !value.trim()) return '';
    try {
      const u = new URL(value.trim());
      return u.protocol === 'https:' || u.hostname === 'localhost' ? '' : strings.UrlMustBeHttps;
    } catch {
      return strings.UrlInvalid;
    }
  }

  private _validateDataSite(value: string): string {
    if (!value || !value.trim()) return '';
    try {
      const u = new URL(value.trim());
      return u.origin === new URL(this.context.pageContext.web.absoluteUrl).origin ? '' : strings.DataSiteSameTenant;
    } catch {
      return strings.UrlInvalid;
    }
  }

  private _dispose(): void {
    if (this._unmount) {
      this._unmount();
      this._unmount = undefined;
    }
  }

  protected onDispose(): void {
    this._dispose();
    super.onDispose();
  }

  protected onThemeChanged(currentTheme: IReadonlyTheme | undefined): void {
    if (!currentTheme) return;
    const { semanticColors } = currentTheme;
    if (semanticColors) {
      this.domElement.style.setProperty('--bodyText', semanticColors.bodyText || null);
      this.domElement.style.setProperty('--bodyBackground', semanticColors.bodyBackground || null);
      this.domElement.style.setProperty('--bodyDivider', semanticColors.bodyDivider || null);
    }
  }

  protected get dataVersion(): Version {
    return Version.parse('2.0');
  }

  protected get disableReactivePropertyChanges(): boolean {
    // Apply changes when the editor clicks "Apply", so the ERP isn't reloaded on every keystroke
    return true;
  }

  protected getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    return {
      pages: [
        {
          header: { description: strings.PropertyPaneDescription },
          groups: [
            {
              groupName: strings.BasicGroupName,
              groupFields: [
                PropertyPaneTextField('title', { label: strings.TitleFieldLabel }),
                PropertyPaneToggle('showHeader', { label: strings.ShowHeaderLabel }),
                PropertyPaneToggle('fillScreen', { label: strings.FillScreenLabel }),
                PropertyPaneSlider('height', { label: strings.HeightLabel, min: 400, max: 2000, step: 50, disabled: this.properties.fillScreen }),
              ]
            },
            {
              groupName: strings.DataGroupName,
              groupFields: [
                PropertyPaneLabel('dataInfo', { text: strings.DataInfo }),
                PropertyPaneTextField('dataSiteUrl', {
                  label: strings.DataSiteLabel,
                  description: strings.DataSiteDescription,
                  onGetErrorMessage: this._validateDataSite.bind(this),
                  deferredValidationTime: 500
                }),
              ]
            },
            {
              groupName: strings.AdvancedGroupName,
              isCollapsed: true,
              groupFields: [
                PropertyPaneToggle('useExternalUrl', { label: strings.UseExternalUrlLabel }),
                PropertyPaneTextField('erpUrl', {
                  label: strings.ErpUrlFieldLabel,
                  description: strings.ErpUrlFieldDescription,
                  disabled: !this.properties.useExternalUrl,
                  onGetErrorMessage: this._validateUrl.bind(this),
                  deferredValidationTime: 500
                })
              ]
            }
          ]
        }
      ]
    };
  }
}
