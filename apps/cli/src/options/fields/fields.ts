import { icon } from './icon';
import { userAgent } from './userAgent';
import { AppOptions } from '../../../shared/lib/options/model';
import { name } from './name';
import { fetchPage } from '../../infer/fetchPage';

export async function processOptions(options: AppOptions): Promise<AppOptions> {
  const { packager } = options;
  const page =
    !packager.name || (!packager.icon && packager.platform)
      ? fetchPage(packager.targetUrl, !packager.name)
      : undefined;
  const [agent, iconPath, appName] = await Promise.all([
    userAgent(options),
    icon(options, page),
    name(options, page),
  ]);
  if (agent) options.web2desk.userAgent = agent;
  if (iconPath) packager.icon = iconPath;
  packager.name = appName;
  return options;
}
