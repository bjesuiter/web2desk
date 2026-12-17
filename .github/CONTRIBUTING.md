# Contributing to Web2Desk

## Bug reports

Include these details so others can reproduce the problem.

- Version of Web2Desk (run `web2desk --version`)
- Version of Node.js (run `node --version`)
- Command line parameters
- OS and architecture you are running Web2Desk from
- Stack trace from the error message (if any)
- Instructions to reproduce the issue

## Pull Requests

See the [development guide](../HACKING.md) for setup instructions. For changes
that should appear in the next Web2Desk release, [add a bump file](../HACKING.md#bump-files).

Run [lint and formatting checks](../HACKING.md#linting--formatting) and the
[test suite](../HACKING.md#tests) before submitting your changes.

```bash
vp run lint
vp run test
```
