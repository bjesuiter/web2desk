# Contributing to Nativefier

## Issues

Please include the following in your new issue:

- Version of Nativefier (run `$ web2desk --version`)
- Version of Node.js (run `$ node --version`)
- Command line parameters
- OS and architecture you are running Nativefier from
- Stack trace from the error message (if any)
- Instructions to reproduce the issue

## Pull Requests

See the [development guide](../HACKING.md) for setup instructions. For changes
that should appear in the next Web2Desk release, [add a changeset](../HACKING.md#changesets).

We follow the [Airbnb Style Guide](https://github.com/airbnb/javascript), please make sure tests and lints pass when you submit your pull request. 

The following commands might be helpful:

```bash
# Run specs only
bun run test

# Run linter only
bun run lint
```

Thank you so much for your contribution!
