---
applyTo: "_posts/**/*.md"
---

# Blog Post & Tutorial Authoring Rules

Every blog post or tutorial article in `_posts/` MUST satisfy all of the following requirements (see `AGENTS.md` for full details):

1. **Archie-Style Comic on Top:**
   - Set `image: /assets/images/posts/<slug>-comic.jpg` in YAML front matter.
   - Place `{% include figure.html src="/assets/images/posts/<slug>-comic.jpg" alt="Archie-style comic strip ..." caption="..." %}` immediately after the YAML front matter before the intro paragraph.
   - Generate the vintage Archie Comics-style 2- or 3-panel comic image into `assets/images/posts/` if image generation is available; otherwise provide a complete Archie-style image generation prompt in your response.

2. **Mermaid Diagrams:**
   - Include at least one fenced ```` ```mermaid ```` diagram (`flowchart LR`/`TD`, `sequenceDiagram`, etc.) visualizing the architecture, workflow, or decision tree.
   - Quote labels with special characters (`(`, `)`, `:`, `/`, `[`, `]`), avoid raw HTML tags, and avoid hardcoded light/dark colors.

3. **Documentation & Sources at the Bottom:**
   - End the article with `## Documentation & Sources` containing verified, annotated Markdown links to official documentation, repositories, and referenced articles (grouped with `###` subheadings when appropriate). Never fabricate URLs.

4. **Jekyll Safety:**
   - Wrap literal `{{ ... }}` inside code snippets with `{% raw %}...{% endraw %}`.
   - Use `relative_url` for internal blog links.
