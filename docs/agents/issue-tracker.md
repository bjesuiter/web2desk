# Issue tracker

Issues and specs live in GitHub Issues for `bjesuiter/web2desk`. Use `gh` from the repo checkout.

- Publish a ticket with `gh issue create`.
- Fetch a ticket and its discussion with `gh issue view <number> --comments`.
- List tickets with `gh issue list` and the relevant state and label filters.
- Update labels with `gh issue edit`, post updates with `gh issue comment`, and resolve tickets with `gh issue close`.

**PRs as a request surface: no.**

## Wayfinding

- Track the map in an issue labelled `wayfinder:map`. Keep notes, decisions, and open questions in its body.
- Link child tickets as GitHub sub-issues and label each `wayfinder:<type>`, where the type is `research`, `prototype`, `grilling`, or `task`. If sub-issues are unavailable, list the tickets in the map body and add `Part of #<map>` to each child.
- Record blockers as GitHub issue dependencies. If dependencies are unavailable, add `Blocked by: #<number>` to the child issue. A ticket is unblocked when all its blockers are closed.
- Choose the first open, unblocked, unassigned child in map order. Claim it with `gh issue edit <number> --add-assignee @me`.
- Resolve a child by posting the answer, closing the issue, and linking the outcome from the map’s decisions.
