# EmpeRoar — AI & Agentic Engineering Blog

A Jekyll web app hosted on GitHub Pages at [https://emperoar.github.io](https://emperoar.github.io), chronicling my journey through **AI & Agentic Engineering**, software engineering in the Agentic Era, **hard stuffs**, and **robotics**.

## Features

- **100% GitHub Pages native** — uses only GitHub Pages-supported Jekyll plugins (`jekyll-feed`, `jekyll-seo-tag`, `jekyll-sitemap`) and built-in Sass compilation.
- **Instant Client-Side Search (`Ctrl+K` / `Cmd+K`)** — backed by a Jekyll-generated `/search.json` index.
- **Interactive Topic & Tag Filtering** — filter posts dynamically on the home and blog pages without page reloads.
- **Dark & Light Themes** — respects system preference with a persistent toggle and zero flash of unstyled theme.
- **Article UX** — automatic reading time, auto-generated Table of Contents with active heading tracking, Rouge syntax highlighting, one-click code copy buttons, and theme-aware Mermaid diagrams.
- **SEO & Syndication** — RSS/Atom feed (`/feed.xml`), XML sitemap (`/sitemap.xml`), and Open Graph / Twitter Card metadata.

## Structure

```text
.
├── _config.yml           # Site metadata, kramdown/rouge & plugin config
├── _includes/            # Reusable partials (head, header, footer, post-card, search-modal)
├── _layouts/             # Page templates (default, home, post, page)
├── _posts/               # Blog entries (YYYY-MM-DD-slug.md)
├── _sass/                # Modular SCSS styles (variables, base, layout, components, syntax)
├── assets/
│   ├── css/main.scss     # Main stylesheet entry point
│   └── js/main.js        # Search, theme toggle, TOC, filtering, copy-code
├── index.md              # Landing page
├── blog.html             # Filterable blog archive
├── topics.html           # Auto-generated tags & categories index
├── about.md              # About page
├── search.json           # Liquid-generated search index
├── 404.html              # Custom 404 page
└── Gemfile               # Local development dependencies matching GitHub Pages
```

## Writing a New Post

Create a new Markdown file inside `_posts/` named `YYYY-MM-DD-your-post-slug.md`:

```markdown
---
layout: post
title: "Your Post Title"
date: 2026-12-30 09:00:00 +0800
categories: [Agentic Engineering]
tags: [ai, agents, software-engineering]
image: /assets/images/posts/your-cover.png
excerpt: "A crisp one-line summary shown in post cards and search."
---

Your content here...
```

## Adding Images to Posts

1. Place your image (`.png`, `.jpg`, `.webp`, or `.svg`) in `assets/images/posts/`.
2. Reference it in your post using either:

   **Standard Markdown** (quickest):
   ```markdown
   ![Alt text describing the image]({{ '/assets/images/posts/my-image.png' | relative_url }})
   ```

   **Captioned figure include** (adds a styled `<figure>` + `<figcaption>`):
   ```liquid
   {% include figure.html src="/assets/images/posts/my-image.png" alt="Alt text" caption="Optional caption below the image." %}
   ```
3. *(Optional)* Add `image: /assets/images/posts/my-image.png` in the post's front matter so `jekyll-seo-tag` uses it for Open Graph / social link previews.

## Adding Mermaid Diagrams

Use standard fenced `mermaid` code blocks in any post or draft—Mermaid is loaded automatically on pages that contain diagrams and re-renders to match the active dark/light theme:

````markdown
```mermaid
flowchart LR
    A["Client"] --> B["Server"]
```
````

## Running Locally

Requires Ruby and Bundler:

```bash
bundle install
bundle exec jekyll serve --livereload
```

Then open [http://localhost:4000](http://localhost:4000).

## Deployment

Push to the `main` branch. GitHub Pages automatically builds and publishes the site to `https://emperoar.github.io`.
