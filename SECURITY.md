# Security Policy

## Supported versions

| Version | Supported |
|---------|-----------|
| 3.x     | ✅        |
| < 3.0   | ❌        |

Security fixes are released as patch versions of the latest 3.x release.

## Reporting a vulnerability

Please do **not** open a public issue for security problems.

Report vulnerabilities privately via
[GitHub private vulnerability reporting](https://github.com/tobiasbrenner/resilient-http-service/security/advisories/new).
If you cannot use GitHub, send an email to tobias.brenner1981@gmail.com.

Please include:

- the affected version of `resilient-http-client` and of Angular,
- a description of the issue and its impact,
- a minimal reproduction (code snippet or repository),
- a suggested fix, if you have one.

## What to expect

This project is maintained by a single person in their spare time, so these are goals, not guarantees:

- acknowledgement within 7 days,
- an initial assessment within 14 days,
- a fix developed in a private fork and released as a patch version,
- a published GitHub security advisory (with a CVE where applicable) after the release,
- credit for the reporter, unless you prefer to stay anonymous.

## Scope

In scope is the code published to npm as `resilient-http-client`, for example:

- leaking request or response data (headers, bodies, tokens) through events, fail messages or failover responses,
- retry behaviour that can be abused to amplify load, for example a crafted `Retry-After` header that bypasses
  `maxRetryAfterMs`,
- anything that lets untrusted input change the resilience configuration.

Out of scope:

- vulnerabilities in development dependencies that are not shipped in the npm package (build tooling,
  test and documentation generators). These are handled via Dependabot and regular releases.
- vulnerabilities in Angular, RxJS or `tslib` themselves. Please report them to the respective project.
- the [demo application](https://github.com/tobiasbrenner/resilient-http-client-demo).

## Verifying releases

Releases are published from GitHub Actions via npm trusted publishing with provenance.
You can verify the signatures and provenance of your installed packages with `npm audit signatures`.
