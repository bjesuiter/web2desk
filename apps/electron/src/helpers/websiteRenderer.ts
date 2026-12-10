import fs from 'node:fs';
import path from 'node:path';

import { BrowserWindow, desktopCapturer, dialog, webContents } from 'electron';
import type { DesktopCapturerSource, Session, WebContents } from 'electron';

import { INJECT_DIR, isWayland } from './helpers';
import * as log from './loggingHelper';

const websiteContents = new WeakSet<WebContents>();
const registeredSessions = new WeakSet<Session>();

function injectScripts(contents: WebContents): void {
  if (!fs.existsSync(INJECT_DIR)) {
    return;
  }

  try {
    const files = fs.readdirSync(INJECT_DIR, { withFileTypes: true });
    for (const file of files) {
      if (!file.isFile() || !file.name.endsWith('.js')) {
        continue;
      }
      const script = fs.readFileSync(path.join(INJECT_DIR, file.name), 'utf8');
      // Each install-time script gets its own scope, as with the old CommonJS preload.
      contents
        .executeJavaScript(`void function () {\n${script}\n}();`)
        .catch((error: unknown) =>
          log.error('Could not run inject', file.name, error),
        );
    }
  } catch (error: unknown) {
    log.error('Could not read the app inject directory', error);
  }
}

async function chooseDisplayMediaSource(
  window: BrowserWindow,
  origin: string,
): Promise<DesktopCapturerSource | undefined> {
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 0, height: 0 },
  });
  if (sources.length === 0 || window.isDestroyed()) {
    return undefined;
  }
  if (isWayland() && sources.length === 1) {
    // PipeWire already ran the system picker and returned the selected source.
    return sources[0];
  }

  const result = await dialog.showMessageBox(window, {
    type: 'question',
    title: 'Share screen',
    message: `Choose a screen or window to share with ${origin}.`,
    buttons: ['Cancel', ...sources.map((source) => source.name)],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return sources[result.response - 1];
}

function registerDisplayMediaHandler(session: Session): void {
  session.setDisplayMediaRequestHandler((request, respond) => {
    const { frame, securityOrigin, userGesture, videoRequested } = request;
    const contents = frame && webContents.fromFrame(frame);
    const window = contents && BrowserWindow.fromWebContents(contents);
    if (
      !frame ||
      !userGesture ||
      !videoRequested ||
      !contents ||
      !window ||
      !websiteContents.has(contents)
    ) {
      respond(null);
      return;
    }

    const requestedUrl = frame.url;
    chooseDisplayMediaSource(window, securityOrigin)
      .then((source) => {
        if (
          !source ||
          contents.isDestroyed() ||
          webContents.fromFrame(frame) !== contents ||
          frame.url !== requestedUrl
        ) {
          return null;
        }
        return { video: source };
      })
      .catch((error: unknown) => {
        log.debug('Could not select a screen share source', error);
        return null;
      })
      .then(respond)
      .catch((error: unknown) =>
        log.error('Could not complete the screen share request', error),
      );
  });
}

export function setupWebsiteRendererFeatures(window: BrowserWindow): void {
  const contents = window.webContents;
  websiteContents.add(contents);
  if (
    typeof contents.session.setDisplayMediaRequestHandler === 'function' &&
    !registeredSessions.has(contents.session)
  ) {
    registerDisplayMediaHandler(contents.session);
    registeredSessions.add(contents.session);
  }
  contents.on('dom-ready', () => injectScripts(contents));
}
