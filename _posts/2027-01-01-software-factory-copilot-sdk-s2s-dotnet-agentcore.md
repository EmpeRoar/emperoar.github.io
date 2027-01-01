---
layout: post
title: "Building a Spec-Driven Software Factory with GitHub Copilot SDK S2S Auth, .NET FastEndpoints, Azure DevOps, and AWS AgentCore"
subtitle: "How to wire GitHub App server-to-server authentication into a Clean Architecture C# .NET orchestrator deployed on Amazon Bedrock AgentCore Runtime—cloning Azure DevOps repos, implementing specs, and opening PRs."
date: 2027-01-01 18:00:00 +0800
categories: [Agentic Engineering]
tags: [ai, agentic-engineering, github-copilot, copilot-sdk, authentication, dotnet, fastendpoints, clean-architecture, azure-devops, aws-agentcore, spec-driven-development]
excerpt: "An end-to-end architecture and C# .NET implementation guide for running a spec-driven software factory on AWS Bedrock AgentCore Runtime using GitHub Copilot SDK server-to-server authentication across Azure DevOps repositories."
---

In my [previous post on GitHub Copilot SDK server-to-server (S2S) authentication]({{ '/blog/2027/01/01/github-copilot-sdk-server-to-server-auth/' | relative_url }}), I walked through the fundamentals of replacing interactive CLI logins and personal access tokens with short-lived GitHub App installation tokens (`ghs_`).

Now let's put that pattern into a real-world, cross-cloud system: a **Spec-Driven Software Factory**.

Here is the concrete architecture we are building:

- **Orchestrator:** A C# / .NET Web API built with **FastEndpoints** and **Clean Architecture**.
- **Source & Target Repositories:** Hosted in **Azure DevOps** across multiple projects (not GitHub).
- **Agentic Coding Engine:** **GitHub Copilot SDK** (`GitHub.Copilot.SDK`), authenticated via **GitHub App S2S authentication**.
- **Hosting Runtime:** Containerized on **Amazon Bedrock AgentCore Runtime** (`linux/arm64`).
- **Workflow:** Given a specification, the factory clones a target repository from another Azure DevOps project, executes a **Spec-Driven Development (SDD)** loop via the Copilot SDK, verifies the changes, pushes a branch, and opens a **Pull Request** back in Azure DevOps.

What makes this architecture interesting is that your **compute (AWS)**, **source control (Azure DevOps)**, and **agentic coding runtime (GitHub Copilot)** live across three different platforms—which means getting the authentication boundaries right is the difference between a clean, auditable factory and a fragile pile of static tokens.

## The Three-Boundary Authentication Model

A common misconception when using the GitHub Copilot SDK with non-GitHub repositories is assuming your code has to live on GitHub for GitHub App S2S authentication to work. It doesn't.

In this architecture, each platform owns exactly one identity boundary:

1. **AWS IAM Execution Role (Compute → Secrets):** AgentCore Runtime injects temporary AWS credentials into the container via its execution role. The .NET service uses that role to read secrets from **AWS Secrets Manager** with zero static AWS keys.
2. **GitHub App Installation Token `ghs_` (Orchestrator → Copilot SDK):** A minimal GitHub App installed on your GitHub organization holds **only** `organization_copilot_requests: read`. Because your repositories live in Azure DevOps, the GitHub App needs **zero** GitHub repository permissions. Your service mints a 1-hour `ghs_` token and passes it to `CopilotClient` with `UseLoggedInUser = false`.
3. **Azure DevOps Workload Identity / Scoped Credential (Orchestrator → Target Repos & PRs):** Used solely to `git clone`, `git push`, and call the Azure DevOps Git REST API to open Pull Requests across target projects.

```mermaid
flowchart LR
    subgraph AWS["AWS Bedrock AgentCore Runtime (linux/arm64)"]
        API["Software Factory Orchestrator (.NET FastEndpoints)"]
        SDK["GitHub.Copilot.SDK Runtime"]
        WS["Isolated Ephemeral Workspace (/tmp/factory/runId)"]
        API --> SDK
        SDK --> WS
    end

    SM["AWS Secrets Manager"]
    GHApp["GitHub API (App JWT -> ghs_ 1 hr TTL)"]
    Copilot["GitHub Copilot Backend (Org-Billed)"]
    ADO["Azure DevOps (Other Projects: Git + Pull Requests)"]

    API -->|"1. IAM Role"| SM
    API -->|"2. Mint ghs_ token"| GHApp
    SDK -->|"3. CopilotClient (ghs_)"| Copilot
    API -->|"4. Clone / Push / PR"| ADO
```

> Keeping your GitHub App strictly scoped to `organization_copilot_requests: read`—with zero repo scopes—turns GitHub into a clean, org-billed inference and agent execution plane while Azure DevOps remains your source of truth.

## Clean Architecture Layout for the Orchestrator

Because the orchestrator coordinates external clouds, Git subprocesses, and an agentic runtime, **Clean Architecture** keeps the Spec-Driven Development workflow testable and decoupled from both AWS and GitHub SDK specifics:

```mermaid
flowchart TD
    API["SoftwareFactory.Api (FastEndpoints: GET /ping, POST /invocations)"]
    APP["SoftwareFactory.Application (Spec-Driven Orchestrator + Port Interfaces)"]
    DOM["SoftwareFactory.Domain (SpecTask, RepoTarget, PullRequestResult)"]
    INFRA["SoftwareFactory.Infrastructure (GitHubAppS2STokenProvider, CopilotSdkRunner, AzureDevOpsGitService, AwsSecretsManager)"]

    API --> APP
    INFRA --> APP
    APP --> DOM
    API -.->|"DI wiring only"| INFRA
```

A practical solution layout in your Azure DevOps repository looks like this:

```text
src/
├── SoftwareFactory.Domain/
│   └── Entities/            # SpecTask, TargetRepository, SpecRunResult, PullRequestInfo
├── SoftwareFactory.Application/
│   ├── Abstractions/        # IGitHubAppTokenProvider, ICodingAgentRunner, IAzureDevOpsGitService, ISecretStore
│   └── Workflows/           # RunSpecDrivenFactoryUseCase
├── SoftwareFactory.Infrastructure/
│   ├── Auth/                # GitHubAppS2STokenProvider (JWT -> ghs_ + caching)
│   ├── Copilot/             # CopilotSdkCodingAgentRunner (GitHub.Copilot.SDK)
│   ├── AzureDevOps/         # AzureDevOpsGitService (git CLI + PR REST API)
│   └── Secrets/             # AwsSecretsManagerSecretStore
└── SoftwareFactory.Api/
    ├── Endpoints/           # PingEndpoint (/ping), InvocationsEndpoint (/invocations)
    └── Program.cs           # Kestrel :8080, FastEndpoints, DI registration
```

## End-to-End Spec-Driven Factory Flow

When an upstream trigger (an Azure Boards work item, a spec repo commit, or an API call via `InvokeAgentRuntime`) invokes the orchestrator on AgentCore, each run executes inside an isolated temporary directory and follows a strict **Spec → Plan → Implement → Verify → PR** sequence:

```mermaid
sequenceDiagram
    autonumber
    participant Caller as Trigger / Caller
    participant AC as AgentCore Runtime (.NET FastEndpoints)
    participant SM as AWS Secrets Manager
    participant GH as GitHub API
    participant ADO as Azure DevOps (Target Project)
    participant Cop as GitHub Copilot SDK

    Caller->>AC: POST /invocations (Spec + Target ADO Repo)
    AC->>SM: Fetch GitHub App PEM & ADO Credentials (IAM Role)
    SM-->>AC: Return secrets
    AC->>ADO: git clone target repo into /tmp/factory/{runId}
    AC->>GH: POST /app/installations/{id}/access_tokens (RS256 JWT)
    GH-->>AC: Return installation token (ghs_..., 1 hr TTL)
    AC->>Cop: CopilotClient(GitHubToken=ghs_, UseLoggedInUser=false)
    AC->>Cop: Session(WorkingDirectory=/tmp/factory/{runId}) -> Execute Spec
    Cop-->>AC: Code changes applied in workspace
    AC->>AC: Run build, test & diff gates
    AC->>ADO: git push branch & POST pullrequests API
    ADO-->>AC: Return Pull Request URL
    AC-->>Caller: Return PR URL & verification report
```

## Step 1: Define the Application Ports (Clean Architecture)

Keep `SoftwareFactory.Application` completely unaware of `GitHub.Copilot.SDK`, `Amazon.SecretsManager`, or `git` CLI invocations. Define focused interfaces:

```csharp
namespace SoftwareFactory.Application.Abstractions;

public sealed record GitHubInstallationToken(string Token, DateTimeOffset ExpiresAt);

public interface IGitHubAppTokenProvider
{
    Task<GitHubInstallationToken> GetInstallationTokenAsync(CancellationToken ct);
}

public sealed record CodingAgentRequest(
    string WorkspacePath,
    string SpecMarkdown,
    string Model,
    IReadOnlyList<string> AcceptanceCriteria);

public sealed record CodingAgentResult(
    bool Succeeded,
    string Summary,
    string? ErrorMessage = null);

public interface ICodingAgentRunner
{
    Task<CodingAgentResult> ExecuteSpecAsync(CodingAgentRequest request, CancellationToken ct);
}

public sealed record TargetRepo(
    string Organization,
    string Project,
    string RepositoryName,
    string BaseBranch);

public sealed record PullRequestResult(int PullRequestId, string WebUrl);

public interface IAzureDevOpsGitService
{
    Task<string> CloneAndBranchAsync(TargetRepo repo, string branchName, string workspacePath, CancellationToken ct);
    Task<PullRequestResult> CommitPushAndCreatePrAsync(
        TargetRepo repo,
        string workspacePath,
        string branchName,
        string commitMessage,
        string prTitle,
        string prDescription,
        CancellationToken ct);
}
```

## Step 2: Implement GitHub App S2S Token Minting in C#

In `SoftwareFactory.Infrastructure/Auth/GitHubAppS2STokenProvider.cs`, we sign a short-lived RS256 JWT using the GitHub App's PEM private key (fetched from AWS Secrets Manager) and exchange it for a 1-hour `ghs_` installation token.

Two production details matter here:

- **Clock skew buffer:** Set `iat` 60 seconds in the past so slight clock drift between the AgentCore microVM and GitHub never rejects the JWT.
- **Thread-safe proactive refresh:** Cache the minted `ghs_` token and refresh it when fewer than **10 minutes** remain, using a `SemaphoreSlim` so concurrent invocations don't stampede GitHub's token endpoint.

```csharp
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json.Serialization;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using SoftwareFactory.Application.Abstractions;

namespace SoftwareFactory.Infrastructure.Auth;

public sealed class GitHubAppS2STokenProvider(
    IHttpClientFactory httpClientFactory,
    ISecretStore secretStore) : IGitHubAppTokenProvider
{
    private readonly SemaphoreSlim _lock = new(1, 1);
    private GitHubInstallationToken? _cached;

    public async Task<GitHubInstallationToken> GetInstallationTokenAsync(CancellationToken ct)
    {
        if (_cached is not null && _cached.ExpiresAt > DateTimeOffset.UtcNow.AddMinutes(10))
        {
            return _cached;
        }

        await _lock.WaitAsync(ct);
        try
        {
            if (_cached is not null && _cached.ExpiresAt > DateTimeOffset.UtcNow.AddMinutes(10))
            {
                return _cached;
            }

            var creds = await secretStore.GetGitHubAppCredentialsAsync(ct);
            var jwt = CreateAppJwt(creds.AppId, creds.PrivateKeyPem);

            using var http = httpClientFactory.CreateClient("GitHubApi");
            using var req = new HttpRequestMessage(
                HttpMethod.Post,
                $"app/installations/{creds.InstallationId}/access_tokens");

            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", jwt);
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
            req.Headers.UserAgent.ParseAdd("SoftwareFactory-Orchestrator/1.0");
            req.Headers.Add("X-GitHub-Api-Version", "2022-11-28");

            using var resp = await http.SendAsync(req, ct);
            resp.EnsureSuccessStatusCode();

            var payload = await resp.Content.ReadFromJsonAsync<InstallationTokenResponse>(cancellationToken: ct)
                ?? throw new InvalidOperationException("GitHub returned an empty installation token payload.");

            _cached = new GitHubInstallationToken(payload.Token, payload.ExpiresAt);
            return _cached;
        }
        finally
        {
            _lock.Release();
        }
    }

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

        var handler = new JsonWebTokenHandler();
        return handler.CreateToken(descriptor);
    }

    private sealed record InstallationTokenResponse(
        [property: JsonPropertyName("token")] string Token,
        [property: JsonPropertyName("expires_at")] DateTimeOffset ExpiresAt);
}
```

## Step 3: Wire the GitHub Copilot SDK Runner with S2S Auth

Now wrap `GitHub.Copilot.SDK` behind `ICodingAgentRunner`.

Notice two critical configuration choices for a multi-repo software factory:

1. **Always pass `GitHubToken = installationToken.Token` and `UseLoggedInUser = false`** on `CopilotClientOptions`. That eliminates any silent fallback to ambient environment variables or local developer logins.
2. **Scope `WorkingDirectory` to the isolated cloned repo path** (`/tmp/factory/{runId}`) and spin up a fresh `CopilotClient` per spec run (or recycle it before the 1-hour `ghs_` TTL) so tokens never expire mid-session and file operations stay confined to the cloned repository.

```csharp
using GitHub.Copilot.SDK;
using SoftwareFactory.Application.Abstractions;

namespace SoftwareFactory.Infrastructure.Copilot;

public sealed class CopilotSdkCodingAgentRunner(
    IGitHubAppTokenProvider tokenProvider) : ICodingAgentRunner
{
    public async Task<CodingAgentResult> ExecuteSpecAsync(
        CodingAgentRequest request,
        CancellationToken ct)
    {
        var installationToken = await tokenProvider.GetInstallationTokenAsync(ct);

        var clientOptions = new CopilotClientOptions
        {
            GitHubToken = installationToken.Token,
            UseLoggedInUser = false,
            Cwd = request.WorkspacePath
        };

        await using var client = new CopilotClient(clientOptions);
        await client.StartAsync();

        await using var session = await client.CreateSessionAsync(new SessionConfig
        {
            Model = request.Model,
            WorkingDirectory = request.WorkspacePath,
            // In production, replace ApproveAll with a custom handler that restricts
            // file writes to request.WorkspacePath and denies destructive shell commands.
            OnPermissionRequest = PermissionHandler.ApproveAll
        });

        var prompt = BuildSpecDrivenPrompt(request);
        var response = await session.SendAndWaitAsync(new MessageOptions
        {
            Prompt = prompt
        });

        var content = response?.Data?.Content ?? string.Empty;
        return new CodingAgentResult(Succeeded: true, Summary: content);
    }

    private static string BuildSpecDrivenPrompt(CodingAgentRequest request)
    {
        var criteria = string.Join(
            Environment.NewLine,
            request.AcceptanceCriteria.Select((c, i) => $"{i + 1}. {c}"));

        return $"""
            You are executing a Spec-Driven Development task inside the current repository workspace.

            ## Workflow
            1. Inspect the existing repository architecture, conventions, and test suite.
            2. Derive a concrete implementation plan that satisfies the specification below.
            3. Implement the required code changes and add or update automated tests.
            4. Run the project's build and test commands to verify everything compiles and passes.
            5. Do NOT run git push or create pull requests; the orchestrator handles Git remote operations.

            ## Specification
            {request.SpecMarkdown}

            ## Acceptance Criteria
            {criteria}

            Return a concise summary of the files changed, tests executed, and any assumptions made.
            """;
    }
}
```

> **Guardrail tip:** Keep Git push and PR creation **outside** the Copilot session. Letting the deterministic .NET orchestrator inspect `git status`/`git diff`, run your verification gate, and push the branch gives you a hard policy boundary that the agent cannot bypass.

## Step 4: Clone Other Azure DevOps Projects & Open Pull Requests

Because the orchestrator lives in one Azure DevOps project and modifies repositories in **other** Azure DevOps projects, two things are essential:

1. **Cross-project permissions:** Grant your Azure DevOps service identity (Microsoft Entra service principal or scoped automation credential) **Contribute** and **Contribute to pull requests** permissions on the target repositories/projects—not just the orchestrator's own project.
2. **Never embed credentials in the remote URL:** Pass the Azure DevOps token per Git command using `-c http.extraheader="AUTHORIZATION: ..."` (or a `GIT_ASKPASS` helper) so the secret is never persisted to `.git/config` inside the workspace where an agent tool call could accidentally read it.

```csharp
using System.Diagnostics;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using SoftwareFactory.Application.Abstractions;

namespace SoftwareFactory.Infrastructure.AzureDevOps;

public sealed class AzureDevOpsGitService(
    IHttpClientFactory httpClientFactory,
    ISecretStore secretStore) : IAzureDevOpsGitService
{
    public async Task<string> CloneAndBranchAsync(
        TargetRepo repo,
        string branchName,
        string workspacePath,
        CancellationToken ct)
    {
        var adoToken = await secretStore.GetAzureDevOpsTokenAsync(ct);
        var repoUrl = $"https://dev.azure.com/{repo.Organization}/{Uri.EscapeDataString(repo.Project)}/_git/{Uri.EscapeDataString(repo.RepositoryName)}";

        Directory.CreateDirectory(workspacePath);

        // Pass auth header transiently so the token is never written to .git/config
        await RunGitAsync(workspacePath, adoToken, $"clone --branch {repo.BaseBranch} --single-branch \"{repoUrl}\" .", ct);
        await RunGitAsync(workspacePath, adoToken: null, $"checkout -b {branchName}", ct);

        return workspacePath;
    }

    public async Task<PullRequestResult> CommitPushAndCreatePrAsync(
        TargetRepo repo,
        string workspacePath,
        string branchName,
        string commitMessage,
        string prTitle,
        string prDescription,
        CancellationToken ct)
    {
        var adoToken = await secretStore.GetAzureDevOpsTokenAsync(ct);

        await RunGitAsync(workspacePath, adoToken: null, "config user.name \"Software Factory Bot\"", ct);
        await RunGitAsync(workspacePath, adoToken: null, "config user.email \"software-factory@example.com\"", ct);
        await RunGitAsync(workspacePath, adoToken: null, "add -A", ct);
        await RunGitAsync(workspacePath, adoToken: null, $"commit -m \"{commitMessage.Replace("\"", "\\\"")}\"", ct);
        await RunGitAsync(workspacePath, adoToken, $"push origin HEAD:refs/heads/{branchName}", ct);

        using var http = httpClientFactory.CreateClient("AzureDevOps");
        var prEndpoint = $"https://dev.azure.com/{repo.Organization}/{Uri.EscapeDataString(repo.Project)}/_apis/git/repositories/{Uri.EscapeDataString(repo.RepositoryName)}/pullrequests?api-version=7.1";

        using var req = new HttpRequestMessage(HttpMethod.Post, prEndpoint)
        {
            Content = JsonContent.Create(new
            {
                sourceRefName = $"refs/heads/{branchName}",
                targetRefName = $"refs/heads/{repo.BaseBranch}",
                title = prTitle,
                description = prDescription
            })
        };

        // Use "Bearer" for Microsoft Entra OAuth tokens, or "Basic" (empty username + PAT) for scoped PATs
        req.Headers.Authorization = BuildAdoAuthHeader(adoToken);

        using var resp = await http.SendAsync(req, ct);
        resp.EnsureSuccessStatusCode();

        var created = await resp.Content.ReadFromJsonAsync<AdoPullRequestResponse>(cancellationToken: ct)
            ?? throw new InvalidOperationException("Failed to deserialize Azure DevOps PR response.");

        var prUrl = $"https://dev.azure.com/{repo.Organization}/{Uri.EscapeDataString(repo.Project)}/_git/{Uri.EscapeDataString(repo.RepositoryName)}/pullrequest/{created.PullRequestId}";
        return new PullRequestResult(created.PullRequestId, prUrl);
    }

    private static AuthenticationHeaderValue BuildAdoAuthHeader(AzureDevOpsToken token) =>
        token.IsEntraBearer
            ? new AuthenticationHeaderValue("Bearer", token.Value)
            : new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.ASCII.GetBytes($":{token.Value}")));

    private static async Task RunGitAsync(string cwd, AzureDevOpsToken? adoToken, string args, CancellationToken ct)
    {
        var fullArgs = adoToken is null
            ? args
            : $"-c http.extraheader=\"AUTHORIZATION: {BuildAdoAuthHeader(adoToken)}\" {args}";

        var psi = new ProcessStartInfo("git", fullArgs)
        {
            WorkingDirectory = cwd,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false
        };

        using var process = Process.Start(psi) ?? throw new InvalidOperationException("Unable to start git process.");
        var stderr = await process.StandardError.ReadToEndAsync(ct);
        await process.WaitForExitAsync(ct);

        if (process.ExitCode != 0)
        {
            // Never include fullArgs in exception messages to avoid leaking auth headers
            throw new InvalidOperationException($"Git command failed (exit {process.ExitCode}): {stderr}");
        }
    }

    private sealed record AdoPullRequestResponse(int PullRequestId);
}
```

## Step 5: Expose the AgentCore HTTP Contract with FastEndpoints

Amazon Bedrock AgentCore Runtime's **HTTP protocol** requires two endpoints on port **`8080`**:

- `GET /ping` returning `{"status": "Healthy"}` (or `{"status": "HealthyBusy"}` while executing a long-running spec task so AgentCore doesn't terminate an active microVM during scale-in).
- `POST /invocations` as the main entrypoint called via `InvokeAgentRuntime`.

FastEndpoints makes implementing this contract crisp and strongly typed:

```csharp
using FastEndpoints;
using SoftwareFactory.Application.Abstractions;
using SoftwareFactory.Application.Workflows;

namespace SoftwareFactory.Api.Endpoints;

public sealed class PingEndpoint(IFactoryActivityTracker activityTracker) : EndpointWithoutRequest
{
    public override void Configure()
    {
        Get("/ping");
        AllowAnonymous(); // AgentCore Runtime invokes /ping internally for health checks
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var status = activityTracker.HasActiveRuns ? "HealthyBusy" : "Healthy";
        await Send.OkAsync(new { status }, ct);
    }
}

public sealed record SpecInvocationRequest(
    string SpecId,
    string SpecMarkdown,
    IReadOnlyList<string> AcceptanceCriteria,
    string AdoOrganization,
    string AdoProject,
    string RepositoryName,
    string BaseBranch,
    string Model = "gpt-5");

public sealed record SpecInvocationResponse(
    string SpecId,
    int PullRequestId,
    string PullRequestUrl,
    string AgentSummary);

public sealed class InvocationsEndpoint(
    RunSpecDrivenFactoryUseCase useCase,
    IFactoryActivityTracker activityTracker)
    : Endpoint<SpecInvocationRequest, SpecInvocationResponse>
{
    public override void Configure()
    {
        Post("/invocations");
        AllowAnonymous(); // Inbound auth is enforced by AgentCore's --authorizer-configuration
    }

    public override async Task HandleAsync(SpecInvocationRequest req, CancellationToken ct)
    {
        using var _ = activityTracker.BeginRun(req.SpecId);

        var target = new TargetRepo(
            req.AdoOrganization,
            req.AdoProject,
            req.RepositoryName,
            req.BaseBranch);

        var result = await useCase.ExecuteAsync(req.SpecId, req.SpecMarkdown, req.AcceptanceCriteria, target, req.Model, ct);

        await Send.OkAsync(
            new SpecInvocationResponse(req.SpecId, result.PullRequest.PullRequestId, result.PullRequest.WebUrl, result.Summary),
            ct);
    }
}
```

And in `Program.cs`, bind Kestrel to `0.0.0.0:8080`, wire up AWS Secrets Manager + Clean Architecture services, and register FastEndpoints:

```csharp
using Amazon.SecretsManager;
using FastEndpoints;
using SoftwareFactory.Application;
using SoftwareFactory.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://0.0.0.0:8080");

builder.Services.AddFastEndpoints();
builder.Services.AddAWSService<IAmazonSecretsManager>();
builder.Services.AddHttpClient("GitHubApi", c => c.BaseAddress = new Uri("https://api.github.com/"));
builder.Services.AddHttpClient("AzureDevOps");

builder.Services.AddApplicationServices();
builder.Services.AddInfrastructureServices(builder.Configuration);

var app = builder.Build();
app.UseFastEndpoints();

app.Run();
```

## Step 6: Containerize for AWS Bedrock AgentCore Runtime (`linux/arm64`)

AgentCore Runtime runs on **AWS Graviton (`linux/arm64`)**—an `x86_64` image will fail to start. Your container image also needs:

- The .NET runtime (or SDK if the agent runs `dotnet build` / `dotnet test` inside the workspace).
- `git` (for cloning/pushing Azure DevOps repos).
- Any tooling required by the Copilot SDK runtime CLI.
- A non-root user and clean `SIGTERM` handling.

```dockerfile
# Build stage (cross-compile or build natively on arm64)
FROM --platform=linux/arm64 mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src
COPY . .
RUN dotnet publish src/SoftwareFactory.Api/SoftwareFactory.Api.csproj \
    -c Release \
    -r linux-arm64 \
    --self-contained false \
    -o /app/publish

# Runtime stage (SDK image included if the factory runs `dotnet test` on cloned .NET repos)
FROM --platform=linux/arm64 mcr.microsoft.com/dotnet/sdk:9.0 AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /app/publish .

ENV ASPNETCORE_URLS=http://0.0.0.0:8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "SoftwareFactory.Api.dll"]
```

### Deploying to AgentCore Runtime Safely

When creating the AgentCore Runtime in AWS:

1. **Push the `linux/arm64` image to Amazon ECR.**
2. **Store secrets in AWS Secrets Manager—never in `--environment-variables`.** Environment variables are visible via `get-agent-runtime`. Pass only non-sensitive secret ARNs or names (e.g., `SECRET_GITHUB_APP_ARN`, `SECRET_ADO_TOKEN_ARN`), and grant the Runtime's IAM execution role least-privilege `secretsmanager:GetSecretValue` (plus `kms:Decrypt` if using a customer-managed KMS key).
3. **Lock down the execution role trust policy** with `aws:SourceAccount` and `aws:SourceArn` conditions for confused-deputy protection.
4. **Configure `--protocol-configuration '{"serverProtocol":"HTTP"}'`, VPC networking, and an authorizer** (`--authorizer-configuration`) so the runtime endpoint is never publicly exposed without authentication.
5. **Encrypt CloudWatch Logs with KMS** and ensure neither your .NET logger nor Git error handlers ever print `ghs_` tokens, PEM keys, or Azure DevOps auth headers to stdout/stderr.

```bash
aws bedrock-agentcore-control create-agent-runtime \
  --agent-runtime-name software-factory-orchestrator \
  --agent-runtime-artifact '{"containerConfiguration":{"containerUri":"<account-id>.dkr.ecr.<region>.amazonaws.com/software-factory:latest"}}' \
  --role-arn arn:aws:iam::<account-id>:role/SoftwareFactoryAgentCoreRole \
  --protocol-configuration '{"serverProtocol":"HTTP"}' \
  --network-configuration '{"networkMode":"VPC","networkModeConfig":{"subnets":["subnet-..."],"securityGroups":["sg-..."]}}' \
  --authorizer-configuration '{"customJWTAuthorizer":{"discoveryUrl":"https://.../.well-known/openid-configuration","allowedAudience":["software-factory"]}}' \
  --environment-variables '{"SECRET_GITHUB_APP_ARN":"arn:aws:secretsmanager:...","SECRET_ADO_TOKEN_ARN":"arn:aws:secretsmanager:..."}'
```

Then create the Runtime Endpoint (`create-agent-runtime-endpoint`) and wait until its status transitions to `READY` and `/ping` passes health checks.

## Production Hardening Checklist

Before unleashing a software factory across real Azure DevOps projects, lock down these five operational details:

1. **Always clean up `/tmp/factory/{runId}` in a `finally` block:** AgentCore microVMs can be reused across invocations within a session or warm pool; deleting each run's cloned repository prevents disk exhaustion and cross-project file leakage.
2. **Restrict `OnPermissionRequest` in `SessionConfig`:** Replace `PermissionHandler.ApproveAll` with a workspace-scoped policy handler that allows reads/writes strictly under `/tmp/factory/{runId}` and blocks access to environment secrets or arbitrary network exfiltration.
3. **Handle long-running specs cleanly:** Report `HealthyBusy` from `GET /ping` while a spec run is active, and check token remaining lifetime before starting multi-stage SDD loops (e.g., Plan → Implement → Fix Test Failures) so a 45-minute build/test cycle never hits the 60-minute `ghs_` cliff mid-run.
4. **Enforce deterministic quality gates before pushing:** Run `dotnet build`, `dotnet test`, and a diff-size/path allowlist check in `RunSpecDrivenFactoryUseCase`. If verification fails, feed the failure output back into a bounded retry loop (e.g., max 2–3 iterations) before failing cleanly rather than opening a broken PR.
5. **Keep PRs auditable:** Include the Spec ID, acceptance criteria checklist, model used, and verification output in the Azure DevOps Pull Request description—and require human review via Azure DevOps branch policies before merge.

## Wrapping Up

Separating **compute identity (AWS IAM)**, **agentic execution identity (GitHub App S2S `ghs_` token)**, and **repository identity (Azure DevOps service credential)** lets you run a clean, multi-cloud **Spec-Driven Software Factory** without ever putting a human developer's token inside a container.

With FastEndpoints serving AgentCore's `/ping` and `/invocations` contract and Clean Architecture isolating the Copilot SDK, Secrets Manager, and Azure DevOps adapters behind clear ports, every piece stays testable, swappable, and safe to operate at scale.
