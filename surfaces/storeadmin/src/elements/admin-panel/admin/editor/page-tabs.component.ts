import { Component, ElementRef, Injector, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import type { FormPage } from '../form-preview.component';
import { IconComponent } from '../icon.component';
import { UiService } from '../ui.service';
import { MAX_STEP_PAGES, STEP_NAME_MAX, type StepPage } from '@shared/forms/steps';

/** What the open tab shows: a page, and for the subscribe page which of its steps. */
export interface OpenTab {
  page: FormPage;
  step: number;
}
export interface StepRename {
  /** null: the subscribe page. */
  breakId: string | null;
  name: string;
}

/**
 * The page tabs of the editor, as in "Components & Form Fields - Forms.pdf": the step pages, the subscribe page and
 * the thank-you page, and a + to add a step page before the subscribe page. A step page's more menu renames or deletes
 * it, and step pages can be dragged into another order. The subscribe page can only be renamed; the thank-you page
 * neither.
 */
@Component({
  selector: 'sp-page-tabs',
  imports: [IconComponent],
  host: { '(document:pointerdown)': 'outside($event)' },
  template: `
    <div class="page-tabs" role="group" aria-label="Pages">
      @for (p of pages(); track p.breakId ?? 'subscribe'; let last = $last) {
        <span
          class="tab"
          [class.active]="open().page === 'subscribe' && open().step === p.index"
          [class.over]="overIndex() === p.index"
          [attr.draggable]="!last"
          (dragstart)="dragStart($event, p.index)"
          (dragover)="dragOver($event, p.index, last)"
          (dragleave)="overIndex.set(null)"
          (drop)="drop($event, p.index)"
          (dragend)="dragIndex.set(null); overIndex.set(null)"
        >
          <button
            type="button"
            class="tab-name"
            [attr.aria-pressed]="open().page === 'subscribe' && open().step === p.index"
            (click)="show.emit({ page: 'subscribe', step: p.index })"
          >
            <span class="tab-num" aria-hidden="true">{{ p.index + 1 }}</span>
            {{ p.name }}
          </button>
          <button
            type="button"
            class="icon tab-more"
            aria-haspopup="menu"
            [attr.aria-expanded]="menu() === p.index"
            [attr.aria-label]="'More for ' + p.name"
            (click)="toggleMenu(p.index)"
          >
            <sp-icon name="more" [size]="16" />
          </button>
          @if (menu() === p.index) {
            <div class="tab-menu" role="menu" (keydown.escape)="closeMenu(p.index)">
              <button type="button" role="menuitem" (click)="startRename(p)"><sp-icon name="edit" [size]="14" />Edit name</button>
              @if (!last && p.index > 0) {
                <button type="button" role="menuitem" (click)="shift(p.index, -1)"><sp-icon name="back" [size]="14" />Move left</button>
              }
              @if (p.index < pages().length - 2) {
                <button type="button" role="menuitem" (click)="shift(p.index, 1)"><sp-icon name="next" [size]="14" />Move right</button>
              }
              @if (!last && pages().length <= maxPages) {
                <button type="button" role="menuitem" (click)="copy(p)"><sp-icon name="duplicate" [size]="14" />Duplicate</button>
              }
              @if (!last) {
                <button type="button" role="menuitem" class="danger-text" (click)="remove(p)"><sp-icon name="delete" [size]="14" />Delete</button>
              }
            </div>
          }
        </span>
      }
      @if (hasThankYou()) {
        <span class="tab" [class.active]="open().page === 'thankYou'">
          <button type="button" class="tab-name" [attr.aria-pressed]="open().page === 'thankYou'" (click)="show.emit({ page: 'thankYou', step: 0 })">
            <sp-icon [name]="hasLosing() ? 'reward' : 'done'" [size]="16" />
            {{ thankYouName() }}
          </button>
        </span>
      }
      @if (hasLosing()) {
        <span class="tab" [class.active]="open().page === 'losing'">
          <button type="button" class="tab-name" [attr.aria-pressed]="open().page === 'losing'" (click)="show.emit({ page: 'losing', step: 0 })">
            <sp-icon name="nothanks" [size]="16" />
            Losing page
          </button>
        </span>
      }
      @if (canSteps()) {
        <button
          type="button"
          class="add-step"
          [disabled]="pages().length > maxPages || full()"
          [title]="pages().length > maxPages ? 'Up to ' + maxPages + ' step pages' : full() ? 'This page is full' : 'Add a step page'"
          (click)="startAdd()"
        >
          <sp-icon name="plus" [size]="16" />
          Add step
        </button>
      }
    </div>

    <dialog #dialog class="name-dialog" aria-labelledby="step-name-title" (close)="naming.set(null)">
      @if (naming(); as n) {
        <form method="dialog" (submit)="save($event)">
          <h2 id="step-name-title">{{ n.breakId === undefined ? 'Add step' : 'Edit name' }}</h2>
          <label>
            {{ n.breakId === undefined ? 'Step name' : 'New name' }}
            <input #nameInput type="text" required [attr.maxlength]="nameMax" [value]="n.name" />
          </label>
          <div class="actions">
            <button type="button" (click)="dialog.close()">Cancel</button>
            <button type="submit" class="primary">{{ n.breakId === undefined ? 'Add step' : n.breakId === null ? 'Rename page' : 'Rename step' }}</button>
          </div>
        </form>
      }
    </dialog>
  `,
})
export class PageTabsComponent {
  readonly pages = input.required<StepPage[]>();
  readonly open = input.required<OpenTab>();
  readonly hasThankYou = input(true);
  /** "Winning page" for a Spin to Win form. */
  readonly thankYouName = input('Thank you page');
  /** A Spin to Win form's page for a slice without a coupon. */
  readonly hasLosing = input(false);
  /** Whether step pages can be added (a newsletter). */
  readonly canSteps = input(false);
  /** The subscribe page has no room for the components of a new step. */
  readonly full = input(false);
  readonly show = output<OpenTab>();
  readonly add = output<string>();
  readonly rename = output<StepRename>();
  readonly delete = output<string>();
  readonly duplicate = output<string>();
  readonly move = output<{ from: number; to: number }>();

  protected readonly maxPages = MAX_STEP_PAGES;
  protected readonly nameMax = STEP_NAME_MAX;
  protected readonly menu = signal<number | null>(null);
  /** The name window: `breakId` undefined to add a step, null for the subscribe page. */
  protected readonly naming = signal<{ breakId?: string | null; name: string } | null>(null);
  protected readonly dragIndex = signal<number | null>(null);
  protected readonly overIndex = signal<number | null>(null);

  private readonly ui = inject(UiService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  protected toggleMenu(index: number): void {
    this.menu.update((m) => (m === index ? null : index));
    if (this.menu() !== null) afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.tab-menu button')?.focus(), { injector: this.injector });
  }

  protected closeMenu(index: number): void {
    this.menu.set(null);
    this.host.nativeElement.querySelectorAll<HTMLElement>('.tab-more')[index]?.focus();
  }

  protected outside(event: Event): void {
    if (this.menu() === null) return;
    const inMenu = event.composedPath().some((n) => n instanceof HTMLElement && (n.classList.contains('tab-menu') || n.classList.contains('tab-more')));
    if (!inMenu) this.menu.set(null);
  }

  protected startAdd(): void {
    this.openName({ breakId: undefined, name: `Step ${this.pages().length}` });
  }

  protected startRename(page: StepPage): void {
    this.menu.set(null);
    this.openName({ breakId: page.breakId, name: page.name });
  }

  private openName(naming: { breakId?: string | null; name: string }): void {
    this.naming.set(naming);
    this.dialog().nativeElement.showModal();
    // The name box is drawn with the next render.
    afterNextRender(() => this.nameInput()?.nativeElement.select(), { injector: this.injector });
  }

  protected save(event: Event): void {
    event.preventDefault();
    const naming = this.naming();
    const name = this.nameInput()?.nativeElement.value.trim() ?? '';
    if (!naming || !name) return;
    if (naming.breakId === undefined) this.add.emit(name);
    else this.rename.emit({ breakId: naming.breakId, name });
    this.dialog().nativeElement.close();
  }

  protected async remove(page: StepPage): Promise<void> {
    this.menu.set(null);
    if (!page.breakId) return;
    if (!(await this.ui.confirm(`Delete "${page.name}" and its components?`))) return;
    this.delete.emit(page.breakId);
  }

  protected copy(page: StepPage): void {
    this.menu.set(null);
    if (page.breakId) this.duplicate.emit(page.breakId);
  }

  /** The keyboard way to reorder: one place left or right. */
  protected shift(index: number, by: number): void {
    this.menu.set(null);
    this.move.emit({ from: index, to: index + by });
  }

  protected dragStart(event: DragEvent, index: number): void {
    if (index === this.pages().length - 1) return event.preventDefault();
    this.dragIndex.set(index);
    event.dataTransfer?.setData('text/plain', String(index));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  protected dragOver(event: DragEvent, index: number, last: boolean): void {
    if (this.dragIndex() === null || last) return;
    event.preventDefault();
    if (this.overIndex() !== index) this.overIndex.set(index);
  }

  protected drop(event: DragEvent, index: number): void {
    const from = this.dragIndex();
    this.dragIndex.set(null);
    this.overIndex.set(null);
    if (from === null || from === index) return;
    event.preventDefault();
    this.move.emit({ from, to: index });
  }
}
