# Gemini / Antigravity Project Instructions

Follow the canonical repository instructions in [AGENTS.md](./AGENTS.md) for all tasks in this Jekyll blog (`emperoar.github.io`).

## Mandatory Blog & Tutorial Article Rules (Quick Summary)

Whenever you write or substantially update any blog post or tutorial article in `_posts/`:

1. **Always add an Archie-style comic on top:**
   - Generate a classic vintage Archie Comics-style 2- or 3-panel comic strip illustrating the article's core idea and save it to `assets/images/posts/<slug>-comic.jpg` (or `.png` / `.webp`).
   - Set `image: /assets/images/posts/<slug>-comic.jpg` in YAML front matter.
   - Embed it immediately after front matter using `{% include figure.html src="/assets/images/posts/<slug>-comic.jpg" alt="Archie-style comic strip ..." caption="..." %}`.
   - If image generation is unavailable in your environment, keep the front matter + `figure.html` placeholder and provide a ready-to-use Archie-style comic generation prompt.

2. **Always add Mermaid diagrams:**
   - Include at least one fenced ```` ```mermaid ```` diagram (`flowchart`, `sequenceDiagram`, etc.) explaining architectures, workflows, or decisions.
   - Quote labels with special characters, avoid raw HTML (`securityLevel: "strict"`), and avoid hardcoded light/dark colors so the site's theme-aware Mermaid v11 renderer works cleanly.

3. **Always add documentation & source links at the bottom:**
   - End every post with a `## Documentation & Sources` section containing verified, annotated links to official documentation, repositories, and referenced articles (grouped under `###` subheadings when covering multiple technologies).

See [AGENTS.md](./AGENTS.md) for full front matter, Liquid escaping (`{% raw %}`), and pre-finish checklist details.
