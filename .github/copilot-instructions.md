# GitHub Copilot Repository Instructions (`emperoar.github.io`)

This repository is the Jekyll source for **EmpeRoar** (`https://emperoar.github.io`). Full canonical instructions live in [AGENTS.md](../AGENTS.md).

## Mandatory Rules When Writing Blog Posts or Tutorial Articles

Whenever creating or substantially editing any blog post or tutorial article in `_posts/YYYY-MM-DD-<slug>.md`, you **MUST** include all three of the following:

1. **Archie-Style Comic Strip on Top**
   - Immediately after the YAML front matter (`---`) and before the opening paragraph, embed a classic vintage **Archie Comics**-style 2- or 3-panel comic strip illustrating the article's core concept.
   - Reference the asset path `assets/images/posts/<slug>-comic.jpg` (or `.png` / `.webp`) in both the YAML front matter (`image: /assets/images/posts/<slug>-comic.jpg`) and the top include:
     ```liquid
     {% include figure.html src="/assets/images/posts/<slug>-comic.jpg" alt="Archie-style comic strip titled '...' showing ..." caption="Concise caption connecting the comic to the post." %}
     ```
   - If you have an image generation tool, generate and save the Archie-style comic image to `assets/images/posts/<slug>-comic.jpg`. If you cannot generate images, still include the front matter `image:` and `figure.html` block at the top and output a detailed, ready-to-use Archie-style comic image generation prompt (title banner, panel breakdown, characters, speech bubbles, and visual details).

2. **Mermaid Diagrams in the Body**
   - Always include **at least one** fenced ```` ```mermaid ```` diagram (`flowchart LR`, `flowchart TD`, `sequenceDiagram`, etc.) explaining the architecture, request/auth flow, or decision logic.
   - Mermaid v11 is loaded automatically by `assets/js/main.js` with light/dark theme support and `securityLevel: "strict"`.
   - Always quote node labels containing parentheses, colons, brackets, or slashes (e.g., `API["API (:8080 /ping)"]`), avoid raw HTML inside labels, and do not hardcode light/dark inline colors.

3. **Documentation & Source Links at the Bottom**
   - Always finish the article with a `## Documentation & Sources` section as the **final section** at the bottom of the post.
   - Include real, verified links to official documentation, SDK repositories, specs, or referenced articles—grouped under `### <Platform / Topic>` subheadings when multiple technologies are covered, each with a brief one-line description. Never invent or guess URLs.

## Jekyll & Markdown Conventions

- **Filename:** `_posts/YYYY-MM-DD-<slug>.md`
- **Front Matter:** Include `layout: post`, `title`, `subtitle`, `date` (`+0800`), `categories`, `tags`, `image`, and `excerpt`.
- **Liquid Escaping:** Wrap literal double curly braces (`{{ ... }}`) inside code blocks with `{% raw %}...{% endraw %}` so Jekyll builds cleanly.
- **Internal Links:** Use `{{ '/blog/...' | relative_url }}` for links to other posts on this site.
