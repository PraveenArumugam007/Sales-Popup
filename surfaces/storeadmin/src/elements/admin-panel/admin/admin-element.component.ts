import { Component, ElementRef, OnInit, ViewEncapsulation, effect, inject, input, signal, viewChild } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { ZenBasketBridge } from '../zenbasket/zenbasket-bridge';
import { FormsApiService } from './forms-api.service';
import { IconComponent } from './icon.component';
import { SiteStatusService } from './site-status.service';
import { SkeletonComponent } from './skeleton.component';
import { UiService } from './ui.service';

/** <zb-sales-popup-admin-panel>: the one shadow root and stylesheet of the admin; pages inside it have no styles of their own. */
@Component({
  selector: 'sp-admin-root',
  imports: [RouterOutlet, IconComponent, SkeletonComponent],
  encapsulation: ViewEncapsulation.ShadowDom,
  styleUrl: './admin-element.scss',
  template: `
    <div class="app">
      <!-- The plugin's own header: hidden in the editor, which has a header of its own. -->
      <header class="app-head">
        <span class="logo" aria-hidden="true"><sp-icon name="logo" [size]="20" /></span>
        <div class="brand">
          <strong>Sales Popup</strong>
          <span>Storefront popups and forms</span>
        </div>
        @if (site.status(); as status) {
          @if (!status.menu) {
            <div class="site-status"><span class="status-pill">{{ status.text }}</span></div>
          } @else {
            <div class="site-status" (focusout)="leaveMenu($event)" (keydown.escape)="closeMenu(pill)">
              <button
                #pill
                type="button"
                class="status-pill"
                [class.live]="status.live"
                aria-controls="site-menu"
                [attr.aria-expanded]="siteMenu()"
                (click)="siteMenu.set(!siteMenu())"
              >
                {{ status.text }} <sp-icon name="chevron" [size]="14" />
              </button>
              @if (siteMenu()) {
                <div class="site-menu" id="site-menu">
                  <div class="site-switch">
                    <div>
                      <strong id="site-switch-label">Show forms on my website</strong>
                      <p class="muted small">
                        {{ site.showOnWebsite() ? 'Forms that are on are shown to shoppers.' : 'No form is shown to shoppers, not even the ones that are on.' }}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      class="switch"
                      aria-labelledby="site-switch-label"
                      [attr.aria-checked]="site.showOnWebsite()"
                      [disabled]="site.saving()"
                      (click)="site.toggle()"
                    ></button>
                  </div>
                </div>
              }
            </div>
          }
        }
      </header>
      <main class="admin">
        <!-- The first page's code is still on its way: its shape shows under the header meanwhile. -->
        @if (!pageShown()) {
          <sp-skeleton kind="forms" />
        }
        <router-outlet (activate)="pageShown.set(true)" />
      </main>
    </div>
    <div class="toasts" role="status" aria-live="polite">
      @if (ui.toast(); as toast) {
        <p class="toast" [class.error]="toast.kind === 'error'">{{ toast.message }}</p>
      }
    </div>
    <dialog #dialog aria-label="Please confirm" (close)="ui.answer(false)">
      @if (ui.question(); as question) {
        <p>{{ question.message }}</p>
        <div class="actions">
          <button type="button" (click)="ui.answer(false)">Cancel</button>
          <button type="button" class="danger" (click)="ui.answer(true)">Yes</button>
        </div>
      }
    </dialog>
  `,
})
export class AdminElementComponent implements OnInit {
  readonly apiBaseUrl = input('');

  protected readonly ui = inject(UiService);
  protected readonly site = inject(SiteStatusService);
  /** The status in the header opens the plugin-wide switch. */
  protected readonly siteMenu = signal(false);
  /** A page is in the outlet (the first one has loaded). */
  protected readonly pageShown = signal(false);
  private readonly api = inject(FormsApiService);
  private readonly bridge = inject(ZenBasketBridge);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => this.api.baseUrl.set(this.apiBaseUrl()));
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.ui.question() && !dialog.open) dialog.showModal();
      if (!this.ui.question() && dialog.open) dialog.close();
    });
  }

  ngOnInit(): void {
    this.api.baseUrl.set(this.apiBaseUrl());
    this.bridge.attach(this.host.nativeElement);
    void this.router.navigateByUrl('/forms');
    void this.site.load();
  }

  /** Focus went somewhere outside the status and its menu (a click elsewhere, Tab past the switch). */
  protected leaveMenu(event: FocusEvent): void {
    const to = event.relatedTarget as Node | null;
    if (!to || !(event.currentTarget as HTMLElement).contains(to)) this.siteMenu.set(false);
  }

  protected closeMenu(pill: HTMLButtonElement): void {
    if (!this.siteMenu()) return;
    this.siteMenu.set(false);
    pill.focus();
  }
}
