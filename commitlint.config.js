// Conventional Commits, checked by the commit-msg hook and, for every commit of a pull request, in CI.
export default {
  extends: ['@commitlint/config-conventional'],
  // Dependabot writes `build(deps-dev): bump ...` or `ci(deps): bump ...` with release notes longer
  // than the body limit, and its bodies cannot be configured; without this its pull requests fail
  // the CI job. Case-insensitive, and the scope optional, so a change of prefix does not break it.
  ignores: [
    (message) => /^(build|ci)(\(deps(-dev)?\))?: bump /iu.test(message),
  ],
};
