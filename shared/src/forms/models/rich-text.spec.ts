import { describe, expect, it } from 'vitest';
import { cleanRich, hasFormatting, isSafeHref, parseRich, plainText, serializeRich } from './rich-text';

describe('formatted text', () => {
  it('keeps the allowed tags and safe links', () => {
    const markup = '<b>Big</b> <i>sale</i> <u>u</u> <s>was</s> x<sup>2</sup> H<sub>2</sub>O <a href="https://shop.example.com/x">here</a> <a href="/sale">sale</a>';
    expect(cleanRich(markup)).toBe(markup);
  });
  it('drops everything else and keeps its words', () => {
    // Not a tag it reads (unquoted attributes): kept as escaped words, which can never become an element.
    expect(cleanRich('<img src=x onerror=alert(1)>Hi')).toBe('&lt;img src=x onerror=alert(1)&gt;Hi');
    expect(cleanRich('<img src="x" onerror="alert(1)">Hi')).toBe('Hi');
    expect(cleanRich('<script>alert(1)</script>')).toBe('alert(1)');
    expect(cleanRich('<b onclick="x()">Hi</b>')).toBe('<b>Hi</b>');
    expect(cleanRich('<span style="color:red">red</span>')).toBe('red');
  });
  it('a link that is not https or a store path keeps its words only', () => {
    expect(cleanRich('<a href="javascript:alert(1)">click</a>')).toBe('click');
    expect(cleanRich('<a href="http://example.com">plain http</a>')).toBe('plain http');
    expect(cleanRich('<a href="//evil.example">proto-relative</a>')).toBe('proto-relative');
    expect(isSafeHref('/\\evil.example')).toBe(false);
  });
  it('escapes text, and reads entities back', () => {
    expect(cleanRich('a &lt;b&gt; &amp; "c"')).toBe('a &lt;b&gt; &amp; "c"');
    expect(plainText('a &lt;b&gt; &amp; <b>c</b>')).toBe('a <b> & c');
    expect(cleanRich('<a href="/x&quot;onmouseover=&quot;y">z</a>')).toBe('z');
  });
  it('closes tags left open, ignores stray closing tags and empty elements', () => {
    expect(cleanRich('<b>open <i>both')).toBe('<b>open <i>both</i></b>');
    expect(cleanRich('a</b>b')).toBe('ab');
    expect(cleanRich('<b></b>x')).toBe('x');
  });
  it('line breaks', () => {
    expect(parseRich('one<br>two')).toEqual(['one\ntwo']);
    expect(serializeRich(['one\ntwo'])).toBe('one<br>two');
  });
  it('no links inside links', () => {
    expect(cleanRich('<a href="/a">x <a href="/b">y</a></a>')).toBe('<a href="/a">x y</a>');
  });
  it('knows plain text from formatted', () => {
    expect(hasFormatting(parseRich('just words'))).toBe(false);
    expect(hasFormatting(parseRich('<b>bold</b>'))).toBe(true);
  });
});
