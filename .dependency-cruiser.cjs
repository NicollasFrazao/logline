// Layer rules, checked by `npm run check:architecture`.
//
//   src/domain          pure: imports nothing outside itself
//   src/application     imports only src/domain
//   src/infrastructure  imports src/domain and src/application
//   src/http            imports src/domain and src/application
//
// src/index.ts is the package entry point: it re-exports the public API.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'A cycle makes load order matter and the layers meaningless.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'domain-imports-only-domain',
      severity: 'error',
      comment: 'The domain is pure: no other module of src/, no npm package, no Node built-in.',
      from: { path: '^src/domain/' },
      to: { pathNot: '^src/domain/' },
    },
    {
      name: 'application-imports-only-domain',
      severity: 'error',
      comment: 'Use cases depend on the domain and on ports they declare; adapters plug in from outside.',
      from: { path: '^src/application/' },
      to: { pathNot: '^src/(domain|application)/' },
    },
    {
      name: 'infrastructure-does-not-import-http',
      severity: 'error',
      comment: 'Adapters meet only through the domain and the application.',
      from: { path: '^src/infrastructure/' },
      to: { path: '^src/http/' },
    },
    {
      name: 'http-does-not-import-infrastructure',
      severity: 'error',
      comment: 'Adapters meet only through the domain and the application.',
      from: { path: '^src/http/' },
      to: { path: '^src/infrastructure/' },
    },
    {
      name: 'adapters-do-not-import-the-entry-point',
      severity: 'error',
      comment: 'src/index.ts is the public surface: it imports the layers, no layer imports it.',
      from: { path: '^src/', pathNot: '^src/index\\.ts$' },
      to: { path: '^src/index\\.ts$' },
    },
    {
      name: 'production-code-does-not-import-tests',
      severity: 'error',
      from: { path: '^src/' },
      to: { path: '^test/' },
    },
    {
      name: 'no-dev-dependencies-in-src',
      severity: 'error',
      comment: 'The published package must not need a devDependency at run time.',
      from: { path: '^src/' },
      to: { dependencyTypes: ['npm-dev'] },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'no-orphans',
      severity: 'error',
      comment: 'A module nothing imports is dead code (entry points excepted).',
      from: {
        orphan: true,
        pathNot: ['^src/index\\.ts$', '\\.d\\.ts$'],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.js', '.mjs'],
    },
  },
};
