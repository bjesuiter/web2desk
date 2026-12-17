const get = vi.hoisted(() => vi.fn());
vi.mock('axios', () => ({ default: { get } }));
import { inferTitle } from './inferTitle';
import { fetchPage } from './fetchPage';

const launch = vi.hoisted(() => vi.fn());
vi.mock('playwright-core', () => ({ chromium: { launch } }));

const url = 'https://bgf.center';
const shell = '<title></title><script src="/app.js"></script>';

beforeEach(() => {
  vi.clearAllMocks();
  get.mockResolvedValue({ data: shell });
});

test('reads an HTML title without launching a browser', async () => {
  get.mockResolvedValue({
    data: '<svg><title>Logo</title></svg><TITLE>News &amp; Weather</TITLE>',
  });
  expect(await inferTitle(url)).toBe('News & Weather');
  expect(launch).not.toHaveBeenCalled();
});

test('shares the rendered title and icon and closes the temporary browser', async () => {
  const close = vi.fn();
  const head =
    '<head><title>InfoCenter</title><link rel="icon" href="/icon"></head>';
  const page = {
    goto: vi.fn(),
    waitForFunction: vi.fn(),
    evaluate: vi
      .fn()
      .mockResolvedValueOnce(head)
      .mockResolvedValueOnce('aWNvbg=='),
    url: () => url,
  };
  launch.mockResolvedValue({ newPage: async () => page, close });
  const result = fetchPage(url);
  expect(await inferTitle(url, result)).toBe('InfoCenter');
  expect((await result).html).toBe(head);
  expect((await result).renderedIcon).toEqual(Buffer.from('icon'));
  expect(close).toHaveBeenCalledOnce();
  expect(get).toHaveBeenCalledOnce();
});

test('keeps the original HTML when no browser is installed', async () => {
  launch.mockRejectedValue(new Error('Unavailable'));
  expect(await fetchPage(url)).toEqual({ html: shell, url });
});

test('skips rendering when a name was supplied', async () => {
  await fetchPage(url, false);
  expect(launch).not.toHaveBeenCalled();
});
