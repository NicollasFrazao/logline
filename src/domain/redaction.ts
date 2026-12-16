import { PLACEHOLDER } from './markers.js';
import { setOwnProperty } from './own-property.js';
import type { JsonValue } from './safe-json.js';

/**
 * Keys redacted by default, compared in their normalised form (lower case, without `-` and `_`).
 */
export const DEFAULT_REDACTED_KEYS: readonly string[] = [
  'password',
  'passwd',
  'secret',
  'token',
  'accesstoken',
  'refreshtoken',
  'apikey',
  'authorization',
  'cookie',
  'set-cookie',
  'creditcard',
  'cvv',
];

/**
 * How a redacted value is written: `full` replaces it with `[REDACTED]`; `partial` keeps its last
 * four characters after `[REDACTED]`.
 *
 * @example
 * ```ts
 * import { createLogger, type CensorMode } from '@nicollasfrazao/logline';
 *
 * const censor: CensorMode = 'partial';
 *
 * createLogger({ redact: { censor } });
 * ```
 */
export type CensorMode = 'full' | 'partial';

/**
 * How a key is compared with the key rules: `contains` matches a key whose normalised form contains
 * a rule's, `exact` only a key whose normalised form is a rule's.
 *
 * @example
 * ```ts
 * import { createLogger, type KeyMatchMode } from '@nicollasfrazao/logline';
 *
 * const keyMatch: KeyMatchMode = 'exact';
 *
 * createLogger({ redact: { keys: ['ssn'], keyMatch } });
 * ```
 */
export type KeyMatchMode = 'contains' | 'exact';

/**
 * Rules and settings of the redaction a logger applies to every record.
 *
 * @example
 * ```ts
 * import { createLogger, type RedactionOptions } from '@nicollasfrazao/logline';
 *
 * const redact: RedactionOptions = {
 *   keys: ['ssn'],
 *   paths: ['user.email', 'headers.*.token'],
 *   patterns: [/\bACCT-\d{6}\b/],
 * };
 *
 * createLogger({ redact });
 * ```
 */
export interface RedactionOptions {
  /** Keys redacted at any depth, added to the default keys unless `defaults` is off. */
  readonly keys?: readonly string[];

  /**
   * Dotted paths from the root of the tree, where `*` stands for one segment (`user.email`,
   * `headers.*.token`); an array index is a segment.
   */
  readonly paths?: readonly string[];

  /** Patterns whose matches are redacted in any string, added to the built-in value patterns. */
  readonly patterns?: readonly RegExp[];

  /**
   * Whether the default keys and the built-in value patterns (e-mail addresses, bearer tokens,
   * JWTs, card numbers that pass the Luhn check) apply; on by default.
   */
  readonly defaults?: boolean;

  /** How keys are compared with the key rules; `contains` by default. */
  readonly keyMatch?: KeyMatchMode;

  /** How a redacted value is written; `full` by default. */
  readonly censor?: CensorMode;
}

/**
 * Redaction rules compiled once, applied to the plain tree of each record.
 */
export interface Redactor {
  /**
   * Gives a copy of `value` with every value the rules select censored; never mutates `value`.
   *
   * @remarks
   * Walks the tree once. Only the branches that change are copied: an untouched object or array is
   * returned by reference, so the result may share parts with `value`.
   *
   * @param value - A plain tree, as {@link toPlain} makes it.
   *
   * @returns The redacted tree.
   */
  redact: (value: JsonValue) => JsonValue;
}

/** One segment of the path trie. */
interface PathNode {
  readonly children: Map<string, PathNode>;
  wildcard: PathNode | undefined;
  isEnd: boolean;
}

/** The compiled rules, shared by every walk. */
interface CompiledRules {
  readonly isSensitiveKey: (key: string) => boolean;
  readonly pathRoot: PathNode | undefined;
  readonly valuePattern: RegExp | undefined;
  readonly extraPatterns: readonly RegExp[];
  readonly censor: (value: string) => string;
}

const PARTIAL_VISIBLE_CHARACTERS = 4;

/** A value at most this long is censored in full even in `partial` mode, so half of it stays hidden. */
const PARTIAL_MIN_LENGTH = PARTIAL_VISIBLE_CHARACTERS * 2;

const PATH_SEPARATOR = '.';

const WILDCARD_SEGMENT = '*';

const DECIMAL_BASE = 10;

const LUHN_DOUBLE_OVERFLOW = 9;

const NO_NODES: readonly PathNode[] = [];

/**
 * The built-in value patterns, combined so that each string is scanned once. A JWT is three
 * base64url parts whose header starts with `eyJ` (`{"`); a card number is 13 to 19 digits, which may
 * be grouped by spaces or dashes, and is redacted only when it passes the Luhn check.
 *
 * HTTP auth schemes are case-insensitive, so both `Bearer` and `bearer` are matched. After `Bearer`
 * any token is censored; after `bearer`, only a token that holds a digit or is at least 16
 * characters long, so the word "bearer" in prose ("the bearer of bad news") is kept. A JWT and an
 * e-mail address start only where a run of their characters starts (the lookbehinds), so a long
 * run without the rest of the shape is scanned once, not once per word boundary.
 */
const BUILT_IN_VALUE_PATTERN = new RegExp(
  [
    String.raw`(?<jwt>(?<![\w-])eyJ[\w-]+\.[\w-]+\.[\w-]*)`,
    String.raw`(?<bearerPrefix>\b(?:Bearer\s+|bearer\s+(?=[\w.~+/-]*\d|[\w.~+/-]{16})))(?<bearer>[\w.~+/-]+=*)`,
    String.raw`(?<email>(?<![\w.%+-])[\w.%+-]+@[a-zA-Z\d-]+(?:\.[a-zA-Z\d-]+)*\.[a-zA-Z]{2,}\b)`,
    String.raw`(?<card>\b\d(?:[ -]?\d){12,18}\b)`,
  ].join('|'),
  'g',
);

/** Cheap test run before `new URL`: a scheme followed by `//`, and nothing that splits words. */
const ABSOLUTE_URL_PREFIX = /^[a-z][\d+.a-z-]*:\/\/\S+$/i;

const NORMALISED_AWAY = /[-_]/g;

const KEY_VALUE_SEPARATOR = '=';

/**
 * Compiles redaction rules into a {@link Redactor}: a key set, a path trie and the combined value
 * patterns.
 *
 * @remarks
 * A key matches case-insensitively at any depth, arrays of objects included; in `contains` mode its
 * normalised form (lower case, without `-` and `_`) contains a rule's, so `X-Api-Key`, `api_key`
 * and `userApiKey` all match `apikey`. The whole value of a matching key or path is censored. Every
 * string is scanned for the value patterns. A string that is an absolute URL (as {@link toPlain}
 * writes a `URL` instance) loses its user and password, and the values of its query and fragment
 * parameters whose names match the key rules are censored.
 *
 * @param options - The rules added to the defaults, and the censor and key match modes.
 *
 * @returns The compiled rules, to keep and reuse for every record.
 *
 * @throws {RangeError} When a path is empty or has an empty segment (`user..email`).
 */
export function createRedactor(options: RedactionOptions = {}): Redactor {
  const useDefaults = options.defaults ?? true;

  const rules: CompiledRules = {
    isSensitiveKey: compileKeyRules(
      [
        ...(useDefaults ? DEFAULT_REDACTED_KEYS : []),
        ...(options.keys ?? []),
      ],
      options.keyMatch ?? 'contains',
    ),
    pathRoot: compilePaths(options.paths ?? []),
    valuePattern: useDefaults ? BUILT_IN_VALUE_PATTERN : undefined,
    extraPatterns: (options.patterns ?? []).map((pattern) => new RegExp(
      pattern.source,
      pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`,
    )),
    censor: options.censor === 'partial' ? censorPartially : censorFully,
  };

  const rootNodes = rules.pathRoot === undefined ? NO_NODES : [rules.pathRoot];

  return {
    redact: (value) => redactValue(
      value,
      rootNodes,
      rules,
    ),
  };
}

/**
 * Tells whether `digits` passes the Luhn check, the checksum every payment card number carries.
 */
function passesLuhn(digits: string): boolean {
  let sum = 0;
  let isDoubled = false;

  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number.parseInt(
      digits.charAt(index),
      DECIMAL_BASE,
    );

    if (isDoubled) {
      digit *= 2;

      if (digit > LUHN_DOUBLE_OVERFLOW) {
        digit -= LUHN_DOUBLE_OVERFLOW;
      }
    }

    sum += digit;
    isDoubled = !isDoubled;
  }

  return sum % DECIMAL_BASE === 0;
}

function normaliseKey(key: string): string {
  return key.toLowerCase().replaceAll(
    NORMALISED_AWAY,
    '',
  );
}

function escapeRegExp(text: string): string {
  return text.replaceAll(
    /[$()*+.?[\\\]^{|}]/g,
    String.raw`\$&`,
  );
}

function compileKeyRules(
  keys: readonly string[],
  mode: KeyMatchMode,
): (key: string) => boolean {
  const normalised = new Set(keys.map(normaliseKey).filter((key) => key !== ''));

  if (normalised.size === 0) {
    return () => false;
  }

  if (mode === 'exact') {
    return (key) => normalised.has(normaliseKey(key));
  }

  const pattern = new RegExp(Array.from(
    normalised,
    escapeRegExp,
  ).join('|'));

  return (key) => pattern.test(normaliseKey(key));
}

function compilePaths(paths: readonly string[]): PathNode | undefined {
  if (paths.length === 0) {
    return undefined;
  }

  const root = createPathNode();

  for (const path of paths) {
    let node = root;

    for (const segment of path.split(PATH_SEPARATOR)) {
      if (segment === '') {
        throw new RangeError(`Invalid redaction path "${path}": a segment is empty.`);
      }

      node = childNode(
        node,
        segment,
      );
    }

    node.isEnd = true;
  }

  return root;
}

function createPathNode(): PathNode {
  return {
    children: new Map(),
    wildcard: undefined,
    isEnd: false,
  };
}

function childNode(
  node: PathNode,
  segment: string,
): PathNode {
  if (segment === WILDCARD_SEGMENT) {
    node.wildcard ??= createPathNode();

    return node.wildcard;
  }

  let child = node.children.get(segment);

  if (child === undefined) {
    child = createPathNode();

    node.children.set(
      segment,
      child,
    );
  }

  return child;
}

/**
 * Follows `segment` from every node the walk is on.
 *
 * @returns The nodes reached; empty when no path goes on through `segment`.
 */
function followSegment(
  nodes: readonly PathNode[],
  segment: string,
): readonly PathNode[] {
  if (nodes.length === 0) {
    return NO_NODES;
  }

  const next: PathNode[] = [];

  for (const node of nodes) {
    const child = node.children.get(segment);

    if (child !== undefined) {
      next.push(child);
    }

    if (node.wildcard !== undefined) {
      next.push(node.wildcard);
    }
  }

  return next;
}

function censorFully(): string {
  return PLACEHOLDER.redacted;
}

function censorPartially(value: string): string {
  return value.length > PARTIAL_MIN_LENGTH
    ? `${PLACEHOLDER.redacted}${value.slice(-PARTIAL_VISIBLE_CHARACTERS)}`
    : PLACEHOLDER.redacted;
}

/**
 * Censors a whole value selected by a key or a path; a value that is not a string is censored in
 * full, since its last characters say nothing useful.
 */
function censorValue(
  value: JsonValue,
  rules: CompiledRules,
): string {
  return typeof value === 'string' ? rules.censor(value) : PLACEHOLDER.redacted;
}

/**
 * Redacts one value of the tree and, for a container, everything under it.
 *
 * @returns The value itself when nothing under it changed, or its redacted copy.
 */
function redactValue(
  value: JsonValue,
  nodes: readonly PathNode[],
  rules: CompiledRules,
): JsonValue {
  if (typeof value === 'string') {
    return redactString(
      value,
      rules,
    );
  }

  if (
    typeof value !== 'object'
    || value === null
  ) {
    return value;
  }

  return isJsonArray(value)
    ? redactItems(
        value,
        nodes,
        rules,
      )
    : redactEntries(
        value,
        nodes,
        rules,
      );
}

function isJsonArray(value: object): value is readonly JsonValue[] {
  return Array.isArray(value);
}

function redactItems(
  items: readonly JsonValue[],
  nodes: readonly PathNode[],
  rules: CompiledRules,
): readonly JsonValue[] {
  let copy: JsonValue[] | undefined;

  for (const [
    index,
    item,
  ] of items.entries()) {
    const next = followSegment(
      nodes,
      String(index),
    );

    const redacted = next.some((node) => node.isEnd)
      ? censorValue(
          item,
          rules,
        )
      : redactValue(
          item,
          next,
          rules,
        );

    if (redacted !== item) {
      copy ??= [...items];
      copy[index] = redacted;
    }
  }

  return copy ?? items;
}

function redactEntries(
  entries: Readonly<Record<string, JsonValue>>,
  nodes: readonly PathNode[],
  rules: CompiledRules,
): Readonly<Record<string, JsonValue>> {
  let copy: Record<string, JsonValue> | undefined;

  for (const [
    key,
    child,
  ] of Object.entries(entries)) {
    const next = followSegment(
      nodes,
      key,
    );

    const redacted = rules.isSensitiveKey(key) || next.some((node) => node.isEnd)
      ? censorValue(
          child,
          rules,
        )
      : redactValue(
          child,
          next,
          rules,
        );

    if (redacted !== child) {
      copy ??= copyEntries(entries);

      setOwnProperty(
        copy,
        key,
        redacted,
      );
    }
  }

  return copy ?? entries;
}

function copyEntries(entries: Readonly<Record<string, JsonValue>>): Record<string, JsonValue> {
  const copy: Record<string, JsonValue> = {};

  for (const [
    key,
    child,
  ] of Object.entries(entries)) {
    setOwnProperty(
      copy,
      key,
      child,
    );
  }

  return copy;
}

function redactString(
  value: string,
  rules: CompiledRules,
): string {
  let result = ABSOLUTE_URL_PREFIX.test(value)
    ? redactUrl(
        value,
        rules,
      )
    : value;

  if (rules.valuePattern !== undefined) {
    result = result.replaceAll(
      rules.valuePattern,
      (
        match,
        ...captures: unknown[]
      ) => censorBuiltInMatch(
        match,
        captures.at(-1) as Partial<Record<string, string>>,
        rules,
      ),
    );
  }

  for (const pattern of rules.extraPatterns) {
    result = result.replaceAll(
      pattern,
      (match) => rules.censor(match),
    );
  }

  return result === value ? value : result;
}

/**
 * Censors one match of the built-in value patterns, given the named groups it filled.
 *
 * @returns The censored text; the match itself when it is a card number that fails the Luhn check.
 */
function censorBuiltInMatch(
  match: string,
  groups: Partial<Record<string, string>>,
  rules: CompiledRules,
): string {
  const {
    bearerPrefix,
    bearer,
    card,
  } = groups;

  if (
    bearerPrefix !== undefined
    && bearer !== undefined
  ) {
    return `${bearerPrefix}${rules.censor(bearer)}`;
  }

  if (
    card !== undefined
    && !passesLuhn(card.replaceAll(
      /\D/g,
      '',
    ))
  ) {
    return match;
  }

  return rules.censor(match);
}

/**
 * Removes the user and password of an absolute URL and censors its sensitive query and fragment
 * parameters.
 *
 * @returns The redacted URL, or `value` itself when it does not parse as a URL.
 */
function redactUrl(
  value: string,
  rules: CompiledRules,
): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return value;
  }

  const hasCredentials = url.username !== '' || url.password !== '';

  const search = redactParameters(
    url.search,
    rules,
  );

  const hash = redactParameters(
    url.hash,
    rules,
  );

  if (
    !hasCredentials
    && search === url.search
    && hash === url.hash
  ) {
    return value;
  }

  url.username = '';
  url.password = '';

  const href = url.href;

  return `${href.slice(
    0,
    href.length - url.search.length - url.hash.length,
  )}${search}${hash}`;
}

/**
 * Censors the values of the parameters of a query (`?a=1&b=2`) or a fragment (`#a=1`) whose names
 * match the key rules.
 *
 * @returns The part with its leading `?` or `#`, unchanged when nothing matched.
 */
function redactParameters(
  part: string,
  rules: CompiledRules,
): string {
  if (!part.includes(KEY_VALUE_SEPARATOR)) {
    return part;
  }

  const body = part.slice(1);

  const redacted = body.split('&').map((parameter) => redactParameter(
    parameter,
    rules,
  )).join('&');

  return redacted === body ? part : `${part.charAt(0)}${redacted}`;
}

/**
 * Censors the value of one `name=value` parameter whose name matches the key rules.
 *
 * @returns The parameter, censored or as it was.
 */
function redactParameter(
  parameter: string,
  rules: CompiledRules,
): string {
  const separatorIndex = parameter.indexOf(KEY_VALUE_SEPARATOR);

  if (separatorIndex === -1) {
    return parameter;
  }

  const name = parameter.slice(
    0,
    separatorIndex,
  );

  if (!rules.isSensitiveKey(decodeName(name))) {
    return parameter;
  }

  return `${name}${KEY_VALUE_SEPARATOR}${rules.censor(parameter.slice(separatorIndex + 1))}`;
}

/**
 * Decodes a parameter name, keeping it as it is when its percent-encoding is broken.
 */
function decodeName(name: string): string {
  try {
    return decodeURIComponent(name.replaceAll(
      '+',
      ' ',
    ));
  } catch {
    return name;
  }
}
