FROM --platform=linux/amd64 oven/bun:1.4.5-alpine AS bun
FROM --platform=linux/amd64 node:24-bookworm AS build-node
FROM --platform=linux/amd64 rust:1.100.0-bookworm AS icns-wasm
COPY --from=build-node /usr/local/bin/node /usr/local/bin/node
WORKDIR /build/packages/icns-wasm
COPY packages/icns-wasm/rust-toolchain.toml packages/icns-wasm/build.mjs ./
RUN node build.mjs --install-toolchain
COPY packages/icns-wasm/Cargo.* packages/icns-wasm/index.cjs ./
COPY packages/icns-wasm/src ./src
RUN node build.mjs

FROM --platform=linux/amd64 node:24-alpine
LABEL description="Alpine image to build Web2Desk apps"


# Windows upgrades use Wine to read metadata from the existing executable.
RUN apk add --no-cache wine \
    && mkdir /web2desk && chown node:node /web2desk \
    && ln -s /web2desk/dist/cli/lib/cli.js /usr/local/bin/web2desk

# Use node (1000) as default user not root
USER node

WORKDIR /web2desk

# Let the node user build from the copied sources.
COPY --chown=node:node . .
COPY --from=icns-wasm --chown=node:node /build/dist/icns-wasm ./dist/icns-wasm

# Install, build, and test before caching the Electron distributables.
ARG WEB2DESK_RELEASE_TAG
RUN --mount=type=bind,from=bun,source=/usr/local/bin/bun,target=/usr/local/bin/bun \
    mkdir /tmp/web2desk-tests \
    && export TMPDIR=/tmp/web2desk-tests \
    && npm_config_cache=/tmp/web2desk-vp npm exec --yes --package=vite-plus@1.8.0 -- vp install --frozen-lockfile \
    && ./node_modules/.bin/vp run --no-cache test \
    && rm -rf /tmp/web2desk-tests /tmp/web2desk-vp ~/.bun/install/cache ~/.cache/electron \
    && chmod +x dist/cli/lib/cli.js

# Verify icon conversion for all three targets and keep the Electron downloads cached.
# Remove the generated apps and temporary files within the same layer.
RUN mkdir /tmp/web2desk \
    && export TMPDIR=/tmp/web2desk \
    && node dist/cli/lib/icns-wasm/index.cjs packages/icns-wasm/fixtures/png.icns > /tmp/web2desk/icon.png \
    && web2desk --platform linux --arch x64 --name IconSmoke \
        --icon packages/icns-wasm/fixtures/png.icns https://example.com/ /tmp/web2desk \
    && test -s /tmp/web2desk/IconSmoke-linux-x64/resources/app/icon.png \
    && web2desk --platform osx --arch x64 --name IconSmoke --tray true \
        --icon /tmp/web2desk/icon.png https://example.com/ /tmp/web2desk \
    && test -s /tmp/web2desk/IconSmoke-darwin-x64/IconSmoke.app/Contents/Resources/electron.icns \
    && test -s /tmp/web2desk/IconSmoke-darwin-x64/IconSmoke.app/Contents/Resources/app/icon.png \
    && web2desk --platform windows --arch x64 --name IconSmoke \
        --icon /tmp/web2desk/icon.png https://example.com/ /tmp/web2desk \
    && test -s /tmp/web2desk/IconSmoke-win32-x64/resources/app/icon.ico \
    && test -s /tmp/web2desk/IconSmoke-win32-x64/IconSmoke.exe \
    && rm -rf /tmp/web2desk


RUN echo Generated Electron cache size: $(du -sh ~/.cache/electron) \
    && echo Final image size: $(du -sh / 2>/dev/null)

ENTRYPOINT ["web2desk"]
CMD ["--help"]
