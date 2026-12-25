# OL-GA Admin Portal

Internal admin panel for the **OL-GA** event-networking platform. Operators use it to manage events, venues, members, moderation reports and privacy requests.

![React](https://img.shields.io/badge/React-19-61dafb) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6) ![Vite](https://img.shields.io/badge/Vite-8-646cff) ![Azure](https://img.shields.io/badge/Azure-Static%20Web%20Apps-0078d4)

---

## Contents

- [Environments and links](#environments-and-links)
- [Quick start](#quick-start)
- [Switching between dev and prod](#switching-between-dev-and-prod)
- [Features](#features)
- [Deployment](#deployment)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Troubleshooting](#troubleshooting)
- [Branching](#branching)

---

## Environments and links

| Environment | Admin panel (deployed) | Olga.Core API | Swagger |
|---|---|---|---|
| **Dev** | _Not deployed yet_ | `https://ca-olga-core-api-dev.agreeableocean-8bb4ca77.malaysiawest.azurecontainerapps.io` | [Open](https://ca-olga-core-api-dev.agreeableocean-8bb4ca77.malaysiawest.azurecontainerapps.io/swagger/index.html) |
| **Prod** | _Not deployed yet_ | `https://ca-olga-core-api-prod.blueground-4e984cd4.malaysiawest.azurecontainerapps.io` | [Open](https://ca-olga-core-api-prod.blueground-4e984cd4.malaysiawest.azurecontainerapps.io/swagger/index.html) |

> The admin panel's hosting is provisioned by `Olga.Infrastructure` as `stapp-olga-admin-<suffix>`. Add each Terraform `admin_static_web_app_url` output to the table above.

The API URLs live in one place: [`environments.json`](environments.json). Local runs and deploys both read it.

---

## Quick start

**Prerequisites:** Node.js 22.13+ (22.x), 24.x, or 26+ and Git. You don't need a local backend.

```bash
git clone https://github.com/olga-technologies-Sdn-Bhd/olga-admin-portal.git
cd olga-admin-portal
git checkout develop
npm install
npm run dev
```

Open **http://localhost:5173** and sign in with username **`olgaadmin`**. Ask the team for the password; it isn't stored in this repo.

> **Theme:** dark by default. Switch with the ☀/☾ button in the sidebar or on the login page.

---

## Switching between dev and prod

Pick the API with the npm script you start. You don't need to edit any files.

| Command | Talks to | Sidebar badge |
|---|---|---|
| `npm run dev` | **Dev** Olga.Core | `Local → Dev` |
| `npm run dev:prod` | **Prod** Olga.Core | `Local → Prod` + red warning banner |
| `npm run dev:local` | Your own Olga.Core (`CORE_API_PROXY_TARGET`, default `http://localhost:5000`) | `Local` |

To switch, stop the server (`Ctrl+C`) and start it with the other command. Check where you are with the sidebar badge or **Settings → Core API URL**.

> ⚠️ **`dev:prod` uses live production data.** Anything you create, edit or suspend there affects real users. Use it for checks and real admin tasks only, never for testing.

<details>
<summary>How it works</summary>

The browser always calls same-origin paths (`/v1`, `/ready`, `/health`). The Vite dev server proxies them to the API picked by `--mode` (`dev` or `prod`) from `environments.json`. Because of this, Olga.Core needs no CORS setup for local runs. With `dev:local`, set `CORE_API_PROXY_TARGET` in a gitignored `.env.local` (see `.env.example`).

</details>

---

## Features

| Screen | What you can do |
|---|---|
| **Dashboard** | Platform totals and upcoming events |
| **Events** | Create, edit, cancel and suspend events; add a venue inline |
| **Venues** | Manage venues |
| **Members** | Search, filter, paginate; suspend or reinstate members |
| **Moderation** | Review, action or dismiss member reports |
| **Privacy requests** | Track export and delete requests against their due dates |
| **Settings** | Environment, API target, API readiness, signed-in user and app version |

The panel also includes:
- a login page
- dark and light themes
- per-environment runtime config
- code-split routes, an error boundary, toasts and confirm dialogs
- request timeouts
- security headers (CSP, HSTS, framing)
- Automatic dev deployments and manual production releases

**Stack:** React 19 · TypeScript (strict) · Vite · React Router · TanStack Query · MSAL (Entra ID) · Vitest · ESLint

---

## Deployment

**One build, deployed to every environment.** Only `config.json`, which the browser loads at startup, differs per environment.

| Branch | GitHub Environment | Deploys to |
|---|---|---|
| `develop` | `dev` | Dev admin panel → dev Olga.Core |
| `main` | `prd` | Prod admin panel → prod Olga.Core |

Pushes and merges to `develop` automatically deploy to `dev`. You can also run `build-test-deploy` manually for `dev` or `prd`. Production requires a manual run from `main`. After the checks pass, `scripts/write-config.mjs` writes the environment-specific `config.json` and security headers before the build artifact is uploaded to Azure Static Web Apps.

### Login modes

| `auth.mode` | How it works | Allowed in |
|---|---|---|
| `none` | No login | local, dev |
| `basic` | One fixed username/password. `config.json` holds only its SHA-256 hash | local, dev |
| `entra` | Microsoft Entra ID sign-in; Core resolves role and company access server-side | everywhere (**required** in production) |

> Hosted dev and production deployments both require Entra and the matching environment variables below. Local mock mode can be used without an Entra registration.

To change the basic-mode password, put the new hash in `auth.passwordSha256`:

```bash
node -e "console.log(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" "<new-password>"
```

### One-time setup per environment

1. **Azure:** enable the admin Static Web App in `Olga.Infrastructure` and copy its deployment token.
2. **Entra ID:** register the admin SPA:
   - Redirect URI: `https://<swa-host>`
   - App roles: `Olga.PlatformAdmin` and `Olga.CommunityAdmin`, assigned as appropriate
   - Delegated Olga.Core scope
3. **GitHub → Settings → Environments** (`dev`, `prd`):

   For `prd`, require reviewers and restrict deployment branches to `main`. The workflow also rejects any manual production deployment not dispatched from `main`.

   | Kind | Name | Value |
   |---|---|---|
   | Secret | `AZURE_STATIC_WEB_APPS_API_TOKEN` | Required SWA deployment token |
   | Variable | `ADMIN_API_BASE_URL` | Core API URL from the table above (optional; defaults to `environments.json`) |
   | Variable | `ADMIN_AUTH_AUTHORITY` | `https://login.microsoftonline.com/<tenant-id>` for the deployment environment |
   | Variable | `ADMIN_AUTH_CLIENT_ID` | Admin SPA client ID for the deployment environment |
   | Variable | `ADMIN_AUTH_API_SCOPES` | `api://<api-client-id>/access_as_user` for the deployment environment |

4. **Olga.Core:**
   - allow CORS from the admin panel's origin
   - return an `etag` on mutable admin resources and require that value in `If-Match` for updates
   - protect only `/v1/admin/*` and `/v1/platform-admin/*`; keep existing mobile authentication behavior unchanged

---

### Admin provisioning

Platform admins can create an active community under **OL-GA platform → Communities**. Choose its stable community ID, display name, and default locale. After creation, an authorized provisioner can assign the first community admin through **Manage admins**.

With admin provisioning enabled in Core, **Manage admins** is available to `Olga.PlatformAdmin` across all active communities. A community admin with `Olga.AdminProvisioner` can manage grants for the communities they already administer. Targets must already have a direct `Olga.CommunityAdmin` assignment in the same environment's Entra API app. Core records each newly added grant in the company audit log.

For `sreedharan@ol-ga.com`, run `./scripts/assign-admin-provisioner.ps1 -Environment dev` or use `prd` for production. For a new database, the database project's Full Setup includes an optional bootstrap. Run `SET olga.bootstrap_sreedharan_admin = 'on';` in the same database session before Full Setup to opt in. On an existing database with the admin tables, use `scripts/grant-community-admin-all.sql` to add access to all currently active companies. Rerun the SQL after adding companies if they should also be assigned to this account.

Enable `AdminProvisioning__Enabled=true` on Core only after the database schema and the environment's managed identity are ready. The identity needs administrator consent for the Microsoft Graph application permissions `User.Read.All` and `Application.Read.All`. Configure `AdminProvisioning__ManagedIdentityClientId` and the following environment values on Core.

| Core setting | Dev | Production |
|---|---|---|
| `AdminProvisioning__TenantId` | `9972baa6-9591-43d7-8b13-59da8e6f1a72` | `9972baa6-9591-43d7-8b13-59da8e6f1a72` |
| `AdminProvisioning__ServicePrincipalId` | `1d1a94ae-89d5-4699-b204-560b69275bca` | `7c997552-4339-42ee-a86f-9168a45ae356` |
| `AdminProvisioning__CommunityAdminRoleId` | `d80edaf2-6830-6d10-f51a-4d6b59a56566` | `f4892cfa-b4f2-e233-c208-c4c280f45255` |

After assignment and deployment, sign out and sign back in to refresh the role in the access token.

### Invite and grant access

Platform Administrators can enter an email and select a company in **Manage admins**, then confirm **Invite and grant access**. Core reuses a matching Entra account or sends a guest invitation, ensures a direct `Olga.CommunityAdmin` assignment for that environment's API, and saves the community grant. New guests must accept the invitation before signing in. Entra records the invitation and role assignment in its directory audit log, and Core records newly added community grants in the company audit log. If an operation fails, retry with the same email and company to continue after any Entra changes that already succeeded.

Deploy Core and the portal first. Keep `AdminProvisioning__Enabled=true` and set `AdminProvisioning__InviteAndGrantEnabled=true` in each Core environment where the action should be available. Core exposes it to Platform Administrators in the configured tenant when running in `Development` or `Production`. Set `AdminProvisioning__InviteRedirectUrl` to the matching portal URL.

| Environment | Invitation redirect URL |
|---|---|
| Dev | `https://nice-smoke-058d45700.1.azurestaticapps.net/` |
| Production | `https://proud-pond-01e94fa00.3.azurestaticapps.net/` |

The environment's Core identity also needs Microsoft Graph application permissions `User.Invite.All` and `AppRoleAssignment.ReadWrite.All`. The latter allows changes to app role assignments across the shared OL-GA workforce tenant. The feature flag controls the portal and API action, while Entra controls the identity's tenant-wide Graph permissions. For ongoing use, prefer delegated role assignment scoped to the relevant enterprise app. [Microsoft Graph permissions](https://learn.microsoft.com/en-us/graph/permissions-reference#approleassignmentreadwriteall) · [Entra app-scoped delegation](https://learn.microsoft.com/en-us/entra/identity/role-based-access-control/custom-enterprise-apps)

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Local panel against the **dev** API |
| `npm run dev:prod` | Local panel against the **prod** API |
| `npm run dev:local` | Local panel against your own Olga.Core |
| `npm run build` | Type-check and build into `dist/` |
| `npm run lint` | ESLint, where any warning fails |
| `npm run typecheck` | TypeScript only |
| `npm test` | Run the tests once |
| `npm run test:watch` | Run the tests in watch mode |
| `npm run preview` | Serve the production build |

The `build-test-deploy` workflow runs linting, type checking, tests, and a build when manually triggered.

---

## Project structure

```
├── .github/workflows/         # build-test-deploy.yml
├── environments.json          # dev + prod Olga.Core URLs (single source of truth)
├── public/config.json         # runtime config for local runs (replaced on deploy)
├── scripts/write-config.mjs   # writes config.json + security headers for an environment
├── staticwebapp.config.json   # SPA fallback, caching, security headers
└── src/
    ├── api/                   # fetch client, admin API, types, mocks
    ├── auth/                  # login page, basic auth, MSAL / Entra
    ├── components/            # layout, UI primitives, toasts, dialogs
    ├── pages/                 # one file per screen
    ├── config.ts              # runtime config loader + validation
    └── main.tsx               # bootstrap: config → auth → app
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Olga Admin couldn't start" | `config.json` is invalid; the message lists what's wrong |
| Settings shows **Unreachable** | The API is down, or you started the wrong script. Check **Settings → Core API URL** |
| Changes went to the wrong environment | Check the sidebar badge. `npm run dev` = dev, `npm run dev:prod` = prod |
| "Too many failed attempts" | Wait 30 seconds or close the tab |
| "Access denied" after Entra sign-in | Check the Entra admin app role and the active database principal/community assignment |
| Port 5173 in use | `npm run dev -- --port 5174` |

---

## Branching

- **`main`** is production. It changes only through PRs from `develop`.
- **`develop`** is the integration branch for automatic dev deployments.
- Branch features off `develop` as `feature/<name>` and open PRs back into `develop`.

Member authentication is separate from this portal: Core/NLP mobile routes use revocable member sessions; this portal continues using its workforce Entra API token and admin policies. Deploy database migration `024_member_sessions.sql` before the matching backend release. Admin database writes now attribute `updated_by` to the resolved admin principal. See `Olga.Infrastructure/docs/CORE_CHAT_INFRASTRUCTURE.md` for release ordering.

## Operational screens

Live sessions refresh every 15 seconds. Dashboard and moderation queries refresh every 30 seconds while their screens are active; personal-data queues already poll at 30 seconds. Time-based indicators update every 30 seconds and when the browser tab becomes visible. Manual refresh remains available for live sessions.

Moderation uses **Record completed action** to document enforcement already performed and close a case. This does not suspend a profile. Use **Review / suspend profile** first when enforcement is needed; profile access and changes remain permission-controlled.

Conflict recovery keeps the editor open with its unsaved draft. Load the latest record, choose a value for overlapping edits, and review the recovered form before saving. Non-overlapping server updates are preserved. Recovery never saves automatically and still sends the latest reviewed ETag. Operational reasons are retained when retrying stale workflow actions. Company refers to the organization workspace; Platform refers to global administration. API community identifiers and role names remain unchanged.
