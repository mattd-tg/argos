# Private GCP Argos deployment

Argos runs in project `twingate-playground` (`417269620845`), in
`us-east4` / `us-east4-a`. Terraform owns the dedicated `argos-poc-network`
VPC, subnet, router/NAT, private VM, data disk, private storage, deployment
secrets, and Argos-specific Twingate resources.

## Environment

`environment.json` names everything that differs between deployments: the
deployment's name, title and private domain; the GCP project, project number,
region and zone; the Twingate network, control-plane
host, API key reference and entry group; the operator; and the GitHub
repository ID the deploy workflow runs from. Terraform, the operator scripts,
the deploy workflow and the VM all read it (the VM through the
`argos-poc-environment` metadata attribute). To move the deployment, edit that
file and `provision.env`, then provision fresh.

- `deployment.name` (`argos-poc` here, `argos` for a corp deployment) names
  every GCP and Twingate object: the VM, network, disk, buckets
  (`<project>-<name>-*`), service accounts, secrets, Workload Identity pool,
  Remote Network, Connector and CA, plus the `deployment` label and the
  operator's local state directory `~/.local/state/<name>`. Changing it on a
  running deployment replaces all of them, which the plan validator refuses.
- `deployment.title` (`Argos PoC`) is the display name of service accounts, the
  identity pool and new root CAs.
- `deployment.domain` (`argos-poc.internal`) holds the `app`, `api` and
  `gateway` hostnames, their certificates, and the root CA's name constraint.
  Release files carry `__DOMAIN__`, `__TWINGATE_NETWORK__` and
  `__TWINGATE_HOST__`, which the deploy scripts fill in.
- `team` (`Twingate` / `twingate`) is the name and slug of the Argos team
  `install` creates, with the operator as owner. Gateway enrollment admits
  everyone into it. Only `install` reads it: on a running deployment, rename
  the team in its settings instead.
- Names that exist only on the VM stay `argos-poc` in every deployment: the
  metadata attributes, `/srv/argos-poc`, `/run/argos-poc`, the systemd units,
  the Compose project and networks, and the data disk's device name.

`twingate.entryGroupSource` says who owns the entry group:

- `"terraform"`: Terraform creates the group and keeps the operator in it.
  Everyone else is added and removed in the Admin Console. Use it for a tenant
  without an identity provider.
- `"idp"`: the group is synced from the identity provider. Terraform looks it
  up by name, fails the plan unless exactly one synced group matches, and only
  grants it the Resources. Membership belongs to the IdP, so deploys no longer
  require the operator to be a member.

`twingate.adminGroup` is optional (`argos-poc-admins` here; `null` for none). A named group comes from the
same source as the entry group: Terraform creates it with the operator in it,
or looks up the synced group. It gets the same three Resources, and Argos
admits its members too. While enrollment is on, Argos team ownership follows
it on every request: members become team owners, and owners outside it drop to
contributor and keep their project grants. That includes the operator, so keep
the operator in the admin group. With `null`, every enrolled user is a
contributor with reviewer access, and owners promote others in team settings.

## Identity and private access

- Twingate tenant/control plane: `https://argospoc.us2.dev.opstg.com`.
- Native Client network: `argospoc.dev.opstg.com`.
- Operator: `mattd@twingate.com`, tenant subject `VXNlcjo0NzE4`.
- Entry group: `argos-poc-reviewers` (`twingate.entryGroup`); admin group:
  `argos-poc-admins` (`twingate.adminGroup`). Terraform creates both
  (`entryGroupSource` `"terraform"`) and keeps the operator in them; add and
  remove everyone else in the Admin Console.
- Human application: `https://app.argos-poc.internal`, Gateway-only.
- Bearer-authenticated API: `https://api.argos-poc.internal`.
- Signed screenshots:
  `https://twingate-playground-argos-poc-screenshots.storage.googleapis.com`.

The API proxy strips cookies and Gateway assertions. Only the dedicated groups
are granted the app, API, and screenshot Resources. The VM has private address
`10.87.40.10`, no public IP, and no published container ports. Its only VPC
ingress rule permits IAP SSH to the runtime service account.

The administrative API key is referenced by `provision.env` as
`op://Employee/dvoowk5su2fks5fgfdbs42mece/credential`. Inject it with `op run`;
never put its value in source, Terraform variables, VM metadata, or images.
Provisioning does not switch the laptop's native Client. Browser acceptance
requires the operator to sign in to the dedicated tenant.

A group member's first visit to the app creates their Argos account as a team
contributor. Contributors see only projects with a default access level, and
new team projects default to Reviewer. Projects created before that default
existed have none: set theirs to Reviewer in the project's settings.

## Ownership and cleanup protection

Every GCP resource that supports labels receives:

```yaml
deployment: argos-poc
keep: "true"
owner: matt-demichele
```

These are **GCP labels, not GCP tags**. The plan validator checks the labels,
including the VM's separately created boot disk. Disks, buckets, and secrets
carry the same values.

VPC networks, subnetworks, routers/NAT, firewall rules, service accounts,
attachments, and IAM bindings do not support these GCP labels. They are
Argos-named and Terraform-owned; tags are not used as a substitute. Labels are
cleanup-policy inputs, not an IAM prohibition against deletion.

Operator state is under `~/.local/state/argos-poc`, directories `0700` and
files `0600`. Bootstrap state owns only the state bucket. Main state is stored
in that bucket under `terraform/`. `terraform-outputs.json` is a protected
export of actual main outputs, including Connector credentials.

`release.json` marks the installation and records its VM and the last release
the operator deployed; CI deploys do not update it, so `update` takes the
running release from the release agent's status instead. `secret-versions.json`
records the numeric secret pins, which CI deploys never change. Do not import unrelated resources, use targeted/replacement plans, or
use an old manual inventory as proof of ownership. The plan validator rejects
deleting any disk, bucket, secret, or Twingate resource, and the wrapper has no
destroy command. Every apply lists the validated changes and waits for you to
type `apply <scope>` before it applies the saved plan.

## Storage boundary and operator access

The screenshot bucket has uniform bucket-level access, enforced public-access
prevention, versioning, seven-day soft delete, and exact application-origin
CORS. Its enabled IP filter permits only
`projects/twingate-playground/global/networks/argos-poc-network` from
`10.87.40.10/32`: no public ranges, cross-organization VPC access, or service-agent
bypass.

The signing service account has only bucket-scoped `roles/storage.objectUser`.
Its HMAC secret is created outside Terraform. The VM runtime identity can read
only the three deployment secrets; it has no bucket administration or filtering
bypass role. Signed URLs and POST policies remain bearer capabilities.

Filtered bucket metadata and IAM operations also reject the operator's laptop.
Run subsequent Terraform operations through a local IAP SSH SOCKS tunnel whose
outbound requests originate from the allowed VM:

```sh
gcloud compute ssh argos-poc --project=twingate-playground --zone=us-east4-a \
  --tunnel-through-iap --ssh-flag=-N --ssh-flag=-D \
  --ssh-flag=127.0.0.1:19080 --ssh-flag=-o \
  --ssh-flag=ExitOnForwardFailure=yes
```

In another terminal:

```sh
HTTPS_PROXY=socks5://127.0.0.1:19080 op run --env-file infra/gcp/provision.env -- \
  node infra/gcp/scripts/terraform.mjs main plan
```

The wrapper passes the proxy only to Terraform, not to its own gcloud/SSH
commands. Operator credentials stay on the laptop. Every main plan reads the
screenshot bucket's live IAM policy and the guard rejects public grants, any
runtime grant, and any storage-signer role beyond `roles/storage.objectUser`.
Installation and secret initialization also read the boundary back from the VM
with a short-lived operator token over SSH stdin, never a persisted operator
login or a runtime-admin grant. Close the operator tunnel when finished.

## Fresh provisioning

Prerequisites: the pinned Terraform 1.12.1 through mise, gcloud with operator
and application-default credentials, Node/PNPM, Docker Compose CLI, and
1Password CLI. Do not install or switch these tools implicitly.

Only for a genuinely empty, approved installation:

```sh
op run --env-file infra/gcp/provision.env -- node infra/gcp/scripts/terraform.mjs bootstrap init
op run --env-file infra/gcp/provision.env -- node infra/gcp/scripts/terraform.mjs bootstrap apply
op run --env-file infra/gcp/provision.env -- node infra/gcp/scripts/terraform.mjs main init
op run --env-file infra/gcp/provision.env -- node infra/gcp/scripts/terraform.mjs main apply -var=storage_ip_filter_enabled=false
```

The bootstrap apply turns on the GCP APIs the deployment calls and never turns
them off, so it is safe in a shared project. The first main apply creates an **empty IAM-private bucket** and private VM.
Do not create HMAC credentials, install Argos, or produce signed capabilities
yet. Wait for host initialization and the mounted data disk, start the operator
tunnel, then run the complete filtered apply:

```sh
HTTPS_PROXY=socks5://127.0.0.1:19080 op run --env-file infra/gcp/provision.env -- \
  node infra/gcp/scripts/terraform.mjs main apply
```

The wrapper refuses returning a filter-enabled installation to the unfiltered
bootstrap phase. Bucket-level permission checks use the owned bootstrap bucket;
project-level permission tests cannot see the bucket-scoped rights granted to
project Editors when a new bucket is created.

Create one HMAC key for the output storage service account and capture its
response without logging its secret. Store
`storage-hmac.private.json` in protected state with exactly `accessId`, `secret`,
and `serviceAccountEmail`. Initialization verifies the live bucket boundary
before creating fresh database, session, Connector, and TLS secret versions:

```sh
node infra/gcp/scripts/secrets.mjs initialize \
  --hmac-file "$HOME/.local/state/argos-poc/storage-hmac.private.json"
```

The private root stays on the operator machine. Trust its exact fingerprint in
the login keychain and register its public certificate with the tenant Gateway.
The root is limited to `argos-poc.internal` names and to no IP address, so
whoever trusts it trusts nothing else, even if its key leaks. The helpers refuse
a retained root without these limits. Leaves are valid for 30 days. The certificate helper renews local leaves when
fewer than seven days remain; it does not change the active TLS secret or
container mounts. Use the TLS renewal steps below to publish and activate
renewed leaves. Root replacement requires separate trust and
Gateway-registration changes.

## Images and installation

Build the production Dockerfile for linux/amd64 without SaaS build credentials.
Infrastructure image digests are pinned in images.json. Keep application image archives under protected operator state.
Deployment checks the loaded immutable image ID and platform. `--archive`
uploads the archive to the releases bucket under its sha256, and the VM
downloads it and compares checksums before loading.

    node infra/gcp/scripts/deploy.mjs install \
      --image 'sha256:<loaded-image-id>' \
      --runtime-version '<numeric-initial-runtime-version>' \
      --archive "$HOME/.local/state/argos-poc/images/argos.tar.gz"

Omit --archive when the image is already loaded on the VM. Initial installation
runs migrations, creates an administrator/team/private project, maps the
configured Twingate operator, and enables team/project enrollment. Subsequent
updates do not reconcile or reset application accounts. Manage projects and CI
tokens through the normal application UI.

Release archives and manifests go to the private
`twingate-playground-argos-poc-releases` bucket, which only the runtime service
account reads.

**Follow-up: move images to Artifact Registry.** A bucket was chosen only
because the operator's `roles/editor` can grant bucket access but not
repository access. Each deploy uploads the whole archive, where a registry
would push only changed layers. To switch, have a `gcp-playground-admins`
owner run:

    gcloud artifacts repositories add-iam-policy-binding argos-poc \
      --project=twingate-playground --location=us-east4 \
      --member=user:mattd@twingate.com --role=roles/artifactregistry.admin

then add the `argos-poc` Docker repository (immutable tags) with
`roles/artifactregistry.reader` for the runtime account, and have the manifest
name an image digest instead of an archive object.

Email is disabled and no Resend credential is installed. Application containers
use the loaded image with pull_policy: never; the VM never pulls it from a
registry.

## Updates, recovery, and TLS

Stage a protected runtime patch from the active numeric version with
`secrets.mjs stage-runtime`, then run `deploy.mjs update` with the same
image/version arguments as installation. Every staged runtime takes Argos's
entry group and admin group from Terraform's `entry_group` and `admin_group`
outputs, and an update refuses a runtime whose groups differ from them.

The VM installs the secret loader, release agent and their units from instance
metadata when its startup script runs. The agent re-runs that script within 30
seconds of a Terraform apply that changes any of them, between releases. If the
agent itself is down, run it by hand:

    gcloud compute ssh argos-poc --project=twingate-playground --zone=us-east4-a \
      --tunnel-through-iap --command 'sudo google_metadata_script_runner startup'

`deploy.mjs update` uses no SSH. It writes a release manifest to the releases
bucket and points `current.json` there at it. The `argos-poc-release-agent`
service on the VM checks that pointer every 30 seconds, applies the release,
and writes its state to `status/agent.json`, which the update polls for up to
30 minutes. The agent never retries a failed release;
`journalctl -u argos-poc-release-agent` on the VM has the details. `install`
still runs over SSH because it bootstraps the first account.

The `Argos deploy` workflow (`.github/workflows/argos-deploy.yml`)
builds the image on GitHub Actions and runs `deploy.mjs ci`, which ships it on
the secret pins the VM already runs. Run it from main of `mattd-tg/argos`:
`gh workflow run argos-deploy.yml --ref main`. It signs in through the
`argos-poc-github` Workload Identity pool, which admits only that repository's
main branch and can only read and write objects in the releases bucket. CI
skips the Twingate admission and VM checks that `update` makes, because it has
no Twingate token or project access; Terraform plans catch that drift. Rotate
secrets and TLS with `update` from the operator laptop.

To change the entry or admin group, run these back to back: between steps 1
and 3, Argos still expects the old name and rejects that group's members.

1. Change `twingate.entryGroup` or `twingate.adminGroup` in `environment.json`
   and apply Terraform.
   With `entryGroupSource` `"terraform"`, the group keeps its ID, members, and
   Resource access; with `"idp"`, Terraform grants the Resources to the newly
   named synced group instead.
2. Stage a runtime with the new name:
   `node infra/gcp/scripts/secrets.mjs stage-runtime --from-version <active>`.
3. Deploy the returned version with `deploy.mjs update`.

An update writes a new release directory, loads its pinned secrets, stops
`web` and `worker`, and writes a verified `pg_dump -Fc` archive to
`/srv/argos-poc/backups/<release-id>.dump` on the data disk. It then runs the
migrations, runs `docker compose up -d --wait`, and only then points
`/srv/argos-poc/current` at the new release. Compose recreates only the
containers whose image or configuration changed. Gateway and the two HTTPS
proxies always change, because they mount their configuration from the
release directory.

If a deployment fails, fix the cause and run the same command again: every
attempt is a new release with its own backup, and `current` still names the
last release that came up. Never reset the database to recover an application
rollout. A reboot starts whatever `current` names.

For leaf renewal under the existing root, stage a candidate without changing
active pins:

    node infra/gcp/scripts/secrets.mjs stage-tls --renew

Retries reuse the valid candidate. Pass its returned numeric version to the
next update:

    node infra/gcp/scripts/deploy.mjs update \
      --image 'sha256:<image-id>' \
      --runtime-version '<runtime-version>' \
      --tls-version '<staged-tls-version>'

The recreated Gateway and HTTPS proxies attach the new certificates. The root
stays unchanged.

After deployment, check health through the connected Argos Client:

    curl --fail --cacert "$HOME/.local/state/argos-poc/pki/root.crt" \
      https://app.argos-poc.internal/health

Use a real project's normal CI upload and browser review flow to verify worker
processing, private image access, and review persistence. Keep credentials, keys,
state, and screenshots outside the checkout; do not upload them to Argos SaaS.
