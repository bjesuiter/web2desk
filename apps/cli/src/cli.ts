#!/usr/bin/env node
import 'source-map-support/register';

import {
  buildApplication,
  buildCommand,
  help,
  run,
  text_en,
  version,
  type StricliProcess,
  type TypedCommandParameters,
} from '@stricli/core';
import * as debug from 'debug';
import * as log from 'loglevel';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { URL } from 'node:url';

import type { RawOptions } from '../shared/lib/options/model';
import { aliases, flags, normalizeArgv, type CliFlags } from './cliOptions';
import { checkInternet } from './helpers/helpers';
import { buildNativefierApp } from './main';

interface CliContext {
  process: StricliProcess;
  build: (options: RawOptions) => Promise<void>;
}

function resolvePositionals(
  { upgrade }: Pick<CliFlags, 'upgrade'>,
  targetUrl?: string,
  out?: string,
): Pick<RawOptions, 'targetUrl' | 'out'> {
  if (upgrade && targetUrl) {
    if (out === undefined && !URL.canParse(targetUrl)) {
      return { out: targetUrl };
    }
    throw new Error(
      'Nativefier must be called with either a targetUrl or the --upgrade option, not both.',
    );
  }
  if (!targetUrl && !upgrade) {
    throw new Error(
      'Nativefier must be called with either a targetUrl or the --upgrade option.',
    );
  }
  return { targetUrl, out };
}

type Positionals = [targetUrl?: string, out?: string];

const command = buildCommand<CliFlags, Positionals, CliContext>({
  parameters: {
    flags,
    aliases,
    positional: {
      kind: 'tuple',
      parameters: [
        {
          brief: 'the URL to turn into a native app',
          placeholder: 'targetUrl',
          parse: String,
          optional: true,
        },
        {
          brief:
            'where to generate the app (defaults to NATIVEFIER_APPS_DIR or the current directory)',
          placeholder: 'outputDirectory',
          parse: String,
          optional: true,
        },
      ],
    },
  } satisfies TypedCommandParameters<CliFlags, Positionals, CliContext>,
  docs: {
    brief: 'Wrap web apps natively into desktop apps',
    customUsage: [
      '<targetUrl> [outputDirectory] [other options]',
      '--upgrade <pathToExistingApp> [outputDirectory] [other options]',
      { input: '<targetUrl> -n <name>', brief: 'Set the application name' },
      {
        input: '<targetUrl> -p <platform> -a <arch>',
        brief: 'Set the target OS and architecture',
      },
    ],
    fullDescription:
      'For more examples, see https://github.com/nativefier/nativefier/blob/master/CATALOG.md',
  },
  async func(
    this: CliContext,
    { sandbox, ...options }: CliFlags,
    ...[targetUrl, out]: Positionals
  ) {
    await this.build({
      ...options,
      ...resolvePositionals(options, targetUrl, out),
      noSandbox: sandbox === undefined ? undefined : !sandbox,
    });
  },
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const app = buildApplication<CliContext>(
  command,
  {
    name: 'web2desk',
    scanner: {
      allowArgumentEscapeSequence: true,
      caseStyle: 'allow-kebab-for-camel',
    },
    determineExitCode: () => 1,
    localization: {
      text: {
        ...text_en,
        exceptionWhileParsingArguments: errorMessage,
        exceptionWhileRunningCommand: errorMessage,
      },
    },
  },
  {
    help: help<CliContext>({
      brief: 'Print usage information and exit',
      formatting: {
        caseStyle: 'convert-camel-to-kebab',
        onlyRequiredInUsageLine: true,
        useAliasInUsageLine: false,
      },
    }),
    version: version<CliContext>({
      brief: 'Print the installed version and exit',
      info: {
        async getCurrentVersion() {
          const { version } = JSON.parse(
            await readFile(join(__dirname, '../package.json'), 'utf8'),
          ) as { version: string };
          return version;
        },
      },
    }),
  },
);

export async function runCli(
  argv: readonly string[],
  context: CliContext,
): Promise<number> {
  const cliProcess: StricliProcess = {
    stdout: context.process.stdout,
    stderr: context.process.stderr,
    env: context.process.env,
  };
  try {
    await run(app, normalizeArgv(argv), { ...context, process: cliProcess });
  } catch (error: unknown) {
    cliProcess.stderr.write(`${errorMessage(error)}\n`);
    return 1;
  }
  if (cliProcess.exitCode) {
    await run(app, ['--help'], {
      process: { ...cliProcess, stdout: cliProcess.stderr },
      build: context.build,
    });
    return 1;
  }
  return 0;
}

async function build(options: RawOptions): Promise<void> {
  if (options.verbose) {
    log.setLevel('trace');
    debug.enable('electron-packager');
  } else if (options.quiet) {
    log.setLevel('silent');
  } else {
    log.setLevel('info');
  }

  checkInternet();

  if (!options.out && process.env.NATIVEFIER_APPS_DIR) {
    options.out = process.env.NATIVEFIER_APPS_DIR;
  }

  try {
    await buildNativefierApp(options);
  } catch (error: unknown) {
    log.error('Error during build. Run with --verbose for details.', error);
  }
}

if (require.main === module) {
  void runCli(process.argv.slice(2), { process, build }).then((exitCode) => {
    process.exitCode = exitCode;
  });
}
