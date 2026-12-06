import { Version } from '@microsoft/sp-core-library';
import {
  type IPropertyPaneConfiguration,
  PropertyPaneTextField,
  PropertyPaneToggle,
  PropertyPaneSlider
} from '@microsoft/sp-property-pane';
import { BaseClientSideWebPart } from '@microsoft/sp-webpart-base';
import type { IReadonlyTheme } from '@microsoft/sp-component-base';
import { escape } from '@microsoft/sp-lodash-subset';

import styles from './RspEximErpWebPart.module.scss';
import * as strings from 'RspEximErpWebPartStrings';

export interface IRspEximErpWebPartProps {
  erpUrl: string;
  title: string;
  showHeader: boolean;
  fillScreen: boolean;
  height: number;
}

// Shows the RSP EXIM ERP (hosted on Azure Static Web Apps) inside a SharePoint
// page, a full-page SharePoint app, or a Teams tab. Sign-in is handled by the
// ERP itself ("Sign in with Microsoft").
export default class RspEximErpWebPart extends BaseClientSideWebPart<IRspEximErpWebPartProps> {

  public render(): void {
    const url = this._getSafeUrl();
    // In Teams there's no page around the web part, so always fill the space
    const fill = this.properties.fillScreen || this.context.sdks.microsoftTeams !== undefined;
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
        ${this.properties.showHeader ? `
        <header class="${styles.header}">
          <div class="${styles.brand}">
            <span class="${styles.logo}" aria-hidden="true">RSP</span>
            <span class="${styles.title}">${title}</span>
          </div>
          <div class="${styles.actions}">
            <button type="button" class="${styles.linkButton}" data-action="reload" title="${escape(strings.ReloadButton)}">&#x21bb; ${escape(strings.ReloadButton)}</button>
            <a class="${styles.button}" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(strings.OpenFullScreen)} &#x2197;</a>
          </div>
        </header>` : ''}
        <div class="${styles.frameWrap}" style="height:${height}">
          <div class="${styles.loading}" data-role="loading">${escape(strings.Loading)}</div>
          <iframe
            class="${styles.frame}"
            src="${escape(url)}"
            title="${title}"
            allow="clipboard-read; clipboard-write; fullscreen; camera; geolocation"
            referrerpolicy="strict-origin-when-cross-origin"></iframe>
        </div>
      </section>`;

    const frame = this.domElement.querySelector('iframe') as HTMLIFrameElement;
    const loading = this.domElement.querySelector('[data-role="loading"]') as HTMLElement;
    frame.addEventListener('load', () => { loading.style.display = 'none'; });
    const reload = this.domElement.querySelector('[data-action="reload"]');
    if (reload) reload.addEventListener('click', () => {
      loading.style.display = '';
      frame.src = url;
    });
  }

  // Only https addresses (or localhost for testing) are allowed in the frame
  private _getSafeUrl(): string {
    const raw = (this.properties.erpUrl || '').trim();
    if (!raw) return '';
    try {
      const u = new URL(raw);
      const ok = u.protocol === 'https:' || u.hostname === 'localhost';
      return ok ? u.toString() : '';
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
    return Version.parse('1.0');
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
                PropertyPaneTextField('erpUrl', {
                  label: strings.ErpUrlFieldLabel,
                  description: strings.ErpUrlFieldDescription,
                  onGetErrorMessage: this._validateUrl.bind(this),
                  deferredValidationTime: 500
                }),
                PropertyPaneTextField('title', { label: strings.TitleFieldLabel }),
                PropertyPaneToggle('showHeader', { label: strings.ShowHeaderLabel }),
                PropertyPaneToggle('fillScreen', { label: strings.FillScreenLabel }),
                PropertyPaneSlider('height', {
                  label: strings.HeightLabel,
                  min: 400,
                  max: 2000,
                  step: 50,
                  disabled: this.properties.fillScreen
                })
              ]
            }
          ]
        }
      ]
    };
  }
}
