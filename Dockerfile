FROM --platform=linux/amd64 oven/bun:1.4.5-alpine AS bun
FROM --platform=linux/amd64 node:24-bookworm AS build-node
FROM --platform=linux/amd64 rust:1.100.0-bookworm AS icns-wasm
COPY --from=build-node /usr/local/bin/node /usr/local/bin/node
WORKDIR /build/packages/icns-wasm
COPY packages/icns-wasm/rust-toolchain.toml packages/icns-wasm/build.mjs ./
RUN node build.mjs --install-toolchain
COPY packages/icns-wasm/Cargo.* packages/icns-wasm/index.cjs ./
COPY packages/icns-wasm/src ./src
RUN WEB2DESK_ICNS_WASM_CACHE_DIR="$PWD/dist" node build.mjs

FROM --platform=linux/amd64 node:24-alpine
LABEL description="Alpine image to build Nativefier apps"


# Install dependencies and cleanup extraneous files
RUN apk update \
    && apk add bash wine imagemagick dos2unix \
    && rm -rf /var/cache/apk/* \
    && mkdir /nativefier && chown node:node /nativefier \
    && ln -s /nativefier/dist/cli/lib/cli.js /usr/local/bin/web2desk

COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun

# Use node (1000) as default user not root
USER node

WORKDIR /nativefier

# Add sources with node as the owner so that it has the power it needs to build in /nativefier
COPY --chown=node:node . .
COPY --from=icns-wasm --chown=node:node /build/packages/icns-wasm/dist ./packages/icns-wasm/dist

# Fix line endings that may have gotten mangled in Windows
RUN find ./apps -type f -print0 | xargs -0 dos2unix

# Install, build, and test before caching the Electron distributables.
RUN WEB2DESK_ICNS_WASM_CACHE_DIR="$PWD/packages/icns-wasm/dist" bun ci \
    && bun run test:noplaywright \
    && rm -rf /tmp/nativefier* ~/.bun/install/cache ~/.cache/electron \
    && chmod +x dist/cli/lib/cli.js

# Run a {lin,mac,win} build
# 1. to check installation was sucessful
# 2. to cache electron distributables and avoid downloads at runtime
# Also delete generated apps so they don't get added to the Docker layer
# !Important! The `rm -rf` command must be in the same `RUN` command (using an `&&`), to not waste Docker layer space
RUN web2desk https://github.com/nativefier/nativefier /tmp/nativefier \
    && web2desk -p osx https://github.com/nativefier/nativefier /tmp/nativefier \
    && web2desk -p windows https://github.com/nativefier/nativefier /tmp/nativefier \
    && rm -rf /tmp/nativefier


RUN echo Generated Electron cache size: $(du -sh ~/.cache/electron) \
    && echo Final image size: $(du -sh / 2>/dev/null)

ENTRYPOINT ["web2desk"]
CMD ["--help"]
