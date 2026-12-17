import { inferTitle } from './inferTitle';
import { name } from '../options/fields/name';

const url = 'https://bgf.center';

test('reads the HTML title and ignores SVG titles', async () => {
  const html =
    '<svg><title>Logo</title></svg><TITLE>News &amp; Weather</TITLE>';
  expect(await inferTitle(url, Promise.resolve({ html, url }))).toBe(
    'News & Weather',
  );
});

test('uses hostname words when only JavaScript sets the title', async () => {
  const html = '<title></title><script>document.title = "InfoCenter"</script>';
  expect(
    await name(
      { packager: { targetUrl: url } },
      Promise.resolve({ html, url }),
    ),
  ).toBe('bgf center');
});
