# Coding Agent Instructions (`emperoar.github.io`)

This repository is the Jekyll source for **EmpeRoar** (`https://emperoar.github.io`), a technical blog covering AI, Agentic Engineering, software engineering, deep technical systems, and robotics.

All coding agents (Gemini / Antigravity, Claude Code, GitHub Copilot, Codex, Cursor, etc.) MUST follow these instructions whenever writing, drafting, or substantially updating any blog post or tutorial article in `_posts/`.

---

## Mandatory Rules for Every Blog Post & Tutorial Article

Every article written in `_posts/YYYY-MM-DD-<slug>.md` **MUST** include all three of the following elements without exception:

### 1. Archie-Style Comic Strip at the Top
- **Placement:** Place the comic immediately after the YAML front matter (`---`), before the opening paragraph of the article.
- **Visual Style:** Classic vintage **Archie Comics** editorial illustration style—clean black ink linework, warm retro flat/halftone comic colors, expressive cartoon characters, speech bubbles, crisp panel borders (typically a 2- or 3-panel horizontal strip), and a punchy comic title banner that humorously captures the article's core technical theme or tradeoff.
- **Asset Location:** Save the comic image in `assets/images/posts/<slug>-comic.jpg` (or `.png` / `.webp`).
- **Front Matter:** Set `image: /assets/images/posts/<slug>-comic.jpg` in the YAML front matter so `jekyll-seo-tag` uses it for Open Graph and social previews.
- **Markdown Embed:** Embed it using the site's `figure.html` include with rich, descriptive `alt` text and a concise `caption`:
  ```liquid
  {% include figure.html src="/assets/images/posts/<slug>-comic.jpg" alt="Archie-style two-panel comic strip titled '...' showing ..." caption="Short punchy caption tying the comic gag to the article's main takeaway." %}
  ```
- **If you have an image generation tool/subagent:** Generate the Archie-style comic image directly and save it to `assets/images/posts/<slug>-comic.jpg` before finishing.
- **If you do NOT have an image generation tool:** Do **not** omit the comic block. Still add the `image:` front matter field and the `{% include figure.html ... %}` block at the top of the post with the target path, and provide a complete, copy-pasteable Archie-style comic image prompt (title banner, panel-by-panel scene description, characters, speech bubbles, and visual details) in your final response so the author can generate and save the image.

### 2. Mermaid Diagrams Throughout the Article
- **Requirement:** Every blog post or tutorial MUST include **at least one** Mermaid diagram (and more for multi-step tutorials or architecture deep dives) to visualize system architectures, authentication/request flows, state transitions, or decision trees.
- **Format:** Use standard fenced ```` ```mermaid ```` code blocks. The site automatically loads Mermaid v11 (`assets/js/main.js`) and re-renders diagrams dynamically when the reader switches between dark and light themes.
- **Preferred Diagram Types:**
  - `flowchart LR` / `flowchart TD` (system architecture, CI/CD pipelines, decision trees)
  - `sequenceDiagram` (API calls, auth handshakes, multi-service lifecycles)
  - `stateDiagram-v2`, `classDiagram`, or `erDiagram` when appropriate
- **Mermaid Syntax Safety Rules:**
  - Always quote node labels containing parentheses, brackets, colons, slashes, or special characters:
    ```mermaid
    flowchart LR
        API["API (:8080 /ping & /invocations)"] --> SDK["Copilot SDK (UseLoggedInUser = false)"]
    ```
  - Do **not** use raw HTML tags inside labels (`securityLevel: "strict"` is enabled in `assets/js/main.js`).
  - Do **not** hardcode light-only or dark-only inline `style` colors—let the site's built-in light/dark Mermaid theme variables style the diagram.

### 3. Documentation & Source Links at the Bottom
- **Placement:** Every blog post or tutorial MUST end with a `## Documentation & Sources` section as the **final section** of the article.
- **Content:** List the official documentation, specifications, SDK/tool repositories, RFCs, or external articles referenced in or supporting the post.
- **Grouping & Format:** Group links under `### <Platform or Topic>` subheadings when covering multiple technologies. Include a concise one-line description after each link explaining what it covers:
  ```markdown
  ## Documentation & Sources

  ### <Topic / Platform>
  - [Official Documentation Title](https://example.com/docs/page) — Brief description of what this reference verifies or explains.
  ```
- **Verification:** Only link to real, authoritative, verified URLs—never invent or guess URLs. For internal links to other posts on this blog, use Jekyll's `relative_url` filter (`{{ '/blog/YYYY/MM/DD/slug/' | relative_url }}`).

---

## Jekyll Blog & Repository Conventions

- **Post file path:** `_posts/YYYY-MM-DD-<slug>.md`
- **YAML Front Matter Template:**
  ```yaml
  ---
  layout: post
  title: "Clear, Specific Article or Tutorial Title"
  subtitle: "One-to-two sentence summary expanding on what the reader will learn or build."
  date: YYYY-MM-DD HH:MM:SS +0800
  categories: [Agentic Engineering]
  tags: [ai, agentic-engineering, relevant-topic]
  image: /assets/images/posts/<slug>-comic.jpg
  excerpt: "Crisp summary shown in post cards and client-side search."
  ---
  ```
- **Liquid Escaping:** Wrap any code snippet containing double curly braces (`{{ ... }}` such as Docker `--format='{{.Architecture}}'` or GitHub Actions `${{ secrets.FOO }}`) in `{% raw %}...{% endraw %}` so Jekyll's Liquid parser does not corrupt or fail the build.
- **GitHub Pages Compatibility:** Use only GitHub Pages-supported Jekyll plugins already configured in `_config.yml` (`jekyll-feed`, `jekyll-seo-tag`, `jekyll-sitemap`).
- **Verification (when Ruby/Bundler is available):** Run `bundle exec jekyll build` to verify there are no Liquid or Markdown build errors.

---

## Pre-Finish Checklist for Blog / Tutorial Articles

Before completing any blog post or tutorial task, verify:
1. [ ] **Top:** Archie-style comic image is placed in `assets/images/posts/`, referenced in front matter `image:`, and embedded immediately below front matter via `{% include figure.html ... %}` (or image prompt + placeholder provided if image generation is unavailable).
2. [ ] **Body:** At least one valid, theme-safe `mermaid` diagram is included using fenced ```` ```mermaid ```` blocks with quoted labels and no raw HTML.
3. [ ] **Bottom:** A `## Documentation & Sources` section appears at the very end of the post with verified, annotated links to official docs and referenced articles.
4. [ ] **Build Hygiene:** Front matter is complete, internal links use `relative_url`, and any literal `{{ ... }}` in code blocks is wrapped in `{% raw %}...{% endraw %}`.
