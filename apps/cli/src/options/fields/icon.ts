import type { PageInfo } from '../../infer/fetchPage';
import * as log from 'loglevel';

import { inferIcon } from '../../infer/inferIcon';

type IconParams = {
  packager: {
    icon?: string;
    targetUrl: string;
    platform?: string;
  };
};

export async function icon(
  options: IconParams,
  page?: Promise<PageInfo>,
): Promise<string | undefined> {
  if (options.packager.icon) {
    log.debug('Got icon from options. Using it, no inferring needed');
    return undefined;
  }

  if (!options.packager.platform) {
    log.error('No platform specified. Icon can not be inferrerd.');
    return undefined;
  }

  try {
    return await inferIcon(
      options.packager.targetUrl,
      options.packager.platform,
      page,
    );
  } catch (err: unknown) {
    // oxlint-disable-next-line typescript/no-explicit-any, typescript/no-unsafe-assignment, typescript/no-unsafe-member-access
    const errorUrl: string = (err as any)?.config?.url;
    log.warn(
      'Cannot automatically retrieve the app icon:',
      errorUrl ? `${(err as Error).message} on ${errorUrl}` : err,
    );
    return undefined;
  }
}
