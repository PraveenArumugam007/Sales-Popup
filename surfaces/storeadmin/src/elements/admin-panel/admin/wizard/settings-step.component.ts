import { Component, computed, input, output } from '@angular/core';
import { EMAIL_PLACEHOLDER, type FormDefinition, type FormSettings } from '@shared/forms/models/form.models';
import { FormPreviewComponent } from '../form-preview.component';

export const AFTER_LABELS: Record<FormSettings['afterSubmit'], string> = {
  success: 'Show success screen',
  redirect: 'Redirect to another page',
  hide: 'Hide the form',
  reload: 'Reload form',
};

@Component({
  selector: 'sp-settings-step',
  imports: [FormPreviewComponent],
  template: `
    @let s = definition().settings;
    @if (definition().type === 'notification') {
      <div class="step-body">
        <section class="card">
          <h2>Dismissal &amp; action</h2>
          <p>A notification collects no customer details, so it has no submission settings and no success page.</p>
          <p class="notice">Its button and link are set in the Design step. The close icon dismisses it.</p>
        </section>
      </div>
    } @else {
      <div class="builder">
        <aside class="panel editor-panel" aria-label="Settings">
          <section class="panel-section">
            <h2>After successful submission</h2>
            <label>
              Primary action
              <select (change)="setAfter($event)">
                @for (option of afterOptions; track option[0]) {
                  <option [value]="option[0]" [selected]="option[0] === s.afterSubmit" [disabled]="hasWheel() && option[0] !== 'success'">
                    {{ option[1] }}
                  </option>
                }
              </select>
            </label>
            @if (hasWheel()) {
              <p class="notice" [class.error-text]="s.afterSubmit !== 'success'">
                This form has a wheel of fortune. The prize it lands on is shown on the success screen, so
                {{ s.afterSubmit === 'success' ? 'that is the only action.' : 'choose "Show success screen" to save it.' }}
              </p>
            }
            @if (s.afterSubmit === 'redirect') {
              <label>
                Page to open (https address or a path such as /products)
                <input type="text" [value]="s.redirectUrl" (input)="changed.emit({ redirectUrl: text($event).trim() })" />
              </label>
            }
          </section>

          <section class="panel-section">
            <h2>Re-engagement</h2>
            @if (hasWheel()) {
              <label class="check">
                <input
                  type="checkbox"
                  [checked]="s.oneSpinPerEmail !== false"
                  aria-describedby="one-spin-hint"
                  (change)="changed.emit({ oneSpinPerEmail: s.oneSpinPerEmail === false })"
                />
                One spin per email
              </label>
              <small class="hint" id="one-spin-hint">An email that has already spun the wheel is shown its earlier prize again, in any browser.</small>
            }
            <label class="check">
              <input type="checkbox" [checked]="s.blockExisting" (change)="changed.emit({ blockExisting: !s.blockExisting })" />
              Do not accept an email this store has already collected
            </label>
            @if (s.blockExisting) {
              <label>
                Validation message
                <input type="text" maxlength="200" [value]="s.existingMessage" (input)="changed.emit({ existingMessage: text($event) })" aria-describedby="existing-hint" />
              </label>
              <small class="hint" id="existing-hint">Write {{ emailPlaceholder }} where the shopper's email should appear.</small>
            }
            <p class="notice">By default the form is visible to all visitors in your store.</p>
          </section>

          <section class="panel-section">
            <h2>Limitation</h2>
            <label class="check">
              <input
                type="checkbox"
                [checked]="s.submissionLimit !== null"
                (change)="changed.emit({ submissionLimit: s.submissionLimit === null ? 100 : null })"
              />
              Set submission limit
            </label>
            @if (s.submissionLimit !== null) {
              <label>
                Number of submissions
                <input type="number" min="1" step="1" [value]="s.submissionLimit" (input)="changed.emit({ submissionLimit: limit($event) })" />
              </label>
            }
          </section>
          @if (s.afterSubmit === 'success') {
            <p class="muted small">The preview shows the success screen. Edit it in the Design step, on the {{ hasWheel() ? 'Winning' : 'Thank you' }} page.</p>
            @if (hasWheel()) {
              <p class="muted small">The prize the wheel lands on, and its coupon code, are shown at the top of it.</p>
            }
          }
        </aside>
        <section class="canvas" aria-label="Success preview">
          @if (s.afterSubmit === 'success') {
            <sp-form-preview [definition]="definition()" page="thankYou" [live]="true" />
          } @else {
            <div class="canvas-note">
              <p class="notice">{{ other() }}</p>
            </div>
          }
        </section>
      </div>
    }
  `,
})
export class SettingsStepComponent {
  readonly definition = input.required<FormDefinition>();
  readonly changed = output<Partial<FormSettings>>();

  protected readonly afterOptions = Object.entries(AFTER_LABELS);
  protected readonly emailPlaceholder = EMAIL_PLACEHOLDER;
  /** A wheel's prize is shown on the success screen, so that is the only action after a spin. */
  protected readonly hasWheel = computed(() => this.definition().design.subscribe.some((b) => b.kind === 'wheel'));
  protected readonly other = computed(() => {
    const { afterSubmit, redirectUrl } = this.definition().settings;
    if (afterSubmit === 'redirect') return redirectUrl ? `The shopper is taken to ${redirectUrl}.` : 'The shopper is taken to the page you enter.';
    return afterSubmit === 'hide' ? 'The popup closes.' : 'The form is emptied and can be filled in again.';
  });

  protected setAfter(event: Event): void {
    this.changed.emit({ afterSubmit: this.text(event) as FormSettings['afterSubmit'] });
  }
  protected text(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
  /** Empty is kept as NaN, so the wizard can ask for a value instead of inventing one. */
  protected limit(event: Event): number {
    const value = this.text(event);
    return value === '' ? NaN : Number(value);
  }
}
