import { contextBridge, ipcRenderer, webFrame } from 'electron';

type NotificationHooks = {
  created: () => void;
  clicked: () => void;
};

// Electron serializes this function into the website's main world.
function installNotificationHooks(hooks: NotificationHooks | undefined): void {
  if (!hooks || typeof window.Notification !== 'function') {
    return;
  }

  const { apply, construct } = Reflect;
  // oxlint-disable-next-line typescript/unbound-method -- Keep the native method and provide its receiver below.
  const addEventListener = EventTarget.prototype.addEventListener;
  window.Notification = new Proxy(window.Notification, {
    construct(
      target,
      args: ConstructorParameters<typeof Notification>,
      newTarget,
    ) {
      const notification = construct(target, args, newTarget) as Notification;
      apply(addEventListener, notification, [
        'click',
        (event: Event) => {
          if (event.isTrusted) {
            hooks.clicked();
          }
        },
      ]);
      hooks.created();
      return notification;
    },
  });
}

const hooks: NotificationHooks = {
  created: () => ipcRenderer.send('notification'),
  clicked: () => ipcRenderer.send('notification-click'),
};

if (process.isMainFrame) {
  if (!process.contextIsolated) {
    installNotificationHooks(hooks);
  } else if (typeof contextBridge.executeInMainWorld === 'function') {
    contextBridge.executeInMainWorld({
      func: installNotificationHooks,
      args: [hooks],
    });
  } else {
    // Older explicitly selected Electron runtimes lack executeInMainWorld.
    let hooksClaimed = false;
    contextBridge.exposeInMainWorld('__web2deskTakeNotificationHooks', () => {
      if (hooksClaimed) {
        return;
      }
      hooksClaimed = true;
      return hooks;
    });
    webFrame
      .executeJavaScript(
        `(${installNotificationHooks.toString()})(window.__web2deskTakeNotificationHooks())`,
      )
      .catch((error: unknown) =>
        console.error('Could not install notification hooks', error),
      );
  }
}

ipcRenderer.on('params', (_event, message: string) => {
  const appArgs: unknown = JSON.parse(message);
  console.info('nativefier.json', appArgs);
});

ipcRenderer.on('debug', (_event, message: string) => {
  console.debug('ipcRenderer.debug', message);
});
