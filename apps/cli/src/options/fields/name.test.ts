import * as log from 'loglevel';

import { name } from './name';
import { inferTitle } from '../../infer/inferTitle';
import { sanitizeFilename } from '../../utils/sanitizeFilename';

vi.mock('./../../infer/inferTitle');
vi.mock('./../../utils/sanitizeFilename');
vi.mock('loglevel', () => ({ debug: vi.fn(), warn: vi.fn() }));

const inferTitleMockedResult = 'mock name';
const NAME_PARAMS_PROVIDED = {
  packager: {
    name: 'appname',
    targetUrl: 'https://google.com',
    platform: 'linux',
  },
};
const NAME_PARAMS_NEEDS_INFER = {
  packager: {
    targetUrl: 'https://google.com',
    platform: 'mac',
  },
};
beforeAll(() => {
  vi.mocked(sanitizeFilename).mockImplementation(
    (_, filename: string) => filename,
  );
});

describe('well formed name parameters', () => {
  test('it should not call inferTitle', async () => {
    const result = await name(NAME_PARAMS_PROVIDED);

    expect(inferTitle).toHaveBeenCalledTimes(0);
    expect(result).toBe(NAME_PARAMS_PROVIDED.packager.name);
  });

  test('it should call sanitize filename', async () => {
    const result = await name(NAME_PARAMS_PROVIDED);

    expect(sanitizeFilename).toHaveBeenCalledWith(
      NAME_PARAMS_PROVIDED.packager.platform,
      result,
    );
  });
});

describe('bad name parameters', () => {
  beforeEach(() => {
    vi.mocked(inferTitle).mockResolvedValue(inferTitleMockedResult);
  });

  const params = { packager: { targetUrl: 'some url', platform: 'whatever' } };
  test('it should call inferTitle when the name is undefined', async () => {
    await name(params);
    expect(inferTitle).toHaveBeenCalledWith(
      params.packager.targetUrl,
      undefined,
    );
  });

  test('it should call inferTitle when the name is an empty string', async () => {
    const testParams = {
      ...params,
      name: '',
    };

    await name(testParams);
    expect(inferTitle).toHaveBeenCalledWith(
      params.packager.targetUrl,
      undefined,
    );
  });

  test('it should call sanitize filename', async () => {
    const result = await name(params);
    expect(sanitizeFilename).toHaveBeenCalledWith(
      params.packager.platform,
      result,
    );
  });
});

describe('handling inferTitle results', () => {
  test('it should return the result from inferTitle', async () => {
    const result = await name(NAME_PARAMS_NEEDS_INFER);

    expect(result).toEqual(inferTitleMockedResult);
    expect(inferTitle).toHaveBeenCalledWith(
      NAME_PARAMS_NEEDS_INFER.packager.targetUrl,
      undefined,
    );
  });

  test('it should use the hostname when the returned pageTitle is falsey', async () => {
    vi.mocked(inferTitle).mockResolvedValue('');
    const result = await name(NAME_PARAMS_NEEDS_INFER);

    expect(result).toEqual('google com');
    expect(inferTitle).toHaveBeenCalledWith(
      NAME_PARAMS_NEEDS_INFER.packager.targetUrl,
      undefined,
    );
  });

  test('it should use the hostname when inferTitle rejects', async () => {
    vi.mocked(inferTitle).mockRejectedValue('some error');
    const result = await name(NAME_PARAMS_NEEDS_INFER);

    expect(result).toEqual('google com');
    expect(inferTitle).toHaveBeenCalledWith(
      NAME_PARAMS_NEEDS_INFER.packager.targetUrl,
      undefined,
    );
    expect(log.warn).toHaveBeenCalledTimes(1); // oxlint-disable-line typescript/unbound-method
  });
});

test.each([
  'Webapp',
  'Loading…',
  'Login',
  '404 Not Found',
  'A | B',
  '…',
  'x'.repeat(41),
])('uses the hostname for an unsuitable title %s', async (title) => {
  vi.mocked(inferTitle).mockResolvedValue(title);
  expect(
    await name({
      packager: {
        targetUrl: 'https://bgf.center:443/path?x=1',
        platform: 'linux',
      },
    }),
  ).toBe('bgf center');
});

test('keeps a short title and normalizes whitespace', async () => {
  vi.mocked(inferTitle).mockResolvedValue('  InfoCenter\n');
  expect(await name(NAME_PARAMS_NEEDS_INFER)).toBe('InfoCenter');
});

test('keeps long hostname fallbacks within the executable name limit', async () => {
  vi.mocked(inferTitle).mockResolvedValue('');
  const targetUrl = `https://${'a'.repeat(60)}.${'b'.repeat(60)}.example`;
  const fallback = (url: string): Promise<string> =>
    name({ packager: { platform: 'linux', targetUrl: url } });
  const result = await fallback(targetUrl);
  expect(result).toHaveLength(100);
  expect(await fallback(targetUrl)).toBe(result);
  expect(await fallback(targetUrl + '.org')).not.toBe(result);
});
