/** The line icons of the Icon component and the wheel's middle (24px grid, drawn with a 1.8px stroke). */

import type { PopupIcon } from './form.models';

export const POPUP_ICON_PATHS: Record<PopupIcon, string> = {
  mail: 'M3 6h18v12H3z M3 7l9 6 9-6',
  gift: 'M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8c-1.5-3-5-3.5-5-1.2C7 8 9.5 8 12 8z M12 8c1.5-3 5-3.5 5-1.2C17 8 14.5 8 12 8z',
  crown: 'M3 7l4 4 5-6 5 6 4-4-2 11H5z M5 21h14',
  heart: 'M12 20s-7.5-4.6-9-9.3C1.9 7.3 4 4 7.3 4c2 0 3.6 1.1 4.7 2.7C13.1 5.1 14.7 4 16.7 4 20 4 22.1 7.3 21 10.7 19.5 15.4 12 20 12 20z',
  check: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M8 12l3 3 5-6',
  party: 'M4 20l3.5-11 7.5 7.5z M9 8.5c.5-1.5.4-3-.5-4.5 M15.5 15c1.5-.5 3-.4 4.5.5 M14 4l.5 2 M20 10l-2 .5 M17 3.5v2 M18.5 6.5h2',
  truck: 'M2 6h12v10H2z M14 9h4l4 4v3h-8 M6.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M17.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  zap: 'M13 2L4 14h7l-1 8 9-12h-7z',
  megaphone: 'M3 10v4h3l7 4V6l-7 4z M17 9a4 4 0 0 1 0 6 M6 14l1.5 5h2.5l-1-4.5',
  sparkles: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  calendar: 'M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5 M8 14h.01 M12 14h.01 M16 14h.01 M8 17h.01 M12 17h.01',
  cake: 'M4 21h16 M5 21v-8h14v8 M5 16c2 1.5 4.7 1.5 7 0 2.3 1.5 5 1.5 7 0 M8 13v-3 M12 13v-3 M16 13v-3 M8 7.5a1 1 0 0 0 0-2.5 M12 7.5a1 1 0 0 0 0-2.5 M16 7.5a1 1 0 0 0 0-2.5',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0',
  phone: 'M7 2h10v20H7z M11 18h2',
  bag: 'M5 8h14l-1 13H6z M9 8V6a3 3 0 0 1 6 0v2',
  wallet: 'M3 7h16v13H3z M3 7l12-4v4 M15 13h4v4h-4z',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z',
  tag: 'M3 12V3h9l9 9-9 9z M7.5 7.5h.01',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4z M10 21h4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2',
};

export const POPUP_ICON_LABELS: Record<PopupIcon, string> = {
  mail: 'Envelope',
  gift: 'Gift',
  crown: 'Crown',
  heart: 'Heart',
  check: 'Check',
  party: 'Party popper',
  truck: 'Delivery truck',
  zap: 'Lightning',
  megaphone: 'Megaphone',
  sparkles: 'Sparkles',
  calendar: 'Calendar',
  cake: 'Birthday cake',
  user: 'Person',
  phone: 'Mobile phone',
  bag: 'Shopping bag',
  wallet: 'Wallet',
  star: 'Star',
  tag: 'Price tag',
  bell: 'Bell',
  clock: 'Clock',
};
