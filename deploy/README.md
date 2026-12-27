# Server deployment

Both applications run as the `uk-data-atlas` system user from
`/srv/uk-data-atlas`, using Node 24 in `/opt/node24/bin`, pnpm 12.21.0,
systemd, Nginx and Certbot.

| Hostname                             | Upstream                 |
| ------------------------------------ | ------------------------ |
| ukdataatlas.com, www.ukdataatlas.com | 127.0.0.1:3000 (Next.js) |
| api.ukdataatlas.com                  | 127.0.0.1:3001 (API)     |

## Deploy a prebuilt release

Build from the intended Git revision in a Linux environment matching production.
The build produces the Next.js application, the API bundle and their compiled
data. Keep the raw inputs and intermediate data on the machine doing the build.

```sh
pnpm install --frozen-lockfile
umask 022
pnpm data:build
pnpm --dir services/api build
pnpm build
```

On the server, prepare a separate staging checkout at the same revision and
run `pnpm install --frozen-lockfile` there. From the local checkout, upload
the runtime files to staging. Select `web` or `api` when deploying a single
service. The default is `both`.

```sh
./deploy/upload-runtime.sh /path/to/built-checkout \
  operator@203.0.113.10 /srv/uk-data-atlas-staging both
```

The uploader uses your SSH agent or asks for a password through SSH if the
server allows password login. For a specific key or a custom port, set
`IdentityFile` or `Port` under an alias in `~/.ssh/config` and use the alias in
place of `operator@203.0.113.10`. Re-run the same command to resume after an
interrupted transfer.

For repeat deployments with a fresh staging checkout, you can also use
`node deploy/runtime-files.mjs both` as the file list for a manual rsync with
`--link-dest=/srv/uk-data-atlas`. This allows rsync to reuse matching files
when the live and staging directories share a filesystem.

The transfer includes the built applications and their runtime data. The
website serves its compiled public data from `public/`. Next.js starts with
`next start` and the API starts with `node services/api/dist/serve.mjs`.
Use alternate ports to smoke-test staging while production is serving.

For the Nginx export, publish the PMTiles that the website build already placed
under `public/data/boundaries/`. Run this from the staged checkout before
switching the website over. `--link-dest` reuses the staged files as hard links
when the checkout and export share a filesystem. The export keeps the previous
generation's hash URLs for clients that loaded the earlier manifest.

```sh
install -d -m 0755 /var/www/uk-data-atlas/boundaries
rsync -a --include='*/' --include='*.pmtiles' --exclude='*' \
  --link-dest="$PWD/public/data/boundaries" \
  public/data/boundaries/ /var/www/uk-data-atlas/boundaries/
```

Switch the services to the staged release after the smoke tests pass. Keep the
previous release available for rollback. For this deployment, PMTiles in
`public/data/boundaries/` provide the Nginx export and the private
`data/build/boundaries/` directory can stay on the build machine.

## Build on the server

Create the service account, clone the repository into `/srv/uk-data-atlas`,
and install Node and pnpm before installing the units. Build as an operator
with write access, not as the service user. The checkout and data release must
be readable by the service user and must not be writable by it.

```sh
useradd --system --user-group --home-dir /nonexistent --shell /usr/sbin/nologin uk-data-atlas
```

The host needs enough disk and memory for the data download and geometry
builds; these can take hours.

```sh
export PATH=/opt/node24/bin:/usr/local/bin:/usr/bin:/bin
cd /srv/uk-data-atlas
pnpm install --frozen-lockfile
umask 022
pnpm data:build
pnpm --dir services/api build
pnpm build
install -d -m 0755 /var/www/uk-data-atlas
node scripts/link-boundary-tiles.mts /var/www/uk-data-atlas
```

The data build downloads raw inputs and builds all API and website data.
Then build the API runtime and Next.js app from the same checkout.
Run these steps serially. Neither server needs to be running during the build.
The API data build checks the source release pinned by `data-release.json` and
writes generated catalogues to `data/build/artifacts/` and the terrain catalogue
payload to `data/build/atlas-build.sqlite`. API observation payloads, including shared
census tables, also live in this database. After updating the code, run
`pnpm data:build` before restarting the API to populate the observation tables
and regenerate compatibility, validation, and exports.
Keep `data/build/atlas.sqlite` and `data/build/atlas-build.sqlite` under the
repository root when deploying either server. Both read them in read-only mode.
The second file holds the build metadata and payload documents that used to be
tables in the first (see `data/build/README.md`), so deploy the two together.
`pnpm data:build` builds missing or stale dependencies, writes atlas lookups
and pages into the shared release, then writes browser data and SEO files to
`public/data/`.
Neither output directory is tracked in Git.
`pnpm build` verifies the published files in local generated data, generates map headlines and rankings,
then runs Next.js. It does not run the parity checks: a local `pnpm data:build`
skips them too, and `pnpm data:verify` (or `pnpm data:build --verify`) runs them. A nonzero
exit from any command means that step failed; stop before the next step.
The build writes an initial atlas manifest before evidence documents, then
writes the final manifest afterwards so a fresh build has the required inputs.

`pnpm data:build` builds all data, including boundaries, PMTiles and SEO.
`pnpm --dir services/api build` bundles the API server, and `pnpm build` builds
the Next.js app from generated data.
Stages whose inputs and outputs are unchanged since they last ran are skipped
(see "One data build" in `ARCHITECTURE.md`); add `--no-cache` to run them all.
Stages with their own caches still reuse unchanged results.
To inspect the complete local data build without executing commands, run:

```sh
pnpm data:build --plan
```

After a complete build, rebuild a named stage and every affected downstream
stage with `--from`. Preview the selection before running it:

```sh
pnpm data:build --from crosswalk-inventory --plan
pnpm data:build --from crosswalk-inventory
```

Stage names appear in the plan alongside their commands and dependencies.
`--from` reuses existing upstream artifacts and leaves unrelated stages out.
`--only <stage>` builds the named stage and its prerequisites, including
downloads when required. It reuses valid cached results.
If upstream inputs changed, select their stage instead, or run
`pnpm data:build` for the complete build.
Independent stages run in parallel, within the job count and memory budget
described in "One data build" in `ARCHITECTURE.md`, and a failed stage stops
the build. Individual builders retain their existing artifact reuse checks.
Use `--from` when downstream outputs also need to be refreshed.

`documents` rebuilds the evidence documents, and the downstream `atlas-release`
stage pins them in the release manifest, using
`pipeline/src/stages/build-atlas-release.ts`. `atlas-pages` compiles the website
place profiles, facts and docs catalogue.
The `datasets` stage runs after `sources` and compiles every catalogue dataset
once into `data/build/datasets/`, for both products (see `data/build/README.md`).
`atlas-sqlite` stores catalogue payloads in `data/build/atlas-base-build.sqlite`, which `assemble-atlas` carries into `data/build/atlas-build.sqlite`, for the
API catalogue compiler, atlas pages and Next.js dataset route. `api-datasets`
builds gazetteer core under `data/build/artifacts/source-data/` for named
locations and atlas pages. The data build does not need website output in
`public/data/`.

Pages and lookups are release assets under `data/build/atlas-assets/`. The
`pipeline/` workspace assembles their bytes into SQLite in the `website-lookups`
stage. Deploy `atlas-assets/` alongside SQLite for API page and lookup routes.
Next.js builds only read SQLite, so website deployment needs neither API build
output nor a running API. The data build no longer runs inside the API; the
files it leaves under `data/build/artifacts/` are pipeline outputs.

## Migrating a root install

Stop both services, create the system account as above, and copy the built tree
with `rsync -aH /root/uk-data-atlas/ /srv/uk-data-atlas/`. Preserve the existing
`/var/www/uk-data-atlas/boundaries/` archive generations. The checkout and that
export must be on the same filesystem for future hard links. Make the checkout
owned by root or a separate build account, remove service-user write access, and
ensure directories are traversable and files readable by the service user.
Rebuild or republish boundary links from the new checkout if needed. Install the
updated units below, reload systemd, and start both services. `StateDirectory=`
creates and assigns the API usage directory to the service account. Verify both
services and the public endpoints before removing the old checkout.

## systemd

The checked-in units define the deployment. Adjust paths if Node or the repository
moves. Both listeners bind to loopback. The API trusts one proxy hop (Nginx).

```sh
install -m 0644 deploy/uk-data-atlas-api.service /etc/systemd/system/
install -m 0644 deploy/uk-data-atlas-web.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now uk-data-atlas-api uk-data-atlas-web
```

Optional API settings, including `ATLAS_METRICS_TOKEN`, can be supplied through
a local systemd override. Keep secrets out of Git; metrics are disabled until
a token is configured. The units require no environment file.

The API unit writes daily usage counts, with no personal data, to
`/var/lib/uk-data-atlas/usage` (`StateDirectory=`), outside the repository and
the build caches. Read them with `pnpm --dir services/api usage:report`, run
with `ATLAS_USAGE_DIR=/var/lib/uk-data-atlas/usage`. See
`services/api/DEPLOYMENT.md#usage-counts`.

## DNS, Nginx and HTTPS

Point all three hostnames at the server (currently `128.140.0.185`); configure
AAAA only when IPv6 reaches this host. Permit TCP 22, 80 and 443 through UFW,
including the active SSH port before enabling the firewall. Keep Node ports
3000 and 3001 private. The current host also runs Fail2ban for SSH.

`nginx.conf` defines the deployment default site. It belongs in
`/etc/nginx/sites-available/default` with the standard sites-enabled symlink.
`atlas-tls.conf` belongs in `/etc/nginx/snippets/atlas-tls.conf`.
`atlas-pmtiles.conf` belongs in `/etc/nginx/snippets/atlas-pmtiles.conf`.
Install the PMTiles snippet before loading either HTTP or HTTPS server blocks.
It serves website boundary archives directly at content-hashed URLs and retains
the stable aliases for one release.
Other website requests and all API requests retain their proxy routes.

`atlas-static-data.conf` belongs in `/etc/nginx/snippets/atlas-static-data.conf`.
It serves the browser's JSON data from `/srv/uk-data-atlas/public` with the
brotli and gzip copies `pnpm build` writes beside each file, and passes files
it cannot find to Next.js. It also serves the catalogue, atlas-pages and
atlas-lookups payloads the build exports from SQLite to
`data/build/website-static/`, and the boundary scale manifests
`scripts/build-conversion-manifests.mts` precomputes. Lookups at a
content-hashed URL are sent as immutable. Catalogue requests with `?keys=` still go to
Next.js, which trims the payload. It needs the brotli static module. Adjust
its `root` paths if the checkout lives elsewhere.

```sh
apt install libnginx-mod-http-brotli-static
install -d -m 0755 /etc/nginx/snippets
install -m 0644 deploy/atlas-pmtiles.conf /etc/nginx/snippets/atlas-pmtiles.conf
install -m 0644 deploy/atlas-static-data.conf /etc/nginx/snippets/atlas-static-data.conf
```

For a new host, install Nginx and Certbot and first serve only the HTTP blocks
from `nginx.conf`: the HTTPS blocks require certificates that do not yet
exist. Create `/var/www/letsencrypt` and use the included HTTP ACME location.
Then obtain certificates:

```sh
certbot certonly --webroot -w /var/www/letsencrypt -d ukdataatlas.com -d www.ukdataatlas.com
certbot certonly --webroot -w /var/www/letsencrypt -d api.ukdataatlas.com
```

Once both certificates exist, install the complete configuration and the
renewal hook:

```sh
install -m 0644 deploy/atlas-tls.conf /etc/nginx/snippets/atlas-tls.conf
install -m 0644 deploy/nginx.conf /etc/nginx/sites-available/default
install -m 0755 deploy/reload-nginx /etc/letsencrypt/renewal-hooks/deploy/reload-nginx
nginx -t
systemctl reload nginx
systemctl enable --now certbot.timer
```

Domain HTTP requests redirect to HTTPS. Direct IP HTTP requests continue to
serve the website. Certificates and their private keys stay on the host.

The website and API hosts write proxy status, timing and byte counts to
`/var/log/nginx/atlas-web-access.log` and `/var/log/nginx/atlas-api-access.log`.
The website log adds the page path without its query. Neither records IP
addresses, and `/privacy` says so. Their virtual-host error logs are discarded
because Nginx includes the IP address and request line. Consult the website and
API journals for diagnostics.

## Updates and operation

For in-place builds, build the intended revision, then refresh the Nginx
archive links and restart the affected service:

```sh
node scripts/link-boundary-tiles.mts /var/www/uk-data-atlas
```

Nginx reads archives from `/var/www/uk-data-atlas/boundaries/`. The export uses
hard links to `data/build/boundaries/`, so archives still occupy one file's worth
of storage. Both paths must be on the same filesystem. A failed cross-filesystem
link stops the command. Adjust the export destination and snippet alias together
if this deployment uses a different serving directory. Re-run the link command
after each tile rebuild or deployment so replaced archives are republished.

`umask 022` during the build makes exported directories traversable and files
readable by Nginx workers. For older builds made with restrictive permissions:

```sh
find /var/www/uk-data-atlas/boundaries -type d -exec chmod 0755 {} +
find /var/www/uk-data-atlas/boundaries -type f -name '*.pmtiles' -exec chmod 0644 {} +
```

The link step streams each archive through SHA-256 and publishes
`/data/boundaries/<family>/<release>/<sha256>.pmtiles`. The public `tiles.json`
manifest selects these URLs. Publish archives and the manifest before restarting
the website. The private build manifest and archive filenames remain unchanged,
so existing outputs can be republished without recompiling geometry.

Hashed PMTiles responses support byte ranges and use
`Cache-Control: public, max-age=31536000, immutable`. Hashes identify the archive
bytes independently of the app version, preventing mixed generations of ranges.
Whole-file gzip is disabled. Next.js uses the same cache policy locally.
The manifest revalidates so new clients discover the current archive hashes.

Keep `/boundaries.pmtiles` aliases for the first content-hashed release. They use
`Cache-Control: public, max-age=0, must-revalidate` for existing clients. The link
step keeps two generations of hash files: the ones the new manifest lists and the
ones the manifest it replaces listed, so a tab open across a deploy still draws.
It deletes anything older. `previous-archives.json` records the previous
generation, so republishing unchanged archives does not retire it. Without that
record, every hash file already on disk counts as the previous generation once.
Preserve both files when transferring deployments. Hard links keep unchanged
generations from duplicating storage.

After deployment, inspect a hashed URL from `/data/boundaries/tiles.json`:

```sh
curl -I https://ukdataatlas.com/data/boundaries/<family>/<release>/<sha256>.pmtiles
curl -H 'Range: bytes=0-126' https://ukdataatlas.com/data/boundaries/<family>/<release>/<sha256>.pmtiles
```

Expect the immutable header and a 206 response with Content-Range. In the browser,
load a map, repeat the same range fetch, and confirm the second request adds no
Nginx access-log entry. Leave browser cache enabled during this check.

Build and restart the affected services as needed. The generated
API files are read at runtime; for a full data rebuild, stop the API first or
build in a separate staging checkout and switch it into place when complete.
The API drains active requests on SIGTERM.

```sh
systemctl restart uk-data-atlas-api uk-data-atlas-web
journalctl -u uk-data-atlas-api -u uk-data-atlas-web -f
```

Useful verification commands after deployment. The data request should
report `content-encoding: br`. `pnpm build` fails if a compressed copy does
not match its source, and `node scripts/precompress-public-data.mts --check`
repeats that check on a deployed checkout.

```sh
curl -sI -H 'Accept-Encoding: br' https://ukdataatlas.com/data/datasets/road-safety.json | grep -i content-encoding
curl -sI -H 'Accept-Encoding: br' https://ukdataatlas.com/data/atlas-lookups/area-lineage.json | grep -i content-encoding
pnpm --dir services/api smoke https://api.ukdataatlas.com
curl -f https://ukdataatlas.com/
certbot renew --dry-run
```

Do not commit downloaded source data, generated API data, logs, credentials,
certificates or swap files. The data build compiles the website docs catalogue and place artifacts.

The website serves atlas lookups and pages from `data/build/website-assets.sqlite`
and never fetches them from the API. Deploy that file with the website only: the
API does not open it, and it is not part of the data product. Include `data/build/atlas-assets/` when deploying
the API, which serves the gzip files directly. Restart
the API and website in either order. On a memory-constrained local machine,
stop the API before `pnpm data:build`.

API PMTiles and map feature downloads live in `data/build/map-resources/`.
Include this directory alongside `data/build/atlas.sqlite` in API deployments.
For an asset CDN, upload it under the `map-resources/` prefix. Website builds
hard-link `data/build/boundaries/` archives into `public/data/boundaries/` for static
serving. Those archives are themselves hard links of the API's
`data/build/map-resources/` archives, so one file serves both products. Send
both directories in one `rsync -aH` transfer, as `deploy/upload-runtime.sh both`
does, or each archive is sent and stored twice. Every website boundary release is served as PMTiles with a properties sidecar.
Before the first build, run `pnpm data:download` if the checkout lacks the complete pinned source release. Publication removes legacy public TopoJSON and
regional geometry chunks after validating the complete generation.
Both paths share one file on disk. These directories must be on the same
filesystem; the build fails rather than falling back to copying archives.
Deploy from the built checkout. When transferring a built tree, preserve hard links
with `rsync -aH` or recreate them with
`node scripts/link-boundary-tiles.mts` on the destination before starting
Next.js. Re-run that command after replacing archives independently of an app build. Source release publishing still packages only `data/source/`.

### Local SQLite cache

Deploy `data/build/atlas.sqlite`, `data/build/atlas-build.sqlite` and
`data/build/atlas-cache.sqlite` from the same build. The pipeline builds and stamps the cache. The API only reads the three
files. It checks the stamp and required dataset payloads at startup and
fails readiness if they are missing or
mismatched. It does not rebuild the cache. The website also reads dataset hashes
from the cache, and `/atlas` times out without it. None of the three holds the website's
pages and lookups, which are in `data/build/website-assets.sqlite`.

### What the servers read

The prebuilt deployment transfers about 4 GiB from `data/build/`. The transfer
list in `deploy/runtime-files.mjs` includes the shared SQLite databases and data
catalogue, the website assets database, and the files used by the API's
catalogue, map, geometry, export and evidence routes. Keep intermediates such
as `modules/`, `datasets/`, `atlas-base.sqlite`, `crosswalk-weights/`,
`weight-atoms/` and `converted-series/` on the build
machine so the next data build can reuse them.

`data/build/artifacts/atlas-release.json` pins hashes for `atlas.sqlite`,
`atlas-build.sqlite`, `atlas-assets/`, `map-resources/` and nine catalogue files
under `artifacts/`. It does not cover `atlas-cache.sqlite`,
`website-assets.sqlite`, `boundaries/` or `artifacts/geometry-store/`.
