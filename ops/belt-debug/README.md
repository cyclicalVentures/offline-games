# Belt Foundry upload operations

Kenneth authorized a dedicated upload-only Tailscale Funnel on his VPS. The game release remains separate. This directory contains the service unit, certificate renewal job, private filesystem reader and synthetic commissioning probe. [The player and replay guide](../../docs/belt-foundry/host-debug.md) describes sensitive data and coverage.

## Active configuration

| Setting | Value |
| --- | --- |
| HTTPS upload URL | `https://vps-40030206.quoll-basking.ts.net:10000/v1/belt/log` |
| Public Ed25519 receipt key, raw JWK x | `sZZ-u4LEhZZFkzMGLHQrBPonmEwTrQ_ZuhFqzR5_pLM` |
| Browser origin | `https://cyclicalventures.github.io` |
| Funnel | Only TCP 10000 forwarded to the dedicated TLS service at `127.0.0.1:8443` |
| Service | `belt-debug.service`, unprivileged non-login identity `belt-debug` |
| Certificate | `belt-debug-cert.timer` checks daily, renews with 14 days remaining and restarts only this receiver on successful replacement |
| Private storage | `/var/lib/belt-debug`, mode `0700`, artifacts mode `0600` |
| Token for owner provisioning | `/etc/belt-debug/upload-token`, root-only `0600`. Transfer privately through the owner's approved channel. Never paste into a transcript or issue. |
| Server credential directory | `/etc/belt-debug` root-only. The daemon receives a digest and dedicated signing and TLS files through systemd. It cannot read the owner token file. |

The HTTPS site is reachable from the internet without a Tailscale app on the phone. Access requires a manually entered bearer token. CORS checks an exact origin, shared by pages on that GitHub Pages host. It is not authentication. The service accepts only the approved preflight and authenticated POST on the exact path. GET, file reads, directories, arbitrary paths and query strings are denied. No new Caddy site, public SSH access, firewall rule or broad tailnet policy is required. The approved Funnel passes TLS through to Node. Leave unrelated routes, including public 443 for the shared stack, alone. See [Tailscale Funnel TCP forwarding](https://tailscale.com/kb/1311/tailscale-funnel) and [certificate renewal](https://tailscale.com/kb/1153/enabling-https).

The URL and verification key are public defaults in production client builds. A matched pair of `VITE_BELT_DEBUG_URL` and `VITE_BELT_DEBUG_PUBLIC` can override them for isolated testing. An empty pair disables uploads. Never put any secret into a Vite variable. Use identical public settings for release preparation and reproduction. See [Vite public configuration](https://vite.dev/guide/env-and-mode).

## Security and capacity checklist

- The upload token contains 32 random bytes encoded as unpadded base64url. The daemon uses a constant-time SHA-256 digest comparison before consuming the body, including requests with `Expect: 100-continue`. A token grants no read permission. Rotate privately by replacing the token and its exact string digest together, then restart just the receiver. Keep the Ed25519 key stable across retries. It is separate from TLS and game publishing credentials.
- One request carries one gzip member, `Content-Type: application/gzip`, an explicit length and the lowercase SHA-256 of the original UTF-8 NDJSON in `X-Bundle-Id`. The body is at most 25,000,000 bytes including gzip overhead. Decoded NDJSON has a separate 25,000,000-byte cap. There is no multipart or base64 transport. Node limits HTTP headers to 8,192 bytes. Chunked transfer, extra compression, gzip metadata, trailing members, bad sizes, wrong checksums, unknown fields and invalid data are rejected. Validate in a single pass. No uploaded code runs.
- Each process permits eight connections, two active upload bodies, 60 requests and 12 POST attempts per minute, shared across clients. TLS handshake, header, idle and total request limits are 8 s, 10 s, 45 s and 15 minutes. The phone's total window includes preparation. No automatic retry. Rate counters reset on restart. An internet-facing service can be temporarily rate-limited by other requests.
- One service owns the directory. Files are named by the digest alone. It repacks validated documents, fsyncs, links atomically, fsyncs the directory, then returns the ID and Ed25519 signature of `belt-log-v1:` followed by that ID. A repeat compares the stored decoded bytes and returns the same signed receipt. No new object is created during retention. The signature proves successful intake and does not grant perpetual storage or certify the client's account of events.
- Hard limits are 100 artifacts and 200,000,000 bytes of stored gzip files. Before each new write the receiver requires room for the packed bytes plus 1 MiB of overhead above a 500 MiB free-space reserve. It rechecks free space before linking. HTTP 507 leaves unexpired logs alone. Other shared workloads can use disk independently. The receiver cannot guarantee an OS-wide reservation. Pruning at startup, before persistence and hourly while running removes only its own expired artifacts after 14 days and abandoned temporary files after one hour. Other files are untouched. Backup retention is separate.
- No access log, payload log, IP capture from HTTP, credential in a URL, public listing, download or admin route. The live unit suppresses stdout, stderr and core dumps. Operational state and encrypted network transport can still produce infrastructure metadata. Gzip at rest is not encryption. Restrict local administrative and backup access. See [OWASP REST security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) and [file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

## Private retrieval

Only the owner or a separately authorized operator with an existing trusted SSH login and permission to run the narrow helper as `belt-debug` can fetch a file. No user SSH key, password setting, SSH daemon configuration or sudoers rule was installed for this feature. Fenix must use that authorized path. If access is absent, the owner can retrieve the selected file. Never share a root key or upload token for retrieval.

On a trusted machine, use an already pinned SSH host alias in `OWNER_SSH`. Work in a new private directory and supply the full receipt ID from the host's Debug panel. This example passes the ID over stdin and checks the actual uncompressed digest. The helper rejects arguments, non-hex IDs, paths, symlinks, wrong owners, unsafe modes and oversized or inconsistent artifacts.

```bash
set -euo pipefail
umask 077
read -r receipt
[[ "$receipt" =~ ^[0-9a-f]{64}$ ]]
out=$(mktemp -d)
printf '%s\n' "$receipt" | ssh -T -o StrictHostKeyChecking=yes -o BatchMode=yes -o PreferredAuthentications=publickey "$OWNER_SSH" \
  'sudo -n -u belt-debug /opt/belt-debug/get-receipt' > "$out/selected.ndjson.gz"
test "$(gzip -dc "$out/selected.ndjson.gz" | sha256sum | cut -d' ' -f1)" = "$receipt"
node --import tsx scripts/belt-debug-replay.ts "$out/selected.ndjson.gz"
```

## Verification and rollback

The installed receiver is a Node 22 ESM bundle of the tracked source and shared validation code. Rebuild for local comparison with the installed dependency versions.

```sh
GOMAXPROCS=1 node_modules/.bin/esbuild scripts/belt-debug-receiver.ts --bundle --platform=node --target=node22 --format=esm --outfile=node_modules/.work/receiver.mjs
sha256sum node_modules/.work/receiver.mjs /opt/belt-debug/receiver.mjs
systemctl is-active belt-debug.service belt-debug-cert.timer
tailscale funnel status
df -m /var/lib/belt-debug
```

Only use `probe.mjs` for authorized synthetic commissioning. It obtains the bearer from stdin. Modes `loopback` and `public` use certificate verification for the approved hostname, with a public relay IPv4 address for the latter. The test validates negative responses, a delayed body, a lost response and repeat receipts. Modes `id` and `check-file` verify private retrieval of the synthetic fixture. A live probe stores this one fixture and consumes rate capacity. It never reads user matches.

To suspend intake, disable only this forward first, verify that port 10000 disappeared from Funnel, then stop the two dedicated units. Keep storage and keys private for recovery. No global Funnel reset, Caddy restart or deletion is required.

```sh
sudo tailscale funnel --tcp=10000 tcp://127.0.0.1:8443 off
tailscale funnel status
sudo systemctl disable --now belt-debug-cert.timer belt-debug.service
```

Before reactivation, confirm the credentials, storage reserve and exact free listener, test the loopback service independently, and obtain any required owner approval. Do not change tailnet policy if authorization is missing. Restore only the dedicated TCP forward after negative and authenticated tests pass. Confirm the internet relay and private receipt path with synthetic data. Phone export remains available while the endpoint is down.
