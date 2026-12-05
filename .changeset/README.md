# Changesets

Every user-visible change to `packages/handler` gets a changeset: run `npm run changeset`,
pick the bump (patch / minor / major) and describe the change. `npm run version-packages`
turns pending changesets into version bumps and CHANGELOG entries. See ADR-0010.
