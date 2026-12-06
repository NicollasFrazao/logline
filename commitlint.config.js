// Conventional Commits, checked by the commit-msg hook and, for every commit of a pull request, in CI.
export default {
  extends: ['@commitlint/config-conventional'],
  // Dependabot writes `build(deps-dev): Bump ...` and release notes longer than the body limit, and
  // its messages cannot be configured further; without this its pull requests fail the CI job.
  ignores: [
    (message) => /^(build|ci)\(deps(-dev)?\): Bump /u.test(message),
  ],
};
