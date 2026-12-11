import { InjectionToken, signal, type Signal } from '@angular/core';

/**
 * The id of the saved form being edited (undefined while a new form is not saved yet), for settings that read
 * what the form has collected, such as how many shoppers won each coupon. Provided by the form wizard.
 */
export const EDITED_FORM_ID = new InjectionToken<Signal<string | undefined>>('EDITED_FORM_ID', {
  factory: () => signal(undefined),
});

/** When the edited popup stops showing (its schedule's end, ISO), or null when it has none. Provided by the form wizard. */
export const EDITED_FORM_END = new InjectionToken<Signal<string | null>>('EDITED_FORM_END', {
  factory: () => signal(null),
});
