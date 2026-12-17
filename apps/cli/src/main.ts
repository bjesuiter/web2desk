import 'source-map-support/register';

import { buildWeb2DeskApp } from './build/buildWeb2DeskApp';
import { RawOptions } from '../shared/lib/options/model';

export { buildWeb2DeskApp };

/**
 * Legacy callback API.
 * Use the better, modern async `buildWeb2DeskApp` instead if you can!
 */
function buildWeb2DeskAppOldCallbackStyle(
  options: RawOptions,
  callback: (err?: Error, result?: string) => void,
): void {
  buildWeb2DeskApp(options)
    .then((result) => callback(undefined, result))
    .catch((err: Error) => callback(err));
}

export default buildWeb2DeskAppOldCallbackStyle;
