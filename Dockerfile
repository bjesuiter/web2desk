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


# Install dependencies and cleanup extraneous files
RUN apk update \
    && apk add bash wine imagemagick dos2unix \
    && rm -rf /var/cache/apk/* \
    && mkdir /web2desk && chown node:node /web2desk \
    && ln -s /web2desk/dist/cli/lib/cli.js /usr/local/bin/web2desk

COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun

# Use node (1000) as default user not root
USER node

WORKDIR /web2desk

# Let the node user build from the copied sources.
COPY --chown=node:node . .
COPY --from=icns-wasm --chown=node:node /build/dist/icns-wasm ./dist/icns-wasm

# Fix line endings that may have gotten mangled in Windows
RUN find ./apps -type f -print0 | xargs -0 dos2unix

# Install, build, and test before caching the Electron distributables.
RUN mkdir /tmp/web2desk-tests \
    && export TMPDIR=/tmp/web2desk-tests \
    && bun ci \
    && bun run test:noplaywright \
    && rm -rf /tmp/web2desk-tests ~/.bun/install/cache ~/.cache/electron \
    && chmod +x dist/cli/lib/cli.js

# Verify all three packaging targets and keep the Electron downloads cached.
# Remove the generated apps and temporary files within the same layer.
RUN mkdir /tmp/web2desk \
    && export TMPDIR=/tmp/web2desk \
    && web2desk https://github.com/bjesuiter/web2desk /tmp/web2desk \
    && web2desk -p osx https://github.com/bjesuiter/web2desk /tmp/web2desk \
    && web2desk -p windows https://github.com/bjesuiter/web2desk /tmp/web2desk \
    && rm -rf /tmp/web2desk


RUN echo Generated Electron cache size: $(du -sh ~/.cache/electron) \
    && echo Final image size: $(du -sh / 2>/dev/null)

ENTRYPOINT ["web2desk"]
CMD ["--help"]
