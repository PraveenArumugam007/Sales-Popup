import { Component, ElementRef, effect, input, output, signal, viewChild, type OnDestroy } from '@angular/core';
import { cleanRich, hasFormatting, isSafeHref, parseRich, plainText, serializeRich } from '@shared/forms/models/rich-text';
import { IconComponent, type IconName } from '../icon.component';
import type { RichValue } from './settings';

let nextId = 0;
const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

interface Command {
  command: 'bold' | 'italic' | 'underline' | 'strikeThrough';
  label: string;
  icon: IconName;
}
const COMMANDS: readonly Command[] = [
  { command: 'bold', label: 'Bold', icon: 'bold' },
  { command: 'italic', label: 'Italic', icon: 'italic' },
  { command: 'underline', label: 'Underline', icon: 'underline' },
  { command: 'strikeThrough', label: 'Strikethrough', icon: 'strike' },
];

/**
 * A component's words in its settings: a small text editor with a formatting bar and a character count. The words
 * are kept plain (`text`) and, when formatted, as markup (`rich`) with only the tags `rich-text.ts` allows.
 */
@Component({
  selector: 'sp-rich-field',
  imports: [IconComponent],
  template: `
    <div class="rich-field">
      <span class="rich-label" [id]="id + '-label'">{{ label() }}</span>
      <div class="rich-box" [class.over]="count() > maxLength()">
        <div class="rich-bar" role="toolbar" [attr.aria-label]="label() + ' formatting'">
          @for (c of commands; track c.command) {
            <button
              type="button"
              class="icon"
              [attr.aria-label]="c.label"
              [attr.title]="c.label"
              [attr.aria-pressed]="active().includes(c.command)"
              (mousedown)="$event.preventDefault()"
              (click)="format(c.command)"
            >
              <sp-icon [name]="c.icon" [size]="16" />
            </button>
          }
          @if (links()) {
            <button type="button" class="icon" aria-label="Link" title="Link" [attr.aria-expanded]="linking()" (mousedown)="$event.preventDefault()" (click)="startLink()">
              <sp-icon name="link" [size]="16" />
            </button>
          }
          <button type="button" class="icon" aria-label="Remove formatting" title="Remove formatting" (mousedown)="$event.preventDefault()" (click)="clearFormatting()">
            <sp-icon name="unlink" [size]="16" />
          </button>
        </div>
        @if (linking()) {
          <div class="rich-link">
            <input
              #url
              type="url"
              aria-label="Link address"
              placeholder="https://… or /collections/sale"
              [attr.aria-invalid]="linkError() || null"
              (keydown.enter)="$event.preventDefault(); addLink(url.value)"
              (keydown.escape)="linking.set(false)"
            />
            <button type="button" (click)="addLink(url.value)">Add</button>
          </div>
          @if (linkError()) {
            <small class="hint error" role="alert">Use an https address or a path such as /products. Select some words first.</small>
          }
        }
        <div
          #editor
          class="rich-editor"
          contenteditable="true"
          role="textbox"
          [attr.aria-multiline]="multiline()"
          [attr.aria-labelledby]="id + '-label'"
          [attr.aria-describedby]="id + '-count'"
          (beforeinput)="limit($event)"
          (input)="typed()"
          (keydown.enter)="enter($event)"
          (paste)="paste($event)"
          (keyup)="readState()"
          (mouseup)="readState()"
        ></div>
      </div>
      <small class="rich-count" [id]="id + '-count'" [class.error]="count() > maxLength()">{{ count() }}/{{ maxLength() }}</small>
    </div>
  `,
})
export class RichFieldComponent implements OnDestroy {
  readonly label = input.required<string>();
  readonly value = input.required<RichValue>();
  readonly maxLength = input(200);
  readonly links = input(true);
  readonly multiline = input(false);
  readonly changed = output<RichValue>();

  protected readonly id = `rich-${nextId++}`;
  protected readonly commands = COMMANDS;
  protected readonly count = signal(0);
  protected readonly active = signal<string[]>([]);
  protected readonly linking = signal(false);
  protected readonly linkError = signal(false);
  private readonly editor = viewChild.required<ElementRef<HTMLDivElement>>('editor');
  private readonly urlBox = viewChild<ElementRef<HTMLInputElement>>('url');
  private saved: Range | null = null;

  constructor() {
    effect(() => {
      const value = this.value();
      const box = this.editor().nativeElement;
      this.count.set(value.text.length);
      // What the box already shows is not drawn again: the caret and the selection would be lost.
      const shown = this.read();
      if (shown.text === value.text && shown.rich === value.rich) return;
      box.innerHTML = value.rich ? cleanRich(value.rich) : escapeText(value.text);
    });
    effect(() => {
      if (this.linking()) queueMicrotask(() => this.urlBox()?.nativeElement.focus());
    });
  }

  ngOnDestroy(): void {
    this.saved = null;
  }

  protected format(command: Command['command']): void {
    this.editor().nativeElement.focus();
    document.execCommand(command);
    this.typed();
    this.readState();
  }

  protected clearFormatting(): void {
    const box = this.editor().nativeElement;
    box.textContent = box.textContent ?? '';
    this.typed();
    this.readState();
  }

  protected startLink(): void {
    this.saved = this.range();
    this.linkError.set(false);
    this.linking.set(true);
  }

  protected addLink(url: string): void {
    const href = url.trim();
    const range = this.saved;
    if (!isSafeHref(href) || !range || range.collapsed) return this.linkError.set(true);
    const box = this.editor().nativeElement;
    box.focus();
    const selection = this.selection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.execCommand('createLink', false, href);
    this.linking.set(false);
    this.typed();
  }

  /** No more words than the field holds (the server would refuse them). */
  protected limit(event: InputEvent): void {
    const range = this.range();
    if (event.inputType.startsWith('insert') && this.count() >= this.maxLength() && (!range || range.collapsed)) event.preventDefault();
  }

  /** One paragraph: Enter does not start a new one (Shift+Enter neither, in a one-line field). */
  protected enter(event: Event): void {
    if (!this.multiline() || !(event as KeyboardEvent).shiftKey) event.preventDefault();
  }

  /** Pasted words come in plain, so no outside styles get in. */
  protected paste(event: ClipboardEvent): void {
    event.preventDefault();
    const words = (event.clipboardData?.getData('text/plain') ?? '').replace(/\s*\n\s*/g, ' ');
    document.execCommand('insertText', false, words);
  }

  protected typed(): void {
    const value = this.read();
    this.count.set(value.text.length);
    this.changed.emit(value);
  }

  /** The words in the box, and their markup when formatted. */
  private read(): RichValue {
    // The browser marks strikethrough as <strike>; the stored markup has <s>.
    const markup = this.editor().nativeElement.innerHTML.replace(/<(\/?)strike>/g, '<$1s>');
    const nodes = parseRich(markup);
    return { text: plainText(nodes), ...(hasFormatting(nodes) ? { rich: serializeRich(nodes) } : {}) };
  }

  protected readState(): void {
    this.active.set(this.commands.filter((c) => document.queryCommandState(c.command)).map((c) => c.command));
  }

  private selection(): Selection | null {
    const root = this.editor().nativeElement.getRootNode() as ShadowRoot & { getSelection?: () => Selection | null };
    return root.getSelection?.() ?? document.getSelection();
  }

  private range(): Range | null {
    const selection = this.selection();
    if (!selection?.rangeCount) return null;
    const range = selection.getRangeAt(0);
    return this.editor().nativeElement.contains(range.commonAncestorContainer) ? range.cloneRange() : null;
  }
}
