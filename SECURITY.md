# Security policy

## Reporting a vulnerability

Please do not open a public issue. Report it privately through GitHub's
[private vulnerability reporting](https://github.com/NicollasFrazao/logline/security/advisories/new)
with:

- what an attacker or a careless caller can do (for example: get a secret past redaction, forge a
  second record with a crafted value, make logging throw or grow memory without limit);
- the call, the configuration or the test that reproduces it;
- the version or commit you tested.

You can expect an acknowledgement within a week. Fixes are released from `master` and credited in
the advisory unless you prefer otherwise.

## Supported versions

Until the first release, only the latest commit on `master` is supported. After it, only the latest
published version.

## Scope

In scope: redaction (of fields, errors, bindings and request context), the JSON serialization of a
record, the bounds of every buffer, and anything that makes the package load or run code a service
did not ask for (including the AWS SDK outside the `./firehose` entry point).

Out of scope: what a service chooses to log without a redaction rule for it, and the security of the
destinations the transports write to (files, Amazon Kinesis Data Firehose).

The rules every change follows are in [`.context/docs/security.md`](.context/docs/security.md).
