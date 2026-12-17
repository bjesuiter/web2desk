// Older custom Electron runtimes may lack native source map support.
process.setSourceMapsEnabled?.(true);
// oxlint-disable-next-line typescript/no-var-requires -- Node must see the map when it loads the bundle.
require('./app');
