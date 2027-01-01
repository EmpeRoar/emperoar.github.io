---
layout: post
title: "Tutorial: Implementing GitHub Copilot SDK Server-to-Server Auth for a .NET API in Azure DevOps Deployed to AWS AgentCore Runtime"
subtitle: "A step-by-step hands-on guide to building a .NET API in Azure DevOps Repos, running it locally and in clean ARM64 containers, deploying to Amazon Bedrock AgentCore Runtime, and handling both a 30-day personal GitHub Enterprise trial and a corporate Enterprise organization."
date: 2027-01-01 20:30:00 +0800
categories: [Agentic Engineering]
tags: [ai, agentic-engineering, github-copilot, copilot-sdk, authentication, dotnet, azure-devops, aws-agentcore, github-enterprise, tutorial]
image: /assets/images/posts/copilot-s2s-dotnet-agentcore-tutorial-comic.jpg
excerpt: "A complete, step-by-step tutorial on wiring GitHub Copilot SDK server-to-server (S2S) authentication into a .NET Web API stored in Azure DevOps Repos—covering local execution, AWS Bedrock AgentCore Runtime deployment, 30-day personal GitHub Enterprise trials, and corporate Enterprise organizations."
---

{% include figure.html src="/assets/images/posts/copilot-s2s-dotnet-agentcore-tutorial-comic.jpg" alt="Archie-style two-panel comic strip titled Three Clouds, One S2S Token showing a developer testing a clean ARM64 .NET 9 API container from Azure Repos with a ghs_ token and UseLoggedInUser set to false, then deploying to AWS AgentCore Runtime while a retro robot swaps a Secrets Manager cartridge from 30-Day Trial to Corp Enterprise" caption="Three clouds, one S2S token: verify the clean ARM64 .NET 9 container locally with zero GitHub repo scopes, then promote from a 30-day personal trial to a corporate Enterprise org by swapping the Secrets Manager ARN." %}

In earlier posts, I broke down [how GitHub Copilot SDK server-to-server (S2S) authentication works]({{ '/blog/2027/01/01/github-copilot-sdk-server-to-server-auth/' | relative_url }}), [how to structure a .NET Software Factory on AWS Bedrock AgentCore Runtime]({{ '/blog/2027/01/01/software-factory-copilot-sdk-s2s-dotnet-agentcore/' | relative_url }}), and [what happens when you test against a free 30-day GitHub Enterprise trial]({{ '/blog/2027/01/01/testing-copilot-sdk-s2s-enterprise-with-personal-github-account/' | relative_url }}).

This post brings everything together into one **end-to-end, copy-and-run tutorial**. By the end, you will have:

1. A **.NET 9 Web API** stored in **Azure DevOps Repos** that authenticates to the **GitHub Copilot SDK** headlessly using short-lived **GitHub App installation tokens (`ghs_`)**.
2. A working **local deployment workflow**—both directly via `dotnet run` and inside a clean `linux/arm64` Docker container with zero cached developer logins.
3. A production-ready **AWS Bedrock AgentCore Runtime** deployment pipeline (manual AWS CLI + automated **Azure Pipelines** pushing ARM64 containers to Amazon ECR and reading secrets from **AWS Secrets Manager**).
4. A clear playbook for running the exact same codebase against **both** a **30-day GitHub Enterprise Cloud (GHEC) free trial on a personal GitHub account** and a **production corporate GitHub Enterprise organization** (including Enterprise Managed Users / EMU).

## Architecture Overview: Three Platforms, Zero Crossed Wires

A question that comes up immediately when your source code lives in **Azure DevOps Repos** is: *"Do we have to move our code to GitHub to use GitHub Copilot SDK server-to-server authentication?"*

**No.** Your GitHub App needs **zero repository permissions**. GitHub acts strictly as the **organization-billed Copilot inference plane**, Azure DevOps owns **source control and CI/CD**, and AWS Bedrock AgentCore Runtime owns **serverless agent hosting and secret access**.

```mermaid
flowchart LR
    subgraph Dev["Local Development"]
        LocalHost["dotnet run (127.0.0.1:8080)"]
        LocalDocker["Clean ARM64 Docker Container"]
        UserSecrets["dotnet user-secrets / Mounted PEM"]
        UserSecrets --> LocalHost
        UserSecrets --> LocalDocker
    end

    subgraph ADO["Azure DevOps Repos & Pipelines"]
        Repo["Azure DevOps Git Repo (.NET 9 API)"]
        Pipe["Azure Pipeline (Build ARM64 Image)"]
        Repo --> Pipe
    end

    subgraph AWS["AWS Account"]
        ECR["Amazon ECR (linux/arm64)"]
        SM["AWS Secrets Manager (App ID, Install ID, PEM)"]
        subgraph AC["Amazon Bedrock AgentCore Runtime"]
            API[".NET API (:8080 /ping & /invocations)"]
            SDK["GitHub.Copilot.SDK (UseLoggedInUser = false)"]
            API --> SDK
        end
        Pipe -->|"Push ARM64 Image"| ECR
        ECR -->|"Deploy Runtime"| AC
        SM -->|"IAM Execution Role"| API
    end

    subgraph GH["GitHub Enterprise (Personal 30-Day Trial OR Corporate Org)"]
        AppAPI["GitHub REST API (RS256 JWT -> 1-hr ghs_ Token)"]
        Copilot["GitHub Copilot Backend (Org-Billed)"]
    end

    LocalDocker -->|"RS256 JWT"| AppAPI
    API -->|"RS256 JWT"| AppAPI
    AppAPI -->|"ghs_ (organization_copilot_requests: read)"| API
    SDK -->|"CopilotClient (ghs_)"| Copilot
```

### Prerequisites

Before starting, make sure you have:

- **.NET 9 SDK** (`dotnet --version`)
- **Docker with Buildx** enabled for `linux/arm64` cross-compilation (`docker buildx version`)
- **AWS CLI v2** (`aws --version`) configured with permissions for ECR, IAM, Secrets Manager, CloudWatch Logs, and Bedrock AgentCore
- An **Azure DevOps** organization and project with **Azure Repos** enabled
- Either a **personal GitHub account** (for the 30-day GHEC free trial track) or access to a **corporate GitHub Enterprise organization**

---

## Step 1: Configure the GitHub App (30-Day Personal Trial vs. Corporate Enterprise)

The .NET code you write in this tutorial is **100% identical** whether you target a personal 30-day Enterprise trial or a corporate Enterprise organization. What differs is **how the GitHub organization is set up, how policies are approved, and what works out of the box**.

```mermaid
flowchart TD
    Start["Choose Your GitHub Environment"] --> Split{"Environment Type?"}

    Split -->|"Personal Account (30-Day Free Trial)"| Trial["Start GHEC Trial: Enterprise with Personal Accounts"]
    Trial --> TrialOrg["Create Sandbox Org + GitHub App (organization_copilot_requests: read)"]
    TrialOrg --> TrialGate{"Sales Copilot Enterprise Trial Attached?"}
    TrialGate -->|"No (Self-Serve GHEC Trial Only)"| SelfServe["S2S JWT -> ghs_ Minting WORKS; Live S2S Inference Blocked (Use LocalDeveloper Mode or Request Sales Trial)"]
    TrialGate -->|"Yes"| TrialLive["Full Live S2S Copilot Inference Works"]

    Split -->|"Corporate GitHub Enterprise Org"| Corp["Confirm Enterprise AI Controls & Org Copilot Policy"]
    Corp --> CorpApp["Create Org-Owned GitHub App (No Repo Scopes; Copilot Requests: Read-only)"]
    CorpApp --> CorpApprove["Org Owner Approves Installation & Permission Grant"]
    CorpApprove --> CorpLive["Full Live S2S Copilot Inference (Org-Billed & Audited)"]

    SelfServe -.->|"Promote: Swap AppId, InstallationId, PEM in Secrets Manager"| CorpLive
    TrialLive -.->|"Promote: Swap AppId, InstallationId, PEM in Secrets Manager"| CorpLive
```

### Side-by-Side Comparison: Personal 30-Day Trial vs. Corporate Enterprise

| Aspect | 30-Day GHEC Trial on Personal Account | Corporate GitHub Enterprise Organization |
|---|---|---|
| **Enterprise Identity Mode** | **"Enterprise with personal accounts"** (no IdP required) | Standard GHEC or **Enterprise Managed Users (EMU)** backed by Entra ID / Okta |
| **Where to Create the GitHub App** | Inside a **sandbox organization** created under your trial Enterprise (never under your personal user profile) | Inside the target **corporate organization** (create separate apps for `nonprod` and `prod`) |
| **Required GitHub App Permission** | Organization → **Copilot Requests: Read-only** (`organization_copilot_requests: read`); **0 repository permissions** | Same: Organization → **Copilot Requests: Read-only** (`organization_copilot_requests: read`); **0 repository permissions** |
| **S2S JWT → `ghs_` Token Minting** | Works immediately at \$0 | Works immediately after org admin installs & approves the app |
| **Live S2S Copilot SDK Inference** | **Not included in self-serve GHEC free trials.** Requires requesting a Copilot Enterprise trial from GitHub Sales—otherwise returns an entitlement error | Works out of the box once Enterprise AI Controls & org policies allow org-billed Copilot CLI/SDK requests |
| **Billing & Model Governance** | Trial sandbox (once Sales enables Copilot trial); auto-expires at day 30 with no auto-charge if no card is attached | Billed directly to the corporate org's Copilot plan / AI Credits; strictly governed by Enterprise model allowlists & spending caps |
| **Code Changes Needed on Cutover** | None | None — swap `AppId`, `InstallationId`, and `PrivateKeyPem` in AWS Secrets Manager |

### Track A: Setting Up a 30-Day Enterprise Trial on Your Personal GitHub Account

If you want to prototype and verify S2S authentication without waiting on corporate procurement:

1. Sign in with your **personal GitHub account** and start a **30-day GitHub Enterprise Cloud free trial** (`https://github.com/organizations/enterprise_plan`).
2. Select **"Enterprise with personal accounts"**. Do **not** select Enterprise Managed Users (EMU), because EMU requires integrating an external corporate IdP (Entra ID / Okta).
3. Name your trial Enterprise (e.g., `my-agentcore-trial`) and create a **sandbox organization** inside it (e.g., `my-agentcore-lab`).
4. **Important — handling the self-serve trial Copilot boundary:** GitHub's standard self-serve 30-day GHEC trial does **not** activate live Copilot Enterprise inference. You have two clean ways to handle this:
   - **Option 1 (True live S2S during the 30 days):** From your trial Enterprise billing/Copilot settings, submit a request to **GitHub Sales** to attach a **Copilot Enterprise evaluation trial** to your active GHEC trial.
   - **Option 2 (Zero-wait \$0 verification while waiting on Sales or Corporate IT):** Verify the entire S2S pipeline (`RS256 JWT → POST /app/installations/{id}/access_tokens → ghs_` token with `organization_copilot_requests: read`, secret retrieval, caching, and AgentCore deployment) against your free trial org, and use a **development-only fallback mode** (`CopilotAuth:Mode = "LocalDeveloper"`) locally with your personal Copilot Free / 30-day Pro trial to exercise live model prompts until your S2S entitlement is active. We build this toggle cleanly into the .NET API in Step 3.
5. Inside your **sandbox organization**, navigate to **Settings → Developer settings → GitHub Apps → New GitHub App**:
   - **GitHub App name:** `copilot-agentcore-s2s-trial`
   - **Homepage URL:** Any placeholder URL (e.g., `https://dev.azure.com/your-org`)
   - **Webhook:** Uncheck **Active**
   - **Repository permissions:** Leave **all** permissions set to **No access**
   - **Organization permissions → Copilot Requests:** Set to **Read-only**
   - **Where can this GitHub App be installed?:** **Only on this account**
6. Click **Create GitHub App**, record the **App ID**, and click **Generate a private key** to download the `.pem` file.
7. Click **Install App** in the left navigation, install it on your trial sandbox organization, and copy the **Installation ID** from the URL (`.../settings/installations/<INSTALLATION_ID>`).

### Track B: Setting Up an Actual Corporate GitHub Enterprise Organization

When moving to—or starting directly in—a real corporate GitHub Enterprise environment, coordinate four items with your Enterprise and Organization admins:

1. **Create separate GitHub Apps per environment:** Register distinct apps (for example, `copilot-agentcore-api-nonprod` and `copilot-agentcore-api-prod`) inside the respective corporate organizations so non-production testing never shares a private key or spending pool with production.
2. **Keep permissions strictly minimal:** Request **only** `Organization → Copilot Requests: Read-only` and **zero repository permissions**. Because your repositories live in Azure DevOps, security review goes much faster when your App literally cannot read or write any GitHub repository.
3. **Verify Enterprise AI Controls and EMU rules:**
   - Have an Enterprise Admin verify under **Enterprise → AI Controls / Copilot Policies** that programmatic/CLI Copilot usage billed to the organization is **Enabled** (or delegated via *"Let organizations decide"*), and confirm which foundation models are allowed by policy.
   - If your company uses **Enterprise Managed Users (EMU)**, human developer accounts are provisioned by Entra ID/Okta and tightly scoped. That actually makes GitHub App S2S authentication the **ideal** pattern—your AWS container never needs a synthetic EMU user account, SAML session, or human Copilot seat.
4. **Complete permission approval & key rotation hygiene:**
   - Whenever an App's permissions are created or modified, an Organization Owner must accept the permission prompt before newly minted `ghs_` tokens include `organization_copilot_requests: read`.
   - Upload the downloaded `.pem` directly into **AWS Secrets Manager** (never into Azure DevOps Repos or plain pipeline variables) and set a calendar reminder or rotation policy to generate a second GitHub App key, swap it in Secrets Manager, and revoke the old key with zero downtime.

---

## Step 2: Create the .NET 9 API in Azure DevOps Repos

Create a new repository named `copilot-agent-api` in your Azure DevOps project, clone it locally, and scaffold a minimal .NET 9 Web API.

```bash
git clone https://dev.azure.com/<your-ado-org>/<your-ado-project>/_git/copilot-agent-api
cd copilot-agent-api

dotnet new web -n CopilotAgentApi -o src/CopilotAgentApi -f net9.0
dotnet new sln -n CopilotAgentApi
dotnet sln add src/CopilotAgentApi/CopilotAgentApi.csproj

cd src/CopilotAgentApi
dotnet add package GitHub.Copilot.SDK
dotnet add package Microsoft.IdentityModel.JsonWebTokens
dotnet add package AWSSDK.SecretsManager
dotnet add package AWSSDK.Extensions.NETCore.Setup
```

Immediately add a strict `.gitignore` at the repository root so no `.pem` private keys or local secret files can ever be pushed to Azure DevOps Repos:

```gitignore
bin/
obj/
*.pem
*.key
.env
.env.*
appsettings.Local.json
```

Target repository layout:

```text
copilot-agent-api/
├── .gitignore
├── CopilotAgentApi.sln
├── Dockerfile
├── azure-pipelines.yml
└── src/
    └── CopilotAgentApi/
        ├── Program.cs
        ├── appsettings.json
        ├── appsettings.Development.json
        ├── Auth/
        │   ├── CopilotAuthOptions.cs
        │   ├── IGitHubAppCredentialProvider.cs
        │   ├── LocalGitHubAppCredentialProvider.cs
        │   ├── AwsSecretsManagerCredentialProvider.cs
        │   └── GitHubAppS2STokenProvider.cs
        └── Services/
            ├── ActivityTracker.cs
            └── CopilotAgentService.cs
```

---

## Step 3: Implement S2S Authentication & AgentCore HTTP Endpoints

Let's look at the exact runtime token flow our .NET API will execute in both local development and AWS AgentCore Runtime:

```mermaid
sequenceDiagram
    autonumber
    participant Client as Caller (curl / InvokeAgentRuntime)
    participant API as .NET API (:8080)
    participant Creds as IGitHubAppCredentialProvider
    participant Tok as GitHubAppS2STokenProvider
    participant GH as GitHub REST API
    participant SDK as CopilotClient (UseLoggedInUser=false)

    Client->>API: POST /invocations {"prompt": "..."}
    API->>Tok: GetInstallationTokenAsync()
    alt Cached ghs_ has > 10 min remaining
        Tok-->>API: Return cached ghs_ token
    else Cache empty or near expiry
        Tok->>Creds: GetCredentialsAsync() (Local PEM or AWS Secrets Manager)
        Creds-->>Tok: AppId, InstallationId, PrivateKeyPem
        Tok->>Tok: Sign 9-min RS256 JWT (iat = now - 60s)
        Tok->>GH: POST /app/installations/{id}/access_tokens
        GH-->>Tok: 201 Created (ghs_..., expires_at, permissions)
        Tok->>Tok: Verify organization_copilot_requests: read & cache
        Tok-->>API: Return fresh ghs_ token
    end
    API->>SDK: new CopilotClient(GitHubToken=ghs_, UseLoggedInUser=false)
    SDK-->>API: Model response
    API-->>Client: 200 OK JSON response
```

### 3.1 Configuration & Pluggable Credential Providers

Create `src/CopilotAgentApi/Auth/CopilotAuthOptions.cs`:

```csharp
namespace CopilotAgentApi.Auth;

public sealed class CopilotAuthOptions
{
    public const string SectionName = "CopilotAuth";

    /// <summary>
    /// "GitHubAppS2S" (default for AgentCore & S2S testing) or
    /// "LocalDeveloper" (opt-in local dev fallback when testing on a self-serve 30-day GHEC trial without a Sales Copilot trial).
    /// </summary>
    public string Mode { get; set; } = "GitHubAppS2S";

    /// <summary>
    /// "Local" (reads AppId/InstallationId/PEM from configuration or mounted file) or
    /// "AwsSecretsManager" (reads JSON secret via AgentCore IAM Execution Role).
    /// </summary>
    public string CredentialSource { get; set; } = "Local";

    public string DefaultModel { get; set; } = "gpt-5";

    // Used when CredentialSource == "Local"
    public string? AppId { get; set; }
    public string? InstallationId { get; set; }
    public string? PrivateKeyPath { get; set; }
    public string? PrivateKeyPem { get; set; }

    // Used when CredentialSource == "AwsSecretsManager"
    public string? SecretId { get; set; }
}
```

Create `src/CopilotAgentApi/Auth/IGitHubAppCredentialProvider.cs`:

```csharp
namespace CopilotAgentApi.Auth;

public sealed record GitHubAppCredentials(
    string AppId,
    string InstallationId,
    string PrivateKeyPem);

public interface IGitHubAppCredentialProvider
{
    Task<GitHubAppCredentials> GetCredentialsAsync(CancellationToken ct);
}
```

Create `src/CopilotAgentApi/Auth/LocalGitHubAppCredentialProvider.cs` for local `dotnet run` and local Docker container testing:

```csharp
using Microsoft.Extensions.Options;

namespace CopilotAgentApi.Auth;

public sealed class LocalGitHubAppCredentialProvider(
    IOptions<CopilotAuthOptions> options) : IGitHubAppCredentialProvider
{
    public async Task<GitHubAppCredentials> GetCredentialsAsync(CancellationToken ct)
    {
        var cfg = options.Value;
        var appId = Require(cfg.AppId, "CopilotAuth:AppId");
        var installationId = Require(cfg.InstallationId, "CopilotAuth:InstallationId");

        string pem;
        if (!string.IsNullOrWhiteSpace(cfg.PrivateKeyPem))
        {
            pem = NormalizePem(cfg.PrivateKeyPem);
        }
        else if (!string.IsNullOrWhiteSpace(cfg.PrivateKeyPath))
        {
            pem = NormalizePem(await File.ReadAllTextAsync(cfg.PrivateKeyPath, ct));
        }
        else
        {
            throw new InvalidOperationException(
                "Configure either CopilotAuth:PrivateKeyPath or CopilotAuth:PrivateKeyPem for Local credential mode.");
        }

        return new GitHubAppCredentials(appId, installationId, pem);
    }

    private static string Require(string? value, string name) =>
        !string.IsNullOrWhiteSpace(value)
            ? value
            : throw new InvalidOperationException($"Missing required configuration value: {name}");

    internal static string NormalizePem(string raw) =>
        raw.Replace("\\n", "\n", StringComparison.Ordinal).Trim();
}
```

Create `src/CopilotAgentApi/Auth/AwsSecretsManagerCredentialProvider.cs` for AWS Bedrock AgentCore Runtime:

```csharp
using System.Text.Json;
using System.Text.Json.Serialization;
using Amazon.SecretsManager;
using Amazon.SecretsManager.Model;
using Microsoft.Extensions.Options;

namespace CopilotAgentApi.Auth;

public sealed class AwsSecretsManagerCredentialProvider(
    IAmazonSecretsManager secretsManager,
    IOptions<CopilotAuthOptions> options) : IGitHubAppCredentialProvider
{
    public async Task<GitHubAppCredentials> GetCredentialsAsync(CancellationToken ct)
    {
        var secretId = options.Value.SecretId;
        if (string.IsNullOrWhiteSpace(secretId))
        {
            throw new InvalidOperationException("Missing required configuration value: CopilotAuth:SecretId");
        }

        var response = await secretsManager.GetSecretValueAsync(
            new GetSecretValueRequest { SecretId = secretId }, ct);

        if (string.IsNullOrWhiteSpace(response.SecretString))
        {
            throw new InvalidOperationException($"Secret '{secretId}' returned an empty SecretString.");
        }

        var payload = JsonSerializer.Deserialize<GitHubAppSecretPayload>(response.SecretString)
            ?? throw new InvalidOperationException($"Failed to parse JSON payload from secret '{secretId}'.");

        return new GitHubAppCredentials(
            payload.AppId,
            payload.InstallationId,
            LocalGitHubAppCredentialProvider.NormalizePem(payload.PrivateKeyPem));
    }

    private sealed record GitHubAppSecretPayload(
        [property: JsonPropertyName("appId")] string AppId,
        [property: JsonPropertyName("installationId")] string InstallationId,
        [property: JsonPropertyName("privateKeyPem")] string PrivateKeyPem);
}
```

### 3.2 RS256 JWT Signing & Thread-Safe `ghs_` Token Manager

Create `src/CopilotAgentApi/Auth/GitHubAppS2STokenProvider.cs`. Notice four critical safeguards:

1. **`IssuedAt` is backdated by 60 seconds** so slight clock skew between your container and GitHub never causes `401` JWT rejections.
2. **Thread-safe caching with a 10-minute refresh margin** so 1-hour `ghs_` tokens never expire mid-request and concurrent calls don't stampede GitHub's token endpoint.
3. **Explicit scope verification** confirming `organization_copilot_requests: read` is present on the minted token—catching unapproved corporate org permission updates immediately.
4. **Zero secret logging**—only the 4-character prefix (`ghs_`), expiration timestamp, and permission keys are ever surfaced in diagnostics.

```csharp
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace CopilotAgentApi.Auth;

public sealed record GitHubInstallationToken(
    string Token,
    DateTimeOffset ExpiresAt,
    IReadOnlyDictionary<string, string> Permissions);

public interface IGitHubAppS2STokenProvider
{
    Task<GitHubInstallationToken> GetInstallationTokenAsync(CancellationToken ct);
}

public sealed class GitHubAppS2STokenProvider(
    IHttpClientFactory httpClientFactory,
    IGitHubAppCredentialProvider credentialProvider,
    ILogger<GitHubAppS2STokenProvider> logger) : IGitHubAppS2STokenProvider
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private GitHubInstallationToken? _cached;

    public async Task<GitHubInstallationToken> GetInstallationTokenAsync(CancellationToken ct)
    {
        if (IsFresh(_cached))
        {
            return _cached!;
        }

        await _gate.WaitAsync(ct);
        try
        {
            if (IsFresh(_cached))
            {
                return _cached!;
            }

            var creds = await credentialProvider.GetCredentialsAsync(ct);
            var jwt = CreateAppJwt(creds.AppId, creds.PrivateKeyPem);

            using var http = httpClientFactory.CreateClient("GitHubApi");
            using var req = new HttpRequestMessage(
                HttpMethod.Post,
                $"app/installations/{creds.InstallationId}/access_tokens");

            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", jwt);
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
            req.Headers.UserAgent.ParseAdd("CopilotAgentApi-AgentCore/1.0");
            req.Headers.Add("X-GitHub-Api-Version", "2022-11-28");

            using var resp = await http.SendAsync(req, ct);
            if (!resp.IsSuccessStatusCode)
            {
                var errBody = await resp.Content.ReadAsStringAsync(ct);
                throw new InvalidOperationException(
                    $"GitHub token exchange failed with HTTP {(int)resp.StatusCode}: {errBody}");
            }

            var payload = await resp.Content.ReadFromJsonAsync<InstallationTokenResponse>(cancellationToken: ct)
                ?? throw new InvalidOperationException("GitHub returned an empty installation token response.");

            var permissions = payload.Permissions ?? new Dictionary<string, string>();
            if (!permissions.TryGetValue("organization_copilot_requests", out var copilotScope) ||
                !string.Equals(copilotScope, "read", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException(
                    "Minted GitHub App token is missing organization_copilot_requests:read. " +
                    "Verify the App's Organization permissions and confirm an org owner approved the update.");
            }

            _cached = new GitHubInstallationToken(payload.Token, payload.ExpiresAt, permissions);
            logger.LogInformation(
                "Minted GitHub App installation token ({Prefix}...) expiring at {ExpiresAt:O} with scopes [{Scopes}]",
                payload.Token.Length >= 4 ? payload.Token[..4] : "ghs_",
                payload.ExpiresAt,
                string.Join(", ", permissions.Select(kv => $"{kv.Key}:{kv.Value}")));

            return _cached;
        }
        finally
        {
            _gate.Release();
        }
    }

    private static bool IsFresh(GitHubInstallationToken? token) =>
        token is not null && token.ExpiresAt > DateTimeOffset.UtcNow.AddMinutes(10);

    private static string CreateAppJwt(string appId, string privateKeyPem)
    {
        using var rsa = RSA.Create();
        rsa.ImportFromPem(privateKeyPem.AsSpan());

        var securityKey = new RsaSecurityKey(rsa.ExportParameters(includePrivateParameters: true));
        var credentials = new SigningCredentials(securityKey, SecurityAlgorithms.RsaSha256);

        var now = DateTime.UtcNow;
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = appId,
            IssuedAt = now.AddSeconds(-60),
            Expires = now.AddMinutes(9),
            SigningCredentials = credentials
        };

        return new JsonWebTokenHandler().CreateToken(descriptor);
    }

    private sealed record InstallationTokenResponse(
        [property: JsonPropertyName("token")] string Token,
        [property: JsonPropertyName("expires_at")] DateTimeOffset ExpiresAt,
        [property: JsonPropertyName("permissions")] Dictionary<string, string>? Permissions);
}
```

### 3.3 Copilot SDK Service & Activity Tracker

Create `src/CopilotAgentApi/Services/ActivityTracker.cs` so `GET /ping` accurately reports `HealthyBusy` while a Copilot request is in flight (preventing AgentCore Runtime from scaling in an active microVM):

```csharp
namespace CopilotAgentApi.Services;

public sealed class ActivityTracker
{
    private int _activeCount;

    public bool HasActiveInvocations => Volatile.Read(ref _activeCount) > 0;

    public IDisposable Track()
    {
        Interlocked.Increment(ref _activeCount);
        return new Scope(this);
    }

    private sealed class Scope(ActivityTracker owner) : IDisposable
    {
        private int _disposed;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _disposed, 1) == 0)
            {
                Interlocked.Decrement(ref owner._activeCount);
            }
        }
    }
}
```

Create `src/CopilotAgentApi/Services/CopilotAgentService.cs`. Notice how `UseLoggedInUser = false` is **strictly enforced** in `GitHubAppS2S` mode—and how `LocalDeveloper` mode is explicitly blocked outside the `Development` environment so it can never slip into AWS AgentCore Runtime:

```csharp
using CopilotAgentApi.Auth;
using GitHub.Copilot.SDK;
using Microsoft.Extensions.Options;

namespace CopilotAgentApi.Services;

public sealed record AgentPromptResult(
    string Reply,
    string AuthMode,
    string Model);

public sealed record S2SVerificationResult(
    bool TokenMinted,
    string TokenPrefix,
    DateTimeOffset ExpiresAt,
    IReadOnlyDictionary<string, string> Permissions);

public sealed class CopilotAgentService(
    IGitHubAppS2STokenProvider s2sTokenProvider,
    IOptions<CopilotAuthOptions> options,
    IHostEnvironment environment)
{
    public async Task<S2SVerificationResult> VerifyS2STokenAsync(CancellationToken ct)
    {
        var token = await s2sTokenProvider.GetInstallationTokenAsync(ct);
        return new S2SVerificationResult(
            TokenMinted: true,
            TokenPrefix: token.Token.Length >= 4 ? token.Token[..4] : "ghs_",
            ExpiresAt: token.ExpiresAt,
            Permissions: token.Permissions);
    }

    public async Task<AgentPromptResult> RunPromptAsync(
        string prompt,
        string? requestedModel,
        CancellationToken ct)
    {
        var cfg = options.Value;
        var model = string.IsNullOrWhiteSpace(requestedModel) ? cfg.DefaultModel : requestedModel;

        CopilotClientOptions clientOptions;

        if (string.Equals(cfg.Mode, "LocalDeveloper", StringComparison.OrdinalIgnoreCase))
        {
            if (!environment.IsDevelopment())
            {
                throw new InvalidOperationException(
                    "LocalDeveloper auth mode is only permitted in the Development environment.");
            }

            // Helpful when prototyping locally on a self-serve 30-day GHEC trial
            // before GitHub Sales attaches a Copilot Enterprise trial.
            clientOptions = new CopilotClientOptions
            {
                UseLoggedInUser = true
            };
        }
        else
        {
            var installationToken = await s2sTokenProvider.GetInstallationTokenAsync(ct);

            clientOptions = new CopilotClientOptions
            {
                GitHubToken = installationToken.Token,
                UseLoggedInUser = false // Critical: never fall back to local CLI credentials
            };
        }

        await using var client = new CopilotClient(clientOptions);
        await client.StartAsync();

        await using var session = await client.CreateSessionAsync(new SessionConfig
        {
            Model = model,
            // Restrict permissions further if your agent exposes filesystem or shell tools.
            OnPermissionRequest = PermissionHandler.ApproveAll
        });

        var response = await session.SendAndWaitAsync(new MessageOptions
        {
            Prompt = prompt
        });

        var content = response?.Data?.Content?.Trim() ?? string.Empty;
        return new AgentPromptResult(content, cfg.Mode, model);
    }
}
```

### 3.4 Wire the AgentCore HTTP Contract in `Program.cs`

AgentCore Runtime's **HTTP protocol** expects:

- **`GET /ping`** returning `{"status": "Healthy"}` or `{"status": "HealthyBusy"}` on port **`8080`**
- **`POST /invocations`** receiving JSON payloads from `InvokeAgentRuntime` on port **`8080`**
- Graceful **`SIGTERM`** handling (which ASP.NET Core handles natively via `IHostApplicationLifetime`)
- Request body size limits and standard security headers

Replace `src/CopilotAgentApi/Program.cs` with:

```csharp
using Amazon.SecretsManager;
using CopilotAgentApi.Auth;
using CopilotAgentApi.Services;

var builder = WebApplication.CreateBuilder(args);

// Limit request payload size (1 MB)
builder.WebHost.ConfigureKestrel(kestrel =>
{
    kestrel.Limits.MaxRequestBodySize = 1_048_576;
});

builder.Services.Configure<CopilotAuthOptions>(
    builder.Configuration.GetSection(CopilotAuthOptions.SectionName));

builder.Services.AddHttpClient("GitHubApi", client =>
{
    client.BaseAddress = new Uri("https://api.github.com/");
    client.Timeout = TimeSpan.FromSeconds(30);
});

var credentialSource = builder.Configuration["CopilotAuth:CredentialSource"] ?? "Local";
if (string.Equals(credentialSource, "AwsSecretsManager", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddAWSService<IAmazonSecretsManager>();
    builder.Services.AddSingleton<IGitHubAppCredentialProvider, AwsSecretsManagerCredentialProvider>();
}
else
{
    builder.Services.AddSingleton<IGitHubAppCredentialProvider, LocalGitHubAppCredentialProvider>();
}

builder.Services.AddSingleton<IGitHubAppS2STokenProvider, GitHubAppS2STokenProvider>();
builder.Services.AddSingleton<ActivityTracker>();
builder.Services.AddScoped<CopilotAgentService>();

var app = builder.Build();

// Add baseline security headers on all HTTP responses
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["Cache-Control"] = "no-store";
    await next();
});

// 1. AgentCore Runtime required health check endpoint
app.MapGet("/ping", (ActivityTracker tracker) =>
{
    var status = tracker.HasActiveInvocations ? "HealthyBusy" : "Healthy";
    return Results.Ok(new { status });
});

// 2. AgentCore Runtime required invocation endpoint
app.MapPost("/invocations", async (
    InvocationRequest request,
    CopilotAgentService agent,
    ActivityTracker tracker,
    ILogger<Program> logger,
    CancellationToken ct) =>
{
    // Optional verification-only action: tests RS256 JWT -> ghs_ minting & scopes
    // without calling Copilot inference (ideal on a self-serve 30-day GHEC trial).
    if (string.Equals(request.Action, "verify_s2s", StringComparison.OrdinalIgnoreCase))
    {
        var check = await agent.VerifyS2STokenAsync(ct);
        return Results.Ok(new
        {
            status = "s2s_verified",
            tokenPrefix = check.TokenPrefix,
            expiresAt = check.ExpiresAt,
            permissions = check.Permissions
        });
    }

    if (string.IsNullOrWhiteSpace(request.Prompt))
    {
        return Results.BadRequest(new { error = "The 'prompt' field is required." });
    }

    using var _ = tracker.Track();
    try
    {
        var result = await agent.RunPromptAsync(request.Prompt, request.Model, ct);
        return Results.Ok(new
        {
            response = result.Reply,
            authMode = result.AuthMode,
            model = result.Model
        });
    }
    catch (Exception ex)
    {
        logger.LogError(ex, "Copilot invocation failed in auth mode {AuthMode}",
            app.Configuration["CopilotAuth:Mode"]);
        return Results.Problem(
            title: "Copilot invocation failed",
            detail: ex.Message,
            statusCode: StatusCodes.Status502BadGateway);
    }
});

app.Run();

public sealed record InvocationRequest(
    string? Prompt,
    string? Model = null,
    string? Action = null);
```

Configure `src/CopilotAgentApi/appsettings.json` (production/AgentCore defaults):

```json
{
  "Logging": {
    "LogLevel": {
      "Default": "Information",
      "Microsoft.AspNetCore": "Warning"
    }
  },
  "CopilotAuth": {
    "Mode": "GitHubAppS2S",
    "CredentialSource": "AwsSecretsManager",
    "DefaultModel": "gpt-5"
  }
}
```

And `src/CopilotAgentApi/appsettings.Development.json` (local defaults):

```json
{
  "CopilotAuth": {
    "Mode": "GitHubAppS2S",
    "CredentialSource": "Local",
    "DefaultModel": "gpt-5"
  }
}
```

---

## Step 4: Deploy and Test Locally (Host + Clean ARM64 Container)

Local verification has **two stages**: fast iteration with `dotnet run`, followed by a **clean `linux/arm64` Docker container** test that mirrors AgentCore Runtime and proves there is no accidental fallback to your workstation's `gh` or Copilot CLI login.

### 4.1 Stage 1 — Run Locally with `dotnet user-secrets`

Store your GitHub App settings outside the Azure DevOps repo using .NET User Secrets:

```bash
cd src/CopilotAgentApi
dotnet user-secrets init
dotnet user-secrets set "CopilotAuth:AppId" "<YOUR_GITHUB_APP_ID>"
dotnet user-secrets set "CopilotAuth:InstallationId" "<YOUR_INSTALLATION_ID>"
dotnet user-secrets set "CopilotAuth:PrivateKeyPath" "/absolute/path/to/your-app.private-key.pem"
```

Start the API bound strictly to **`127.0.0.1:8080`** (never `0.0.0.0` during unauthenticated local host testing):

```bash
ASPNETCORE_ENVIRONMENT=Development \
ASPNETCORE_URLS=http://127.0.0.1:8080 \
dotnet run
```

In another terminal, test `/ping`, S2S token verification, and a live Copilot prompt:

```bash
# 1. Verify AgentCore health check contract
curl -s http://127.0.0.1:8080/ping
# Expected: {"status":"Healthy"}

# 2. Verify RS256 JWT -> ghs_ minting & organization_copilot_requests:read
#    Works immediately on BOTH a self-serve 30-day GHEC trial AND a corporate Enterprise org!
curl -s -X POST http://127.0.0.1:8080/invocations \
  -H "Content-Type: application/json" \
  -d '{"action":"verify_s2s"}'

# 3. Verify live S2S Copilot SDK inference
#    Succeeds on a corporate Enterprise org or a GHEC trial with a Sales Copilot trial attached.
curl -s -X POST http://127.0.0.1:8080/invocations \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Reply with exactly: S2S_ONLINE"}'
```

> **On a self-serve 30-day GHEC trial without a Sales Copilot trial?**
> Call #2 (`verify_s2s`) will return `{"status":"s2s_verified","tokenPrefix":"ghs_",...}` proving your S2S auth is wired correctly, while Call #3 will return an entitlement error from Copilot. To test your API's prompt-handling logic locally while waiting on Sales or Corporate IT, start the app temporarily with `CopilotAuth__Mode=LocalDeveloper` (requires `ASPNETCORE_ENVIRONMENT=Development` and a local personal Copilot login), then switch back to `GitHubAppS2S` before containerizing.

### 4.2 Stage 2 — Build & Test in a Clean `linux/arm64` Docker Container

AWS Bedrock AgentCore Runtime runs on **AWS Graviton (`linux/arm64`)**—an `x86_64` container image will fail to start.

Create `Dockerfile` at the repository root using a multi-stage `linux/arm64` build, pinned image versions, and a non-root user:

```dockerfile
# Stage 1: Build for linux/arm64
FROM --platform=linux/arm64 mcr.microsoft.com/dotnet/sdk:9.0.200 AS build
WORKDIR /src

COPY CopilotAgentApi.sln ./
COPY src/CopilotAgentApi/CopilotAgentApi.csproj src/CopilotAgentApi/
RUN dotnet restore src/CopilotAgentApi/CopilotAgentApi.csproj -r linux-arm64

COPY src/ src/
RUN dotnet publish src/CopilotAgentApi/CopilotAgentApi.csproj \
    -c Release \
    -r linux-arm64 \
    --self-contained false \
    -o /app/publish

# Stage 2: Minimal ARM64 runtime image as non-root user
FROM --platform=linux/arm64 mcr.microsoft.com/dotnet/aspnet:9.0.2 AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1001 appgroup \
    && useradd --uid 1001 --gid appgroup --create-home appuser

WORKDIR /app
COPY --from=build /app/publish ./

USER appuser

# AgentCore routes traffic internally to port 8080 (never expose 8080 directly to the internet)
ENV ASPNETCORE_URLS=http://0.0.0.0:8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "CopilotAgentApi.dll"]
```

Build the ARM64 image locally and **verify its architecture** before running:

{% raw %}
```bash
docker buildx build \
  --platform linux/arm64 \
  --load \
  -t copilot-agent-api:local .

# Confirm the image is genuinely arm64 (x86_64 images will fail on AgentCore)
docker inspect --format='{{.Architecture}}' copilot-agent-api:local
# Expected: arm64
```
{% endraw %}

Now run the container locally, binding only to `127.0.0.1:8080` and mounting the `.pem` file read-only (never baking keys into the image):

```bash
docker run --rm --platform linux/arm64 \
  -p 127.0.0.1:8080:8080 \
  -v "$(pwd)/your-app.private-key.pem:/run/secrets/gh-app.pem:ro" \
  -e ASPNETCORE_ENVIRONMENT=Production \
  -e CopilotAuth__Mode=GitHubAppS2S \
  -e CopilotAuth__CredentialSource=Local \
  -e CopilotAuth__AppId="<YOUR_GITHUB_APP_ID>" \
  -e CopilotAuth__InstallationId="<YOUR_INSTALLATION_ID>" \
  -e CopilotAuth__PrivateKeyPath="/run/secrets/gh-app.pem" \
  copilot-agent-api:local
```

Re-run the `curl` checks against `http://127.0.0.1:8080/ping` and `http://127.0.0.1:8080/invocations`. Because the container runs in `Production` mode with zero CLI logins on disk, a passing call guarantees your S2S authentication is completely self-contained.

---

## Step 5: Deploy to AWS Bedrock AgentCore Runtime

Now let's deploy the exact same `linux/arm64` image to **Amazon Bedrock AgentCore Runtime**, with secrets stored safely in **AWS Secrets Manager** and automated builds driven from **Azure DevOps Repos**.

```mermaid
flowchart LR
    Commit["git push to Azure DevOps Repos"] --> Pipe["Azure Pipeline (linux/arm64 buildx)"]
    Pipe --> ECR["Amazon ECR (scanOnPush=true)"]
    ECR --> RT["Bedrock AgentCore Runtime (HTTP :8080)"]
    RT --> EP["Runtime Endpoint (Status: READY)"]
    EP --> Invoke["aws bedrock-agentcore invoke-agent-runtime"]
    RT -.->|"IAM Execution Role"| SM["AWS Secrets Manager (Trial OR Corp App Secret)"]
    RT -.->|"KMS-Encrypted Logs"| CW["CloudWatch Logs"]
```

### 5.1 Create the Amazon ECR Repository (with Image Scanning)

```bash
export AWS_REGION="us-east-1"
export AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export ECR_REPO="copilot-agent-api"

aws ecr create-repository \
  --repository-name "$ECR_REPO" \
  --image-scanning-configuration scanOnPush=true \
  --region "$AWS_REGION"
```

### 5.2 Store GitHub App Credentials in AWS Secrets Manager

**Never** pass your GitHub App private key in AgentCore's `--environment-variables`—environment variables are visible in plaintext via `get-agent-runtime`. Instead, store a JSON secret in **AWS Secrets Manager**.

Use distinct secret names for your personal 30-day trial vs. your corporate Enterprise org so promoting between them is a single ARN change:

- Personal 30-day trial / sandbox: `copilot-agent-api/github-app-trial`
- Corporate Enterprise non-prod: `copilot-agent-api/github-app-nonprod`
- Corporate Enterprise prod: `copilot-agent-api/github-app-prod`

Build the JSON payload safely from your `.pem` file (without putting the PEM directly into shell history) and upload it:

```bash
python3 -c '
import json, pathlib
payload = {
    "appId": "<YOUR_GITHUB_APP_ID>",
    "installationId": "<YOUR_INSTALLATION_ID>",
    "privateKeyPem": pathlib.Path("your-app.private-key.pem").read_text()
}
pathlib.Path("secret-payload.json").write_text(json.dumps(payload))
'

aws secretsmanager create-secret \
  --name "copilot-agent-api/github-app-trial" \
  --description "GitHub App S2S credentials for Copilot AgentCore API" \
  --secret-string file://secret-payload.json \
  --region "$AWS_REGION"

# Delete the temporary file immediately
rm -f secret-payload.json
```

Record the returned secret ARN (`SECRET_ARN`).

### 5.3 Create a Least-Privilege AgentCore IAM Execution Role

Create a dedicated IAM role for this runtime with **confused-deputy protection** (`aws:SourceAccount` and `aws:SourceArn`) in its trust policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "bedrock-agentcore.amazonaws.com"
      },
      "Action": "sts:AssumeRole",
      "Condition": {
        "StringEquals": {
          "aws:SourceAccount": "<AWS_ACCOUNT_ID>"
        },
        "ArnLike": {
          "aws:SourceArn": "arn:aws:bedrock-agentcore:<AWS_REGION>:<AWS_ACCOUNT_ID>:*"
        }
      }
    }
  ]
}
```

Attach a scoped inline policy allowing only:
1. Pulling from your specific ECR repository (plus `ecr:GetAuthorizationToken`).
2. Writing logs to `/aws/bedrock-agentcore/runtimes/*`.
3. Reading **only** your specific Secrets Manager secret ARN (and `kms:Decrypt` if encrypted with a customer-managed KMS key).

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "EcrPull",
      "Effect": "Allow",
      "Action": [
        "ecr:BatchGetImage",
        "ecr:GetDownloadUrlForLayer"
      ],
      "Resource": "arn:aws:ecr:<AWS_REGION>:<AWS_ACCOUNT_ID>:repository/copilot-agent-api"
    },
    {
      "Sid": "EcrAuth",
      "Effect": "Allow",
      "Action": "ecr:GetAuthorizationToken",
      "Resource": "*"
    },
    {
      "Sid": "ReadGitHubAppSecret",
      "Effect": "Allow",
      "Action": "secretsmanager:GetSecretValue",
      "Resource": "arn:aws:secretsmanager:<AWS_REGION>:<AWS_ACCOUNT_ID>:secret:copilot-agent-api/github-app-*"
    },
    {
      "Sid": "CloudWatchLogs",
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents"
      ],
      "Resource": "arn:aws:logs:<AWS_REGION>:<AWS_ACCOUNT_ID>:log-group:/aws/bedrock-agentcore/runtimes/*"
    }
  ]
}
```

### 5.4 Push the `linux/arm64` Image to ECR (CLI + Azure Pipelines)

#### Option A: Manual Push from Your Workstation

```bash
ECR_URI="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPO}"

aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

docker buildx build \
  --platform linux/arm64 \
  --push \
  -t "${ECR_URI}:v1.0.0" \
  -t "${ECR_URI}:latest" .
```

#### Option B: Automated CI/CD from Azure DevOps Repos (`azure-pipelines.yml`)

Because your repository lives in **Azure DevOps Repos**, commit an `azure-pipelines.yml` that builds the `linux/arm64` container image, pushes both an immutable build tag and `latest` to Amazon ECR, and updates your AgentCore Runtime.

Use an AWS Service Connection (backed by OIDC workload identity federation or a scoped CI role) rather than long-lived IAM user access keys:

{% raw %}
```yaml
trigger:
  branches:
    include:
      - main

pool:
  vmImage: ubuntu-latest

variables:
  awsRegion: 'us-east-1'
  ecrRepository: 'copilot-agent-api'
  imageTag: 'v$(Build.BuildId)'

steps:
  - checkout: self

  - task: Docker@2
    displayName: 'Set up Docker Buildx for linux/arm64'
    inputs:
      command: 'version'

  - script: |
      docker run --privileged --rm tonistiigi/binfmt --install arm64
      docker buildx create --use --name agentcore-builder || docker buildx use agentcore-builder
    displayName: 'Enable ARM64 Buildx Builder'

  - task: AWSShellScript@1
    displayName: 'Build & Push linux/arm64 Image to Amazon ECR'
    inputs:
      awsCredentials: 'aws-agentcore-service-connection'
      regionName: '$(awsRegion)'
      scriptType: 'inline'
      inlineScript: |
        set -euo pipefail
        ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
        REGISTRY="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
        ECR_URI="${REGISTRY}/$(ecrRepository)"

        aws ecr get-login-password --region "$(awsRegion)" \
          | docker login --username AWS --password-stdin "$REGISTRY"

        docker buildx build \
          --platform linux/arm64 \
          --push \
          -t "${ECR_URI}:$(imageTag)" \
          -t "${ECR_URI}:latest" .
```
{% endraw %}

### 5.5 Create the AgentCore Runtime & Endpoint

Remember AgentCore Runtime's mandatory deployment sequence:
1. Create the **Agent Runtime** (`create-agent-runtime`) with `--protocol-configuration '{"serverProtocol":"HTTP"}'`, VPC networking, an inbound authorizer (`--authorizer-configuration`), and only **non-sensitive** environment variables (the secret ARN, never the secret contents).
2. Create the **Runtime Endpoint** (`create-agent-runtime-endpoint`)—without an endpoint, the runtime cannot receive traffic.
3. Wait for the endpoint status to reach **`READY`** and confirm health checks pass.

```bash
# 1. Create the AgentCore Runtime
RUNTIME_ID=$(aws bedrock-agentcore-control create-agent-runtime \
  --region "$AWS_REGION" \
  --agent-runtime-name "copilot-agent-api" \
  --agent-runtime-artifact "{\"containerConfiguration\":{\"containerUri\":\"${ECR_URI}:v1.0.0\"}}" \
  --role-arn "arn:aws:iam::${AWS_ACCOUNT_ID}:role/CopilotAgentApiAgentCoreRole" \
  --protocol-configuration '{"serverProtocol":"HTTP"}' \
  --network-configuration '{"networkMode":"VPC","networkModeConfig":{"subnets":["subnet-aaaa1111","subnet-bbbb2222"],"securityGroups":["sg-cccc3333"]}}' \
  --authorizer-configuration '{"customJWTAuthorizer":{"discoveryUrl":"https://login.microsoftonline.com/<tenant-id>/v2.0/.well-known/openid-configuration","allowedAudience":["api://copilot-agent-api"]}}' \
  --environment-variables "{\"CopilotAuth__Mode\":\"GitHubAppS2S\",\"CopilotAuth__CredentialSource\":\"AwsSecretsManager\",\"CopilotAuth__SecretId\":\"${SECRET_ARN}\",\"CopilotAuth__DefaultModel\":\"gpt-5\"}" \
  --query 'agentRuntimeId' \
  --output text)

echo "Created Runtime ID: $RUNTIME_ID"

# 2. Create the Runtime Endpoint (required to serve traffic)
ENDPOINT_ID=$(aws bedrock-agentcore-control create-agent-runtime-endpoint \
  --region "$AWS_REGION" \
  --agent-runtime-id "$RUNTIME_ID" \
  --name "prod" \
  --query 'id' \
  --output text)

# 3. Poll until status is READY and /ping health checks pass
aws bedrock-agentcore-control get-agent-runtime-endpoint \
  --region "$AWS_REGION" \
  --agent-runtime-id "$RUNTIME_ID" \
  --endpoint-id "$ENDPOINT_ID"
```

> **VPC egress note:** Because the runtime runs in `VPC` mode and calls `https://api.github.com` (and the GitHub Copilot backend), ensure your private subnets have outbound HTTPS egress (via NAT Gateway or corporate egress proxy) and a VPC endpoint (or egress) for AWS Secrets Manager. For isolated sandbox testing only, you can start with `PUBLIC` network mode while keeping `--authorizer-configuration` enabled.

### 5.6 Encrypt CloudWatch Logs & Set Retention

AgentCore automatically ships container stdout/stderr and invocation logs to `/aws/bedrock-agentcore/runtimes/<agent-id>`. Encrypt that log group with a KMS key and configure retention so logs never accumulate indefinitely:

```bash
LOG_GROUP="/aws/bedrock-agentcore/runtimes/${RUNTIME_ID}"

aws logs associate-kms-key \
  --log-group-name "$LOG_GROUP" \
  --kms-key-id "arn:aws:kms:${AWS_REGION}:${AWS_ACCOUNT_ID}:key/<your-kms-key-id>" \
  --region "$AWS_REGION"

aws logs put-retention-policy \
  --log-group-name "$LOG_GROUP" \
  --retention-in-days 30 \
  --region "$AWS_REGION"
```

### 5.7 Invoke the Live AgentCore Runtime

Once `get-agent-runtime-endpoint` reports `READY`, invoke the runtime via the `bedrock-agentcore` data plane. Remember that `--runtime-session-id` must be at least **33 characters**:

```bash
RUNTIME_ARN="arn:aws:bedrock-agentcore:${AWS_REGION}:${AWS_ACCOUNT_ID}:agent-runtime/${RUNTIME_ID}"
SESSION_ID="session-copilot-s2s-verification-00001"

# 1. Verify S2S token minting & AWS Secrets Manager integration inside AgentCore
aws bedrock-agentcore invoke-agent-runtime \
  --region "$AWS_REGION" \
  --agent-runtime-arn "$RUNTIME_ARN" \
  --qualifier "prod" \
  --runtime-session-id "$SESSION_ID" \
  --payload '{"action":"verify_s2s"}' \
  verify-output.json

cat verify-output.json

# 2. Send a live Copilot prompt through AgentCore Runtime
aws bedrock-agentcore invoke-agent-runtime \
  --region "$AWS_REGION" \
  --agent-runtime-arn "$RUNTIME_ARN" \
  --qualifier "prod" \
  --runtime-session-id "$SESSION_ID" \
  --payload '{"prompt":"Summarize the benefits of short-lived GitHub App installation tokens in two sentences."}' \
  prompt-output.json

cat prompt-output.json
```

---

## Step 6: Promoting from a 30-Day Personal Trial to Corporate Enterprise

Because we isolated credential loading behind `IGitHubAppCredentialProvider` and stored the GitHub App credentials in AWS Secrets Manager, promoting from your personal 30-day GHEC trial to your corporate GitHub Enterprise organization requires **zero C# code changes and zero container rebuilds**:

1. **Create the corporate secret** in AWS Secrets Manager (`copilot-agent-api/github-app-prod`) with the corporate GitHub App's `appId`, `installationId`, and `privateKeyPem`.
2. **Update the runtime's `CopilotAuth__SecretId`** environment variable to point to the corporate secret ARN (using `update-agent-runtime`) and roll out to your endpoint.
3. **Run the `verify_s2s` check** first to confirm the corporate org's `organization_copilot_requests: read` permission approval is active, then run a live prompt against a model explicitly allowed by your corporate Enterprise AI Controls.
4. **Clean up your 30-day trial artifacts** before day 30:
   - Delete the `copilot-agent-api/github-app-trial` secret in AWS Secrets Manager.
   - Revoke and delete your local trial `.pem` file and run `dotnet user-secrets clear` in `src/CopilotAgentApi`.
   - Uninstall `copilot-agentcore-s2s-trial` from your trial sandbox organization.

---

## Troubleshooting Quick Reference

| Symptom | Likely Root Cause | Fix |
|---|---|---|
| Container fails to start on AgentCore Runtime | Built as `linux/amd64` instead of `linux/arm64` | Rebuild with `docker buildx build --platform linux/arm64` and verify {% raw %}`docker inspect --format='{{.Architecture}}'`{% endraw %} returns `arm64`. |
| Endpoint never transitions to `READY` | `/ping` not listening on `0.0.0.0:8080` or returning non-`200` | Confirm `ASPNETCORE_URLS=http://0.0.0.0:8080` in `Dockerfile` and test `curl http://127.0.0.1:8080/ping` in a local container. |
| `401` on `POST /app/installations/{id}/access_tokens` | Escaped `\n` in PEM string or clock skew on JWT `iat` | Use `NormalizePem` (`\n` normalization) and keep `IssuedAt = DateTime.UtcNow.AddSeconds(-60)`. |
| `verify_s2s` fails saying `organization_copilot_requests:read` is missing | App permission updated without org admin approval, or App created under a personal profile | Create the App inside an **Organization** (trial or corporate) and have an Org Owner approve the permission grant. |
| `verify_s2s` passes (`ghs_` minted), but live Copilot inference fails with `403`/entitlement error | Running on a self-serve 30-day GHEC free trial without a Sales Copilot trial, **or** corporate Enterprise AI Controls block CLI/SDK usage | On a personal trial: request a Copilot Enterprise evaluation trial from GitHub Sales (or use `LocalDeveloper` mode locally). In a corporate org: ask your Enterprise Admin to enable org-billed Copilot CLI/SDK usage and verify the requested model is allowed. |
| Works on laptop, fails with auth error inside Docker or AgentCore | Left `UseLoggedInUser = true` so local workstation CLI login masked broken S2S config | Always enforce `UseLoggedInUser = false` in `GitHubAppS2S` mode and test in a clean container before pushing to ECR. |
| Long-running container starts failing after ~60 minutes | Cached `ghs_` token expired without refresh | Keep `GitHubAppS2STokenProvider`'s 10-minute proactive refresh buffer and create a fresh `CopilotClient` per request (or recycle clients before `ExpiresAt`). |

## Wrapping Up

Keeping **source control in Azure DevOps Repos**, **runtime compute on AWS Bedrock AgentCore Runtime**, and **agentic inference on GitHub Copilot** works cleanly once you treat each platform as a strict identity boundary:

- **AWS IAM** authenticates the container to Secrets Manager.
- **GitHub App S2S (`ghs_` with `organization_copilot_requests: read` and `UseLoggedInUser = false`)** authenticates the .NET API to GitHub Copilot with zero repository access and zero human seats.
- **Secrets Manager** lets you test on a 30-day personal GitHub Enterprise trial today and cut over to a corporate GitHub Enterprise organization tomorrow by swapping a single secret ARN.

## Documentation & Sources

### GitHub Copilot SDK, GitHub Apps & Enterprise
- [GitHub Copilot SDK (`github/copilot-sdk`)](https://github.com/github/copilot-sdk) — Official repository covering SDK architecture, .NET usage, and server-to-server authentication flows (note: transitioning to Microsoft Copilot SDK / `Microsoft.Copilot.SDK`).
- [Generating a JSON Web Token (JWT) for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-json-web-token-jwt-for-a-github-app) — RS256 JWT signing requirements and `iat` clock-skew guidance.
- [Generating an Installation Access Token for a GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) — `POST /app/installations/{installation_id}/access_tokens` endpoint and 1-hour `ghs_` token expiration behavior.
- [Setting Up a Trial of GitHub Enterprise Cloud](https://docs.github.com/en/enterprise-cloud@latest/admin/overview/setting-up-a-trial-of-github-enterprise-cloud) — 30-day free trial options (*Enterprise with personal accounts*), included quotas, and excluded features.
- [About Enterprise Managed Users (EMU)](https://docs.github.com/en/enterprise-cloud@latest/admin/identity-and-access-management/using-enterprise-managed-users/about-enterprise-managed-users) — Corporate IdP-backed user provisioning and governance boundaries in GitHub Enterprise Cloud.
- [Managing Policies and Features for GitHub Copilot in Your Enterprise](https://docs.github.com/en/enterprise-cloud@latest/copilot/managing-policies-and-features/managing-policies-and-features-for-github-copilot-in-your-enterprise) — Enterprise AI Controls, model allowlists, and organization-level policy delegation.

### Amazon Bedrock AgentCore, ECR & AWS Security
- [What Is Amazon Bedrock AgentCore?](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/what-is-bedrock-agentcore.html) — Official Amazon Bedrock AgentCore developer guide.
- [Amazon Bedrock AgentCore Runtime HTTP Protocol Contract](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-http-protocol-contract.html) — Required port `8080`, `GET /ping` (`Healthy` / `HealthyBusy`), `POST /invocations`, and ARM64 container contract.
- [Security in Amazon Bedrock AgentCore](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/security.html) — Execution role least privilege, VPC mode, inbound authorizers, Secrets Manager usage, and KMS log encryption.
- [Amazon Bedrock AgentCore Endpoints and Quotas](https://docs.aws.amazon.com/general/latest/gr/bedrock_agentcore.html) — Control-plane (`bedrock-agentcore-control`) and data-plane (`bedrock-agentcore`) service endpoints.
- [The Confused Deputy Problem (AWS IAM)](https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html) — Protecting IAM trust policies with `aws:SourceAccount` and `aws:SourceArn`.
- [Cross-Service Confused Deputy Prevention (Amazon ECR)](https://docs.aws.amazon.com/AmazonECR/latest/userguide/cross-service-confused-deputy.html) — Securing Amazon ECR container workflows.

### .NET & Azure DevOps
- [Safe Storage of App Secrets in Development in ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/security/app-secrets) — Using `dotnet user-secrets` during local development so keys stay out of source control.
- [Use Azure Pipelines to Build and Push Container Images](https://learn.microsoft.com/en-us/azure/devops/pipelines/ecosystems/containers/build-image) — Container CI/CD workflows from Azure DevOps Repos.
- [Secrets in Azure Pipelines](https://learn.microsoft.com/en-us/azure/devops/pipelines/security/secrets) — Managing service connections and credentials safely in Azure Pipelines.
