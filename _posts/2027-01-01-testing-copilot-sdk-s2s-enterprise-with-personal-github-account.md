---
layout: post
title: "Testing GitHub Copilot SDK Server-to-Server Auth with a Free GitHub Enterprise Trial on Your Personal Account"
subtitle: "How to spin up a 30-day GitHub Enterprise Cloud free trial using your personal GitHub account, what you can verify at $0 for your Software Factory, and how to handle GitHub's free-trial Copilot boundary."
date: 2027-01-01 18:15:00 +0800
categories: [Agentic Engineering]
tags: [ai, agentic-engineering, github-copilot, copilot-sdk, authentication, github-enterprise, free-trial, github-apps, dotnet, software-factory]
image: /assets/images/posts/copilot-s2s-enterprise-trial-comic.jpg
excerpt: "A hands-on guide to using a 30-day GitHub Enterprise Cloud free trial from your personal GitHub account to test your Software Factory's GitHub App S2S authentication flow—including the exact trial boundaries and how to verify end-to-end at $0."
---

{% include figure.html src="/assets/images/posts/copilot-s2s-enterprise-trial-comic.jpg" alt="Archie-style two-panel comic strip titled The $0 Enterprise Trial Lab showing a developer minting a ghs_ S2S token on a 30-day free trial and meeting the Copilot Inference velvet rope guarded by a polite robot concierge" caption="Testing S2S auth in the $0 Enterprise Trial Lab: token minting works out of the box, while live Copilot inference waits behind the velvet rope." %}

In the last two posts, we covered [how GitHub Copilot SDK server-to-server (S2S) authentication works]({{ '/blog/2027/01/01/github-copilot-sdk-server-to-server-auth/' | relative_url }}) and [how to wire it into a C# .NET Software Factory running on AWS Bedrock AgentCore Runtime against Azure DevOps repositories]({{ '/blog/2027/01/01/software-factory-copilot-sdk-s2s-dotnet-agentcore/' | relative_url }}).

Now suppose you want to test and verify this setup using **only a free trial of GitHub Enterprise on your personal GitHub account**—without paying out of pocket or waiting on corporate IT to grant access to a production Enterprise org.

Here is the honest, exact breakdown of how far a **30-day GitHub Enterprise Cloud (GHEC) free trial** takes you, where GitHub draws the free-trial line for Copilot, and how to verify your Software Factory cleanly at **$0**.

## What a Free GHEC Trial Actually Gives You (and Where It Stops)

GitHub lets any personal GitHub account start a **30-day free trial of GitHub Enterprise Cloud** (no credit card required to start, up to 50 trial seats) using the **"Enterprise with personal accounts"** model—no corporate Identity Provider (IdP) or SAML setup needed.

However, there is **one critical documented limitation** you must plan around:

> According to GitHub's official GHEC trial documentation, **GitHub Copilot is not included in the standard self-serve 30-day GitHub Enterprise Cloud trial**. To test Copilot Enterprise during a GHEC trial, you must request a separate Copilot trial through GitHub Sales.

That splits what you can verify on a free trial into two clear zones:

```mermaid
flowchart TD
    PA["Personal GitHub Account"] --> Trial["30-Day GHEC Free Trial (Enterprise with Personal Accounts)"]
    Trial --> Org["Sandbox Organization inside Trial Enterprise"]
    Org --> App["GitHub App (organization_copilot_requests: read)"]

    App --> Works["Verified at $0 Self-Serve: JWT -> ghs_ Token Minting, Refresh & AWS Secrets Wiring"]
    App --> Gate{"Copilot Inference with ghs_ Token"}

    Gate -->|"Self-serve GHEC trial only"| Blocked["Blocked: Copilot excluded from unpaid GHEC trial"]
    Gate -->|"With Sales-approved Copilot Trial"| Live["Full Live S2S Copilot SDK Inference (Org-Billed)"]
```

| Verification Step | Self-Serve 30-Day GHEC Free Trial | GHEC Free Trial + Sales Copilot Trial |
|---|---|---|
| Create Enterprise account from personal GitHub login | Yes | Yes |
| Create sandbox Organization inside the Enterprise | Yes | Yes |
| Create & install GitHub App with `organization_copilot_requests: read` | Yes | Yes |
| Mint 1-hour `ghs_` installation tokens via RS256 JWT in C# | Yes | Yes |
| Test AWS Secrets Manager, token caching, and 1-hr refresh logic | Yes | Yes |
| Execute live Copilot SDK inference using the `ghs_` token | No (excluded in self-serve trial) | Yes |
| Verify org-level Copilot policies & org-billed AI Credits | No | Yes |

Understanding this boundary up front saves hours of debugging a `403` error wondering if your JWT signing code is broken when it's actually the self-serve trial license boundary.

## Step 1: Start a 30-Day GHEC Free Trial with Your Personal Account

1. Sign in to GitHub with your **personal GitHub account**.
2. Go to GitHub's Enterprise trial signup (`https://github.com/organizations/enterprise_plan` or **Enterprise → Start a free trial**).
3. Choose **"Enterprise with personal accounts"** — do **not** pick Enterprise Managed Users (EMU), which requires configuring an external IdP like Entra ID or Okta.
4. Name your trial enterprise (e.g., `emperoar-factory-trial`) and create a new **sandbox organization** inside it (e.g., `emperoar-factory-lab`).
5. **If you want full live Copilot Enterprise S2S inference during the 30 days:** immediately submit a request to GitHub Sales from the Enterprise billing/Copilot settings page asking for a **GitHub Copilot Enterprise evaluation trial** attached to your active GHEC trial account.

## Step 2: Create and Install the Software Factory GitHub App

Inside your **trial sandbox organization** (not under your personal user profile—personal profiles do not expose `organization_copilot_requests`):

1. Open **Organization Settings → Developer settings → GitHub Apps → New GitHub App**.
2. Give it a clear name such as `software-factory-s2s-trial`.
3. Set any placeholder Homepage URL and **uncheck Webhook → Active**.
4. Configure **Permissions**:
   - **Repository permissions:** leave **every single permission at No access** (proving our Azure DevOps Software Factory requires zero GitHub repo access).
   - **Organization permissions → Copilot Requests:** set to **Read-only** (`organization_copilot_requests: read`).
5. Under **Where can this GitHub App be installed?**, choose **Only on this account**.
6. Click **Create GitHub App**, copy the **App ID**, and click **Generate a private key** to download the `.pem` file.
7. Click **Install App** in the sidebar, install it onto your trial sandbox organization, and record the **Installation ID** from the browser URL (`.../settings/installations/<INSTALLATION_ID>`).

## Step 3: Verify the S2S Token Pipeline in a Clean Container

Before touching live inference—or while waiting for GitHub Sales to activate a Copilot trial on your GHEC trial—verify the **entire S2S credential exchange** inside a clean Docker container with zero cached `gh` or Copilot CLI logins:

```mermaid
sequenceDiagram
    autonumber
    participant Dev as Local Machine / CI
    participant Dock as Clean Container (No CLI Login)
    participant GH as GitHub API (GHEC Trial Org)
    participant Cop as GitHub Copilot Backend

    Dev->>Dock: docker run (App ID, Installation ID, PEM)
    Dock->>GH: POST /app/installations/{id}/access_tokens (RS256 JWT)
    GH-->>Dock: 201 Created -> ghs_ token (organization_copilot_requests: read)
    Dock->>Cop: CopilotClient(GitHubToken=ghs_, UseLoggedInUser=false)
    Note over Dock,Cop: Succeeds once Copilot trial is enabled (entitlement error on self-serve GHEC trial alone)
```

Here is a self-contained C# verification script that tests both **Phase 1 (S2S JWT → `ghs_` token minting & scope verification)** and **Phase 2 (live `CopilotClient` inference check)**:

```csharp
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;
using GitHub.Copilot.SDK;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

var appId = Environment.GetEnvironmentVariable("GITHUB_APP_ID")
    ?? throw new InvalidOperationException("Missing GITHUB_APP_ID");
var installationId = Environment.GetEnvironmentVariable("GITHUB_APP_INSTALLATION_ID")
    ?? throw new InvalidOperationException("Missing GITHUB_APP_INSTALLATION_ID");
var pemPath = Environment.GetEnvironmentVariable("GITHUB_APP_PRIVATE_KEY_PATH")
    ?? throw new InvalidOperationException("Missing GITHUB_APP_PRIVATE_KEY_PATH");

var pem = await File.ReadAllTextAsync(pemPath);

// Phase 1: Sign RS256 App JWT and mint a 1-hour ghs_ installation token
using var rsa = RSA.Create();
rsa.ImportFromPem(pem.AsSpan());
var jwt = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
{
    Issuer = appId,
    IssuedAt = DateTime.UtcNow.AddSeconds(-60),
    Expires = DateTime.UtcNow.AddMinutes(9),
    SigningCredentials = new SigningCredentials(
        new RsaSecurityKey(rsa.ExportParameters(includePrivateParameters: true)),
        SecurityAlgorithms.RsaSha256)
});

using var http = new HttpClient { BaseAddress = new Uri("https://api.github.com/") };
using var req = new HttpRequestMessage(HttpMethod.Post, $"app/installations/{installationId}/access_tokens");
req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", jwt);
req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
req.Headers.UserAgent.ParseAdd("SoftwareFactory-S2S-TrialVerifier/1.0");
req.Headers.Add("X-GitHub-Api-Version", "2022-11-28");

using var resp = await http.SendAsync(req);
var body = await resp.Content.ReadAsStringAsync();
resp.EnsureSuccessStatusCode();

using var doc = JsonDocument.Parse(body);
var ghsToken = doc.RootElement.GetProperty("token").GetString()!;
var expiresAt = doc.RootElement.GetProperty("expires_at").GetString();
var perms = doc.RootElement.GetProperty("permissions").GetRawText();

Console.WriteLine($"[PASS] Minted S2S token : {ghsToken[..4]}... (expires {expiresAt})");
Console.WriteLine($"[PASS] Granted scopes   : {perms}");

if (!perms.Contains("\"organization_copilot_requests\":\"read\"", StringComparison.Ordinal))
{
    throw new InvalidOperationException("Token is missing organization_copilot_requests:read.");
}

// Phase 2: Attempt live Copilot SDK call with UseLoggedInUser = false
// Succeeds once a Copilot Enterprise trial is active on the GHEC trial org.
try
{
    await using var client = new CopilotClient(new CopilotClientOptions
    {
        GitHubToken = ghsToken,
        UseLoggedInUser = false
    });
    await client.StartAsync();

    await using var session = await client.CreateSessionAsync(new SessionConfig
    {
        Model = "gpt-5",
        OnPermissionRequest = PermissionHandler.ApproveAll
    });

    var reply = await session.SendAndWaitAsync(new MessageOptions
    {
        Prompt = "Reply with exactly: S2S_TRIAL_VERIFIED"
    });

    Console.WriteLine($"[PASS] Live Copilot SDK : {reply?.Data?.Content?.Trim()}");
}
catch (Exception ex)
{
    Console.WriteLine($"[INFO] Phase 1 S2S token minting succeeded, but live Copilot inference failed:");
    Console.WriteLine($"       {ex.Message}");
    Console.WriteLine("       If you are on a self-serve GHEC free trial without a Sales Copilot trial,");
    Console.WriteLine("       this entitlement error is expected until Copilot is enabled on the trial org.");
}
```

Run it in a clean container so local developer credentials cannot interfere:

```bash
docker run --rm \
  -v "$(pwd)/trial-app.private-key.pem:/run/secrets/gh-app.pem:ro" \
  -e GITHUB_APP_ID="<your-app-id>" \
  -e GITHUB_APP_INSTALLATION_ID="<your-installation-id>" \
  -e GITHUB_APP_PRIVATE_KEY_PATH="/run/secrets/gh-app.pem" \
  software-factory-verifier:local
```

Even before Sales enables Copilot on the GHEC trial, **Phase 1 passing** proves your `.pem` secret handling, RS256 JWT generation, clock-skew window, installation ID, and `organization_copilot_requests: read` App configuration are all valid against live GitHub APIs.

## Step 4: Two-Layer $0 Verification While Waiting for a Copilot Trial

Because our Software Factory uses **Clean Architecture**, `IGitHubAppTokenProvider` is decoupled from `ICodingAgentRunner` and `RunSpecDrivenFactoryUseCase`. That lets you verify **both halves of the Software Factory at $0** without waiting on procurement:

1. **Verify the S2S Auth & Secret Infrastructure against your Free GHEC Trial:**
   - Upload the trial GitHub App's `AppId`, `InstallationId`, and `PrivateKeyPem` into **AWS Secrets Manager**.
   - Run `GitHubAppS2STokenProvider` inside AgentCore Runtime to confirm IAM role access to Secrets Manager, `ghs_` token minting, thread-safe caching, and proactive refresh.
2. **Verify the Spec-Driven Coding & Azure DevOps PR Loop using your Personal Account's Copilot Free / 30-Day Pro Trial:**
   - Temporarily wire a dev-only `ICopilotTokenProvider` in local testing that supplies a personal Copilot Free (or 30-day Copilot Pro free trial) token.
   - Run the full `POST /invocations` pipeline: clone another Azure DevOps project → execute the spec via `GitHub.Copilot.SDK` → run `dotnet test` → push branch and open a Pull Request in Azure DevOps.
3. **Flip to Full End-to-End S2S Inference:**
   - The moment GitHub Sales attaches a Copilot Enterprise trial to your GHEC trial (or your corporate Enterprise org is ready), switch back to `GitHubAppS2STokenProvider` with `UseLoggedInUser = false`—**zero changes to your FastEndpoints, Application workflows, or Azure DevOps adapters**.

## Step 5: Clean Up Before the 30-Day Trial Ends

Because the GHEC free trial automatically ends after 30 days (with no automatic charges if you never attached a payment method):

- Revoke and delete the trial `.pem` private key from both your machine and your dev **AWS Secrets Manager** secret.
- Uninstall the test GitHub App (`software-factory-s2s-trial`) once your corporate Enterprise App credentials are ready.
- Promote your Software Factory to production simply by replacing `AppId`, `InstallationId`, and `PrivateKeyPem` in AWS Secrets Manager.

## Key Takeaways

- A **30-day GitHub Enterprise Cloud free trial** (*"Enterprise with personal accounts"*) lets you set up an Enterprise account, sandbox org, and S2S GitHub App (`organization_copilot_requests: read`) directly from your personal GitHub login at **$0**.
- Standard self-serve GHEC free trials **exclude live Copilot inference**—you can still verify real `ghs_` token minting and scope grants immediately, and request a separate **Copilot Enterprise trial via GitHub Sales** to unlock live S2S model calls during the trial.
- Pairing your free GHEC trial (for S2S auth verification) with a personal Copilot Free / 30-day Pro trial (for verifying the Spec-Driven Azure DevOps coding loop) lets you validate the entire Software Factory end-to-end before spending a dollar.
