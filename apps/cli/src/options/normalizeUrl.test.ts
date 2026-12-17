import { normalizeUrl } from './normalizeUrl';

test("a proper URL shouldn't be mangled", () => {
  expect(normalizeUrl('http://www.google.com')).toEqual(
    'http://www.google.com/',
  );
});

test('missing protocol should default to https', () => {
  expect(normalizeUrl('www.google.com')).toEqual('https://www.google.com/');
});

test("a proper URL shouldn't be mangled", () => {
  expect(() => {
    normalizeUrl('http://ssddfoo bar');
  }).toThrow('Your url "http://ssddfoo bar" is invalid');
});

test('preserves explicit schemes with whitespace or punctuation', () => {
  expect(normalizeUrl('  HTTPS://example.org:8080')).toBe(
    'https://example.org:8080/',
  );
  expect(normalizeUrl('web+demo:open')).toBe('web+demo:open');
});

test('a colon in the path does not indicate a scheme', () => {
  expect(normalizeUrl('example.org/a:b')).toBe('https://example.org/a:b');
});
