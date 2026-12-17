import * as log from 'loglevel';

import { icon } from './icon';
import { inferIcon } from '../../infer/inferIcon';

vi.mock('./../../infer/inferIcon');
vi.mock('loglevel', () => ({ debug: vi.fn(), warn: vi.fn() }));

const mockedResult = 'icon path';
const ICON_PARAMS_PROVIDED = {
  packager: {
    icon: './icon.png',
    targetUrl: 'https://google.com',
    platform: 'mac',
  },
};
const ICON_PARAMS_NEEDS_INFER = {
  packager: {
    targetUrl: 'https://google.com',
    platform: 'mac',
  },
};

describe('when the icon parameter is passed', () => {
  test('it should return the icon parameter', async () => {
    expect(inferIcon).toHaveBeenCalledTimes(0);
    await expect(icon(ICON_PARAMS_PROVIDED)).resolves.toBeUndefined();
  });
});

describe('when the icon parameter is not passed', () => {
  test('it should call inferIcon', async () => {
    vi.mocked(inferIcon).mockImplementationOnce(() =>
      Promise.resolve(mockedResult),
    );
    const result = await icon(ICON_PARAMS_NEEDS_INFER);

    expect(result).toBe(mockedResult);
    expect(inferIcon).toHaveBeenCalledWith(
      ICON_PARAMS_NEEDS_INFER.packager.targetUrl,
      ICON_PARAMS_NEEDS_INFER.packager.platform,
      undefined,
    );
  });

  describe('when inferIcon resolves with an error', () => {
    test('it should handle the error', async () => {
      vi.mocked(inferIcon).mockImplementationOnce(() =>
        Promise.reject(new Error('some error')),
      );
      const result = await icon(ICON_PARAMS_NEEDS_INFER);

      expect(result).toBeUndefined();
      expect(inferIcon).toHaveBeenCalledWith(
        ICON_PARAMS_NEEDS_INFER.packager.targetUrl,
        ICON_PARAMS_NEEDS_INFER.packager.platform,
        undefined,
      );
      expect(log.warn).toHaveBeenCalledTimes(1); // oxlint-disable-line typescript/unbound-method
    });
  });
});
