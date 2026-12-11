import { describe, expect, it } from 'vitest';
import { createBlock } from '../templates/blocks';
import { DIAL_CODES, countryOptions, withDialCode } from './countries';
import { borderCss, requiredMessage, selectedOf, skipProblem, type Block, type ButtonBlock } from './form.models';

describe('required field message', () => {
  it('is the merchant’s own, else "<label> is required."', () => {
    expect(requiredMessage({ label: 'Email', message: 'Tell us your email' })).toBe('Tell us your email');
    expect(requiredMessage({ label: 'Email' })).toBe('Email is required.');
    expect(requiredMessage({ label: 'Phone number:', message: '  ' })).toBe('Phone number is required.');
    expect(requiredMessage({ label: '' })).toBe('This field is required.');
  });
});

describe('Skip step (MS-06)', () => {
  const skip = (id: string): Block => ({ ...(createBlock('button') as ButtonBlock), id, action: 'skip', label: 'Skip' });
  const field = (id: string, required: boolean): Block => ({ ...createBlock('input', [], 'phone'), id, required }) as Block;
  const step = (id: string): Block => ({ id, kind: 'step' });

  it('only on a step whose fields are all optional', () => {
    expect(skipProblem([field('a', true), step('s'), field('b', false), skip('k')])).toBeNull();
    expect(skipProblem([field('a', true), skip('k'), step('s'), field('b', false)])).toMatch(/^Step 1 has a Skip step button/);
    expect(skipProblem([field('a', false), step('s'), field('b', true), skip('k')])).toMatch(/^Step 2/);
  });
});

describe('question options chosen at first', () => {
  it('are options the question still has; one at most for radio buttons and a dropdown', () => {
    const options = ['A', 'B', 'C'];
    expect(selectedOf({ control: 'checkbox', options, selected: ['C', 'gone', 'A'] })).toEqual(['C', 'A']);
    expect(selectedOf({ control: 'radio', options, selected: ['B', 'C'] })).toEqual(['B']);
    expect(selectedOf({ control: 'dropdown', options })).toEqual([]);
  });
});

describe('button border', () => {
  it('one look for all sides, or one per side', () => {
    expect(borderCss({ color: '#111111', width: 2, style: 'dashed' }, '2px')).toBe('border:dashed #111111;border-width:2px');
    const look = (color: string, style: 'solid' | 'dotted' | 'dashed') => ({ color, style });
    const each = { top: look('#000001', 'solid'), right: look('#000002', 'dotted'), bottom: look('#000003', 'dashed'), left: look('#000004', 'solid') };
    expect(borderCss({ color: '#111111', width: 1, style: 'solid', each }, '1px')).toBe(
      'border-style:solid dotted dashed solid;border-color:#000001 #000002 #000003 #000004;border-width:1px',
    );
  });
});

describe('phone country codes', () => {
  it('every country has a calling code; the list is sorted by name', () => {
    expect(DIAL_CODES['IN']).toBe('91');
    expect(DIAL_CODES['US']).toBe('1');
    expect(Object.values(DIAL_CODES).every((d) => /^\d{1,4}$/.test(d))).toBe(true);
    const names = countryOptions('en').map(([, name]) => name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(names).toContain('India (+91)');
  });
  it('puts the calling code in front, without the leading 0; a number typed with + keeps its own', () => {
    expect(withDialCode('098765 43210', 'IN')).toBe('+91 98765 43210');
    expect(withDialCode('06 1234 5678', 'IT')).toBe('+39 06 1234 5678');
    expect(withDialCode('+44 20 7946 0958', 'IN')).toBe('+44 20 7946 0958');
    expect(withDialCode('5550100', 'ZZ')).toBe('+91 5550100');
    expect(withDialCode('  ', 'US')).toBe('');
  });
});
