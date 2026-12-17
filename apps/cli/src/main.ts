import 'source-map-support/register';

import { buildWeb2DeskApp as build } from './build/buildWeb2DeskApp';
import type { RawOptions } from '../shared/lib/options/model';

export type BuildOptions = RawOptions;

/** Package a website or upgrade an existing app and return the output directory. */
export function buildWeb2DeskApp(options: BuildOptions): Promise<string> {
  return build({ ...options });
}

/** @deprecated Use the promise returned by buildWeb2DeskApp instead. */
export default function buildWithCallback(
  options: BuildOptions,
  callback: (err?: Error, result?: string) => void,
): void {
  void buildWeb2DeskApp(options).then(
    (result) => callback(undefined, result),
    (err: Error) => callback(err),
  );
}
