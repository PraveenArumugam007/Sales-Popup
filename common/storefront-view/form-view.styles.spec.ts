import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain Node script, without type declarations.
import { compactCss, generated } from '../../scripts/styles.mjs';

describe('compacted popup styles', () => {
  it('drop comments, line breaks and indentation, and keep the spaces that mean something', () => {
    const css = `/* note */
.a .b,
.c > :is(td, th) {
  width: calc(var(--split) - var(--gap) / 2);
  content: 'a: b,  c';
}
@container (max-width: 400px) {
  .a :focus { color: red; }
}`;
    expect(compactCss(css)).toBe(
      ".a .b,.c > :is(td,th){width:calc(var(--split) - var(--gap) / 2);content:'a: b,  c'}@container (max-width:400px){.a :focus{color:red}}",
    );
  });
  it('the generated file is up to date with form-view.styles.css', () => {
    // Tests run from the project folder (jsdom gives this file no file: URL).
    const read = (name: string) => readFileSync(join(process.cwd(), 'common', 'storefront-view', name), 'utf8');
    expect(read('form-view.styles.ts')).toBe(generated(read('form-view.styles.css')));
  });
});
