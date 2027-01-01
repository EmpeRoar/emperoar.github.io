---
layout: post
title: "Server-to-Server Authentication with the GitHub Copilot SDK"
subtitle: "Running unattended agents and backend services on the Copilot SDK using GitHub App installation tokens—without personal tokens or a logged-in human."
# date: 2027-01-01 09:00:00 +0800  # Uncomment and move to _posts/YYYY-MM-DD-github-copilot-sdk-server-to-server-auth.md when ready to publish
categories: [Agentic Engineering]
tags: [ai, agentic-engineering, github-copilot, copilot-sdk, authentication, github-apps]
# image: /assets/images/posts/copilot-sdk-s2s-auth.svg
excerpt: "Field notes on wiring up server-to-server authentication for the GitHub Copilot SDK using GitHub App installation tokens, org-level billing, and token rotation for headless services."
---

<!--
  DRAFT NOTES / TODO BEFORE PUBLISHING:
  - [ ] Confirm target language(s) for code examples (currently TypeScript; add Python / .NET / Go if relevant)
  - [ ] Add exact SDK version tested (`@github/copilot-sdk` / CLI runtime version)
  - [ ] Drop in real error messages & debugging lessons from the actual integration
  - [ ] Preview Mermaid diagrams locally in both dark and light mode (`bundle exec jekyll serve --drafts`)
  - [ ] Move from _drafts/ to _posts/YYYY-MM-DD-github-copilot-sdk-server-to-server-auth.md
-->

When you first start building with the **GitHub Copilot SDK**, authentication feels almost invisible. On a developer workstation, the SDK happily picks up your existing CLI login session or ambient environment variables and gets out of the way.

That convenience breaks down the moment you move from a local prototype to a headless backend service—a background worker, a webhook processor, a scheduled automation, or an autonomous agent running on a server. There is no browser to complete an interactive login, and hardcoding a personal access token (PAT) tied to a human employee is a non-starter for security, offboarding, and billing.

That's where **server-to-server (S2S) authentication** comes in. These are my working notes on setting up S2S authentication with the GitHub Copilot SDK so backend workloads can authenticate cleanly as a GitHub App and bill usage directly to an organization.

## Why User Auth Doesn't Scale to Backend Agents

Before diving into the setup, it helps to separate the three main authentication shapes you run into with the Copilot SDK:

1. **Local developer auth:** Relies on an interactive CLI login or stored user credentials. Great for local tinkering; unusable for production servers.
2. **User-to-server (OAuth) auth:** Your app acts *on behalf of* a signed-in end user using their OAuth token (`gho_` / `ghu_`). Right for interactive multi-user apps where each user brings their own Copilot seat.
3. **Server-to-server (S2S) auth:** Your service authenticates *as an application installation* on an organization using a short-lived GitHub App installation access token (`ghs_`), or `GITHUB_TOKEN` inside GitHub Actions.

```mermaid
flowchart LR
    Start["Copilot SDK Workload"] --> Human{"Signed-in human user?"}
    Human -->|"Local dev"| Local["CLI Login (useLoggedInUser: true)"]
    Human -->|"Multi-user app"| OAuth["User OAuth Token (gho_ / ghu_)"]
    Human -->|"No (headless S2S)"| Actions{"GitHub Actions?"}
    Actions -->|"Yes"| GHA["GITHUB_TOKEN (copilot-requests: write)"]
    Actions -->|"No (external service)"| App["GitHub App Token (ghs_, 1 hr TTL)"]
```

For unattended backend services, S2S solves three problems at once:

- **No human in the loop:** Services run headlessly without borrowing a developer's identity or breaking when someone rotates credentials or leaves the team.
- **Short-lived credentials by default:** GitHub App installation tokens expire after **1 hour**, dramatically shrinking the blast radius compared to static PATs.
- **Organization-level governance and billing:** Model policies, spending limits, and usage attribution stay anchored to the organization where the App is installed.

> If a production daemon breaks because an engineer left the company or revoked their personal token, the authentication boundary was drawn in the wrong place.

## How the Server-to-Server Auth Flow Works

At a high level, your service exchanges its GitHub App private key for a short-lived installation token, then hands that token explicitly to the Copilot SDK:

```mermaid
sequenceDiagram
    autonumber
    participant Svc as Backend Service / Worker
    participant GH as GitHub API
    participant SDK as Copilot SDK / CLI Runtime
    participant Cop as GitHub Copilot Backend

    Svc->>Svc: Sign short-lived JWT (App ID + Private Key)
    Svc->>GH: POST /app/installations/{id}/access_tokens
    GH-->>Svc: Return installation token (ghs_..., 1 hr TTL)
    Svc->>SDK: new CopilotClient({ gitHubToken, useLoggedInUser: false })
    SDK->>Cop: Send Copilot request with ghs_ token
    Cop-->>SDK: Stream response (billed to target org)
    SDK-->>Svc: Return completion & tool calls
```

## Prerequisites & GitHub App Configuration

To authenticate outside of GitHub Actions, you need a **GitHub App** installed on the organization that will own and pay for the Copilot usage.

### 1. Create the GitHub App

In your GitHub organization (or developer settings), create a GitHub App and configure:

- **Organization permissions → Copilot Requests:** set to **Read-only** (`organization_copilot_requests: read`).
  *(This trips people up at first—"Read-only" is the permission level that authorizes making Copilot requests under the org's quota.)*
- **Private key:** Generate a `.pem` private key and store it in your secrets manager (never committed to source control).
- **App ID:** Note the App ID from the App's general settings page.

### 2. Install the App on the Target Organization

Install the GitHub App on the target GitHub organization and record the **Installation ID** (visible in the installation URL or queryable via the GitHub Apps API).

Also check the organization's Copilot policy settings to confirm:

- Org-billed CLI / automated Copilot usage is permitted under your organization's Copilot policies.
- The models your agent plans to call are allowed by the organization's model policy.

<!-- TODO: Add exact screenshots/menu paths or notes on any enterprise/org policy toggles encountered during testing. -->

## Minting an Installation Token and Passing It to the SDK

With the App installed, your backend needs to:

1. Authenticate as the GitHub App using its **App ID** and **private key** (which signs a short-lived RS256 JWT).
2. Request an **installation access token** (`ghs_...`) for the target `installationId`.
3. Pass that `ghs_...` token explicitly to `CopilotClient` with `useLoggedInUser: false`.

Here is a minimal TypeScript sketch using `@octokit/auth-app` and `@github/copilot-sdk`:

```typescript
import { createAppAuth } from "@octokit/auth-app";
import { CopilotClient } from "@github/copilot-sdk";

const auth = createAppAuth({
  appId: process.env.GITHUB_APP_ID!,
  privateKey: process.env.GITHUB_APP_PRIVATE_KEY!,
  installationId: Number(process.env.GITHUB_APP_INSTALLATION_ID!),
});

async function createServerCopilotClient(): Promise<CopilotClient> {
  // Mints a short-lived installation token (ghs_..., valid for 1 hour)
  const { token } = await auth({ type: "installation" });

  const client = new CopilotClient({
    gitHubToken: token,
    useLoggedInUser: false, // Critical: disable local CLI / ambient credential fallback
  });

  await client.start();
  return client;
}
```

### Why `useLoggedInUser: false` Matters

By default, the Copilot SDK checks a fallback chain—explicit token, environment variables (`COPILOT_GITHUB_TOKEN`, `GH_TOKEN`, `GITHUB_TOKEN`), and locally cached CLI credentials.

During local development, leaving `useLoggedInUser` enabled can hide broken server-to-server configuration: your token minting might fail or pass an empty value, yet everything appears to work on your laptop because the SDK silently falls back to your personal `copilot` / `gh` login. It only explodes once deployed to a clean container.

Setting `useLoggedInUser: false` makes auth failures loud and immediate, both locally and in production.

<!-- TODO: Add notes on passing `COPILOT_GITHUB_TOKEN` via subprocess env if running a separate runtime process, plus any SDK-specific differences we hit. -->

## Alternative: Server-to-Server Inside GitHub Actions

If your workload already runs inside a GitHub Actions workflow in an organization-owned repository, you don't necessarily need to manage a separate GitHub App private key.

With the organization policy **"Allow use of Copilot CLI billed to the organization"** enabled, you can grant the workflow's built-in `GITHUB_TOKEN` the `copilot-requests: write` permission:

{% raw %}
```yaml
permissions:
  contents: read
  copilot-requests: write

jobs:
  agent-task:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run Copilot SDK worker
        run: npm run worker
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```
{% endraw %}

This keeps CI-bound agents completely secretless—no private keys to rotate and no PATs in repository secrets.

## Gotchas & Production Considerations

Getting the first authenticated call to succeed is only half the work. Running S2S auth reliably in production means designing around a few sharp edges:

### 1. The 1-Hour Token Expiration Window

GitHub App installation tokens expire after **60 minutes**.

- For **short-lived jobs** (e.g., webhook handlers or queue workers that finish in seconds or minutes), minting a token per job—or caching it in memory and refreshing when less than 5–10 minutes remain—is usually enough.
- For **long-running daemons or persistent sessions**, a client initialized once at process startup will eventually start failing once its `ghs_` token expires. You need a token-lifecycle strategy that refreshes the token proactively and recycles or re-initializes the `CopilotClient` cleanly before expiry.

<!-- TODO: Document the exact caching/refresh wrapper and how `CopilotClient` behaves on token expiry in our actual workload. -->

### 2. Private Key Handling & Scoping

- Store the GitHub App private key in a dedicated secret store (AWS Secrets Manager, Azure Key Vault, GCP Secret Manager, etc.) rather than `.env` files on disk.
- Keep the App's permissions minimal—if an agent only needs Copilot inference and doesn't need to push code or read private repos, don't bundle extra repository permissions onto the same GitHub App.
- Never log the minted `ghs_` token in debug output or structured error telemetry.

### 3. Multi-Org Workloads

If your service handles work across multiple GitHub organizations, don't hardcode a single `installationId`. Map each incoming tenant/org to its own `installationId`, mint an org-scoped installation token on demand, and isolate clients per org so usage and policies never bleed across tenants.

### 4. Debugging Auth Failures

<!-- TODO: Fill in the concrete HTTP status codes / CLI errors we hit while testing (e.g. missing `organization_copilot_requests` permission, org policy disabled, expired `ghs_` token, wrong installation ID, PEM newline escaping in env vars). -->

Common failure modes to check first when a S2S call fails:

- **PEM formatting in environment variables:** Escaped `\n` characters in single-line env vars breaking JWT signing.
- **Missing or unapproved org permission update:** Updating a GitHub App's permissions requires the org admin to review and accept the new permission request before minted tokens carry it.
- **Org Copilot policy disabled:** The App has the right permission, but org-level Copilot settings block automated/CLI usage or the requested model.
- **Accidental local fallback hiding bugs:** Always verify with `useLoggedInUser: false` and an isolated environment (or container) without local `gh` / Copilot CLI credentials.

## Next Steps

<!-- TODO: Wrap up with what I'm building next on top of this S2S setup (e.g., token manager abstraction, agent orchestration, observability/cost tracking). -->

Now that the authentication boundary is clean—no human accounts, no static PATs, short-lived org-scoped tokens—the next step is wrapping this into a reusable token manager with automatic refresh and putting it under real agent workloads.
