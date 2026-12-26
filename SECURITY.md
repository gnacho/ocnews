# Security Policy

## Supported versions

Only the latest release receives security fixes. Please keep your
installation up to date.

## Shared articles are public by design

Any article can be published as a read-only page on a URL that needs no
authentication. This is deliberate, and it is the one feature in ocnews that
serves content to someone who is not a user of your server, so it is worth
stating plainly what protects it and what does not.

What protects it:

- a 128-bit token from `crypto/rand`, hex-encoded, which is the whole of the
  access control: there is no second check;
- the page is read-only, serves `GET` only, and carries
  `<meta name="robots" content="noindex">`;
- revoking is immediate, and retention revokes too: the share row is deleted
  with the article (`ON DELETE CASCADE`, with `foreign_keys` on), so the link
  stops working when the article is cleaned up.

What does not protect it:

- nothing else. Anybody holding the link can read the article, including
  anybody the recipient forwards it to. There is no expiry, no password and no
  access log.

Settings → *Shared articles* lists everything a user currently has published,
with its date, so the state is auditable rather than only knowable from the
database.

## Reporting a vulnerability

Report privately via GitHub Security Advisories
(Security tab -> "Report a vulnerability"). Do not open a public issue.

Include a description, the affected version and reproduction steps.
Reports are acknowledged within a few days.
