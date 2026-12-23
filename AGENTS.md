# VectorCast development

- Preserve the standalone project's attribution to the original HackRPI team. Do not modify the school/hackathon repository when working here.
- Weather suitability is exploratory, not tick survival or disease risk. Bird reports are independent observation counts, not migration, abundance or stopovers. Preserve missing values, source freshness and the separation of layers.
- Use separate worktrees for independent substantial tasks; establish acceptance tests first. Ordinary CI is offline with respect to data providers; use mocked data, not live provider calls, during development verification.
- Install with `npm --prefix web ci`; run `bash scripts/check.sh` for Python, JS, typecheck and project-path build. CI also builds and smoke-tests the container. Run the app and verify affected map interactions for UI changes.
- No live collection, release, tag, merge or deployment without the owner's approval, except the existing explicitly enabled scheduled Pages refresh. Do not modify production secrets or enable broader permissions.
- Keep diffs small, retain tests, review meaningful changes once, and report actual tests, known limitations and rollback.
