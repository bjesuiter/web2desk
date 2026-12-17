# Contributing to Web2Desk

## Issues

Please include the following in your new issue:

- Version of Web2Desk (run `$ web2desk --version`)
- Version of Node.js (run `$ node --version`)
- Command line parameters
- OS and architecture you are running Web2Desk from
- Stack trace from the error message (if any)
- Instructions to reproduce the issue

## Pull Requests

See the [development guide](../HACKING.md) for setup instructions. For changes
that should appear in the next Web2Desk release, [add a bump file](../HACKING.md#bump-files).

We follow the [Airbnb Style Guide](https://github.com/airbnb/javascript), please make sure tests and lints pass when you submit your pull request. 

The following commands might be helpful:

```bash
# Run specs only
vp run test

# Run linter only
vp run lint
```

Thank you so much for your contribution!
