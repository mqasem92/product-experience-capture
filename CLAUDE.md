# Rules for this project

Product Experience Capture: a Chromium extension (Manifest V3, plain JavaScript, no build step) that records product journeys into `.pxcap` files.
**In maintenance since 1.0.1.** Start with [docs/README.md](docs/README.md).

## Documentation is part of the Definition of Done (mandatory)

1. Every feature, bug fix, architectural change, configuration change or release includes updates to **all** affected documentation. Not optional, not later.
2. **Commit code and its documentation together.**
3. Keep true: diagrams, specifications, user guide, compatibility, test results, known limitations, changelog.
4. Update or remove what is outdated or superseded.
5. **Never document something proposed as implemented.** Ideas go under *Deferred* in docs/DECISIONS.md.
6. Say how a thing is known: run, simulated, read, or open. Never claim a test that was not run. **On a real Mac only the owner's manual test has been run (reported successful); the automated tests have not been run there.**

Before finishing any change, go through [which document for which change](docs/DEVELOPMENT.md#which-document-for-which-change) and say which documents you updated, or why none needed it. Each fact has [one home](docs/README.md#where-each-fact-lives): link, do not copy.

## Boundaries

- **Only this repository.** The application that reads `.pxcap` files and the private integration kit are separate projects: do not open or change them.
- **The repository is public** (the owner's decision): everything pushed can be read by anyone. Licensing stays "all rights reserved".
- **Ask first:** releasing, tagging, making anything public, new features, permissions, dependencies, licenses.
- **Never commit** recordings, pictures of real products, customer, company or personal data, or code of other projects. Commit with the GitHub noreply address.
- Do only what was asked. No redesign, no refactoring along the way.

## Code

- Never change `key` in `extension/manifest.json`, published tags, or stored data without a migration.
- Read [changing it safely](docs/DEVELOPMENT.md#changing-it-safely) before editing `extension/`.
- No rules for one product. Never invent screens, transitions or actions. Never loosen a limit to pass a test.
- Windows and macOS alike: no system-specific paths or keys in tests and scripts.

## Tests

- Run [only what the change could break](docs/TESTING.md#which-tests-for-which-change). The full three-browser suite is for full releases. Documents need no tests.
- `npm run test:unit` takes seconds; `npm test` over 5 minutes: run it in the background.
- See a new test fail without its fix.

## Releases

Follow [docs/RELEASING.md](docs/RELEASING.md). Only when asked.
