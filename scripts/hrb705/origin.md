# HRB705 TLS and release verification

The go-live controller calls `bash scripts/hrb705/origin.sh`. Its only domain is
`hrb.it.com`. Dry runs need no DNS, ACME account, credentials, root access or
running server. All other operations require root on a machine whose short
hostname is HRB705. No DNS records, firewall rules, Cloudflare account settings,
system trust stores or camera services are changed.

## Host contract

| Setting | Accepted value |
| --- | --- |
| `HRB_STATE_DIR` | A new private root-owned release directory (0700). Paths and ancestors must be root-owned with no group or world write permissions. |
| `HRB_SHA` | Full lowercase Git commit from the verified candidate. |
| `HRB_ASSET_DIGEST` | Lowercase SHA-256 of the built dist/public/index.html supplied by the controller. |
| `HRB_TLS_PROXY` | `auto` uses the running Docker container `hrb_caddy` when present, otherwise Nginx. Explicit `caddy` and `nginx` are supported. |
| `HRB_TLS_MODE` | `letsencrypt` by default, or `cloudflare` for an existing Cloudflare Origin certificate. |
| `HRB_ACME_EMAIL` | ACME contact for Let's Encrypt. The Nginx path invokes Certbot with agreement to its terms. |
| `HRB_ACME_WEBROOT` | Nginx only. Existing HTTP-01 webroot served at port 80, default /var/www/letsencrypt. |
| `HRB_NGINX_SITE` | Active regular configuration file under /etc/nginx, default /etc/nginx/sites-available/hrb.it.com. |
| `HRB_ORIGIN_CA_SHA256` | Independently obtained SHA-256 of the DER-encoded Cloudflare Origin CA certificate, mandatory in cloudflare mode. |

Caddy requires a single bind mount for /etc/caddy or /etc/caddy/Caddyfile.
Only one standalone `hrb.it.com {` or `https://hrb.it.com {` site is accepted.
A simple TLS directive or the generated ACME block can be replaced. Custom TLS
blocks are rejected. Native Caddy ACME handles issuance and renewals. The only
upstream edit supported changes an explicit `reverse_proxy /api/* host:8001`
to the same host on 3101. Other routes, including n8n routes, are retained.
Caddy validates the candidate and reloads the exact supplied bytes through
stdin. The host file is updated atomically. For a single-file bind, the old
inode can remain visible inside the container until remount. The active
configuration comes from the supplied bytes and the persisted one from the host.

Nginx requires a single matching HTTPS server with a standalone name, an SSL
listen directive on 443 and one direct certificate and key directive. Certbot
uses a dedicated hrb705-canonical lineage. Issued files are verified and copied
to an immutable chain-specific directory for reversible cutover. Renewed
Certbot files are picked up on the next verified installation. This module
does not add a renewal timer. It tests syntax, checks the loaded site path,
then requests a graceful reload. No proxy process is restarted by the script.

Cloudflare requires root-owned `fullchain.pem`, `privkey.pem` (0600) and
`origin-ca.pem` in /etc/hrb/tls/cloudflare. Caddy also needs a read-only
bind mount from /etc/hrb/tls/hrb.it.com to /etc/caddy/tls with access for the
container process. A private origin CA is trusted only for the origin check.
Public HTTPS always uses the regular system trust store. Successful probes
demonstrate trusted origin TLS and the observed public response. They do not
assert a particular encryption setting on a remote control panel.

## Transactions

1. `--apply` writes the old site file and a hash journal under HRB_STATE_DIR,
   installs the candidate and checks the presented origin certificate over
   127.0.0.1:443 with SNI. It requires an exact SAN for hrb.it.com and more
   than 24 hours of validity. Static certificate pairs also require matching
   public keys and a trusted chain. A failed cutover triggers restoration.
2. `--probe` invalidates any preceding live receipt, checks the active bundle
   and queries /api/health, /api/version and /ready on the application at
   127.0.0.1:3101, the local HTTPS origin and the public HTTPS endpoint. All
   nine responses must be HTTP 200 and meet the release contract within five
   seconds. It rejects redirects, unreachable dependencies, duplicate dependency
   identities, unexpected Maps activation, non-global public peers, TLS or SHA
   mismatches and HTTP 526. A success writes origin-live.json. No secret
   material or complete responses are logged.
3. `--rollback` is idempotent for the same transaction. A different SHA or
   changes to the site file outside the transaction block restoration. Rollback
   restores saved configuration and reloads the previous proxy setup. It does
   not revoke issued certificates or claim that an older bundle is healthy.

Offline checks use temporary keys, a loopback TLS server and proxy command
mocks. Neither check contacts the public site or a certificate authority.

```sh
bash scripts/hrb705/origin.sh --dry-run
/usr/bin/python3 -IB scripts/hrb705/origin_test.py
```
