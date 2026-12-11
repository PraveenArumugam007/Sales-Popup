import { Component, computed, input } from '@angular/core';

const PATHS = {
  view: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  duplicate: 'M9 9h11v11H9z M5 15H4V4h11v1',
  edit: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
  delete: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v5 M14 11v5',
  undo: 'M9 14L4 9l5-5 M4 9h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 14l5-5-5-5 M20 9H9a5 5 0 0 0 0 10h3',
  up: 'M12 19V5 M6 11l6-6 6 6',
  down: 'M12 5v14 M6 13l6 6 6-6',
  back: 'M19 12H5 M11 6l-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  prev: 'M15 6l-6 6 6 6',
  more: 'M12 5h.01 M12 12h.01 M12 19h.01',
  chevron: 'M6 9l6 6 6-6',
  dots: 'M5 11.2a.8.8 0 1 0 0 1.6.8.8 0 1 0 0-1.6z M12 11.2a.8.8 0 1 0 0 1.6.8.8 0 1 0 0-1.6z M19 11.2a.8.8 0 1 0 0 1.6.8.8 0 1 0 0-1.6z',
  logo: 'M4 5h16v11H9l-5 4z',
  calendar: 'M4 5h16v15H4z M4 10h16 M9 3v4 M15 3v4',
  grid: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4',
  tip: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
  done: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M8 12l3 3 5-6',
  grip: 'M9 6h.01 M15 6h.01 M9 12h.01 M15 12h.01 M9 18h.01 M15 18h.01',
  plus: 'M12 5v14 M5 12h14',
  desktop: 'M3 5h18v11H3z M8 20h8 M12 16v4',
  mobile: 'M7 3h10v18H7z M11 18h2',
  heading: 'M6 4v16 M18 4v16 M6 12h12 M4 4h4 M16 4h4 M4 20h4 M16 20h4',
  text: 'M5 5h14 M12 5v14 M9 19h6',
  button: 'M3 8h18v8H3z M8 12h8',
  image: 'M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6 M15.5 8.5h.01',
  countdown: 'M12 8v5l3 2 M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M9 2h6',
  coupon: 'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z M10 15l4-6 M10 9h.01 M14 15h.01',
  spacer: 'M4 4h16 M4 20h16 M12 7v10 M9 10l3-3 3 3 M9 14l3 3 3-3',
  name: 'M4 6h16v13H4z M9 11a2 2 0 1 0 0-.01 M6.5 16a3 3 0 0 1 5 0 M14 10h4 M14 14h4',
  email: 'M3 6h18v12H3z M3 7l9 6 9-6',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  birthday: 'M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5 M8 14h.01 M12 14h.01 M16 14h.01 M8 17h.01 M12 17h.01',
  nothanks: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9 9l6 6 M15 9l-6 6',
  consent: 'M4 4h16v16H4z M8 12l3 3 5-6',
  wheel: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 3v18 M3 12h18 M5.6 5.6l12.8 12.8 M18.4 5.6L5.6 18.4',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z',
  divider: 'M3 12h18 M7 6h10 M7 18h10',
  columns: 'M3 5h18v14H3z M12 5v14',
  reward: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z M8.5 14l-1.5 7 5-3 5 3-1.5-7',
  progress: 'M3 10h18v4H3z M3 12h11',
  checkbox: 'M4 4h7v7H4z M5.5 7.5l1.5 1.5 3-3 M14 7h6 M4 14h7v7H4z M14 17.5h6',
  radio: 'M7.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M7.5 21a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M7.5 7.5h.01 M14 7.5h6 M14 17.5h6',
  dropdown: 'M3 7h18v10H3z M14 11l2 2 2-2',
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7z M7 12h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M10 5h8 M6 19h8 M14 5l-4 14',
  underline: 'M7 4v7a5 5 0 0 0 10 0V4 M5 20h14',
  strike: 'M5 12h14 M16 6.5A4 3 0 0 0 12 5c-2.5 0-4 1.3-4 3s1.5 2.5 4 3 M8 17.5A4 3 0 0 0 12 19c2.5 0 4-1.3 4-3',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1 M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  unlink: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1 M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1 M3 3l18 18',
  emoji: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M8.5 14a4 4 0 0 0 7 0 M9 9.5h.01 M15 9.5h.01',
  crop: 'M6 2v16h16 M2 6h16v16',
  rotate: 'M20 11a8 8 0 1 0-2.3 5.7 M20 4v7h-7',
  flip: 'M12 3v18 M9 7L3 17h6z M15 7l6 10h-6z',
  zoomIn: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M21 21l-5-5 M11 8v6 M8 11h6',
  zoomOut: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M21 21l-5-5 M8 11h6',
  hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V12 M11 11V4a1.5 1.5 0 0 1 3 0v7 M14 11V5.5a1.5 1.5 0 0 1 3 0V13 M17 9.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.6-2.8L3.2 15.4a1.6 1.6 0 0 1 2.5-2L8 15.5',
  history: 'M3 12a9 9 0 1 0 3-6.7 M3 4v5h5 M12 7v5l3 2',
  reset: 'M4 4v6h6 M4.5 15a8 8 0 1 0 1.9-8.3L4 10',
} as const;

export type IconName = keyof typeof PATHS;

/** Decorative: the button around it carries the name. */
@Component({
  selector: 'sp-icon',
  template: `
    <svg
      viewBox="0 0 24 24"
      [attr.width]="size()"
      [attr.height]="size()"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path [attr.d]="path()" />
    </svg>
  `,
})
export class IconComponent {
  readonly name = input.required<IconName>();
  readonly size = input(18);
  protected readonly path = computed(() => PATHS[this.name()]);
}
