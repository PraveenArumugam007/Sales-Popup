import { Component, input } from '@angular/core';

/** What is being loaded: the shape the placeholder takes. */
export type SkeletonKind = 'forms' | 'cards' | 'editor' | 'details';

/**
 * Grey shapes where a page's content will be, while it loads: the header is already there, the rest follows. They
 * use the page's own layout classes, so nothing jumps when the content arrives. Screen readers hear "Loading" once.
 */
@Component({
  selector: 'sp-skeleton',
  host: { class: 'skeleton', role: 'status', 'aria-busy': 'true' },
  template: `
    <span class="visually-hidden">{{ label() }}</span>
    <div aria-hidden="true">
      @switch (kind()) {
        @case ('forms') {
          <div class="page-head">
            <div><i class="sk sk-title"></i><i class="sk sk-line w-260px"></i></div>
            <div class="row"><i class="sk sk-btn"></i><i class="sk sk-btn"></i><i class="sk sk-btn"></i></div>
          </div>
          <div class="kpis">
            @for (n of four; track n) {
              <div class="card kpi"><i class="sk sk-line w-50"></i><i class="sk sk-num"></i><i class="sk sk-line w-70"></i></div>
            }
          </div>
          <div class="card forms-card">
            <div class="sk-tabs">
              @for (n of four; track n) {
                <i class="sk sk-line w-60px"></i>
              }
            </div>
            <div class="sk-tools"><i class="sk sk-input"></i><i class="sk sk-input w-140px"></i><i class="sk sk-input w-160px push"></i></div>
            @for (n of rows; track n) {
              <div class="sk-row">
                <i class="sk sk-check"></i>
                <i class="sk sk-thumb"></i>
                <span class="sk-stack"><i class="sk sk-line w-160px"></i><i class="sk sk-line w-90px"></i></span>
                <i class="sk sk-pill"></i>
                <i class="sk sk-line w-40px"></i>
                <i class="sk sk-line w-90px wide"></i>
                <i class="sk sk-btn small push"></i>
              </div>
            }
          </div>
        }
        @case ('cards') {
          <div class="starters">
            @for (n of four; track n) {
              <div class="card starter">
                <i class="sk sk-card-thumb"></i>
                <div class="starter-body"><span class="sk-stack"><i class="sk sk-line w-120px"></i><i class="sk sk-line w-80px"></i></span><i class="sk sk-btn small"></i></div>
              </div>
            }
          </div>
        }
        @case ('editor') {
          <div class="builder">
            <div class="panel editor-panel">
              <i class="sk sk-input"></i>
              @for (n of rows; track n) {
                <i class="sk sk-line sk-list-row"></i>
              }
              <i class="sk sk-btn full"></i>
            </div>
            <div class="canvas sk-canvas">
              <i class="sk sk-line w-200px center"></i>
              <div class="sk-popup">
                <i class="sk sk-line w-60 center"></i>
                <i class="sk sk-title center"></i>
                <i class="sk sk-line w-80 center"></i>
                <i class="sk sk-input"></i>
                <i class="sk sk-input"></i>
                <i class="sk sk-btn full"></i>
              </div>
            </div>
          </div>
        }
        @case ('details') {
          <div class="card sk-canvas"><div class="sk-popup"><i class="sk sk-title center"></i><i class="sk sk-input"></i><i class="sk sk-btn full"></i></div></div>
          <div class="card">
            <i class="sk sk-line w-160px"></i>
            @for (n of rows; track n) {
              <div class="sk-row bare"><i class="sk sk-line w-200px"></i><i class="sk sk-line w-120px"></i><i class="sk sk-line w-90px push"></i></div>
            }
          </div>
        }
      }
    </div>
  `,
})
export class SkeletonComponent {
  readonly kind = input<SkeletonKind>('forms');
  /** Read to screen readers. */
  readonly label = input('Loading…');

  protected readonly four = [0, 1, 2, 3];
  protected readonly rows = [0, 1, 2, 3, 4];
}
