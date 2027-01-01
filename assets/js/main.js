(function () {
  "use strict";

  // 1. Theme toggle
  var themeToggleBtn = document.getElementById("theme-toggle-btn");
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", function () {
      var current = document.documentElement.getAttribute("data-theme") || "dark";
      var next = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem("emperoar-theme", next);
      } catch (e) {
        // Ignore storage restrictions
      }
      document.dispatchEvent(new CustomEvent("emperoar:theme-change", { detail: { theme: next } }));
    });
  }

  // 2. Mobile navigation menu toggle
  var menuToggleBtn = document.getElementById("menu-toggle-btn");
  var siteNav = document.getElementById("site-nav");
  if (menuToggleBtn && siteNav) {
    menuToggleBtn.addEventListener("click", function () {
      var isOpen = siteNav.classList.toggle("is-open");
      menuToggleBtn.setAttribute("aria-expanded", String(isOpen));
    });
  }

  // 3. Command-K Search Modal
  var searchModal = document.getElementById("search-modal");
  var searchOpenBtn = document.getElementById("search-open-btn");
  var searchInput = document.getElementById("search-input");
  var searchResults = document.getElementById("search-results");
  var searchIndex = null;
  var searchLoading = false;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadSearchIndex() {
    if (searchIndex !== null || searchLoading) return Promise.resolve(searchIndex);
    searchLoading = true;
    var url = document.body.getAttribute("data-search-url") || "/search.json";
    return fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error("Failed to load search index");
        return res.json();
      })
      .then(function (data) {
        searchIndex = Array.isArray(data) ? data : [];
        searchLoading = false;
        return searchIndex;
      })
      .catch(function () {
        searchIndex = [];
        searchLoading = false;
        return searchIndex;
      });
  }

  function renderSearchResults(query) {
    if (!searchResults) return;
    var q = (query || "").trim().toLowerCase();
    if (!q) {
      searchResults.innerHTML = '<p class="search-hint">Type to search across titles, tags, and content.</p>';
      return;
    }

    if (!searchIndex) {
      searchResults.innerHTML = '<p class="search-hint">Loading index...</p>';
      return;
    }

    var terms = q.split(/\s+/).filter(Boolean);
    var scored = searchIndex
      .map(function (item) {
        var title = (item.title || "").toLowerCase();
        var tags = (item.tags || []).join(" ").toLowerCase();
        var categories = (item.categories || []).join(" ").toLowerCase();
        var excerpt = (item.excerpt || "").toLowerCase();
        var content = (item.content || "").toLowerCase();
        var score = 0;

        for (var i = 0; i < terms.length; i++) {
          var t = terms[i];
          var matched = false;
          if (title.indexOf(t) !== -1) {
            score += 10;
            matched = true;
          }
          if (tags.indexOf(t) !== -1 || categories.indexOf(t) !== -1) {
            score += 6;
            matched = true;
          }
          if (excerpt.indexOf(t) !== -1) {
            score += 3;
            matched = true;
          }
          if (content.indexOf(t) !== -1) {
            score += 1;
            matched = true;
          }
          if (!matched) {
            score = 0;
            break;
          }
        }
        return { item: item, score: score };
      })
      .filter(function (entry) {
        return entry.score > 0;
      })
      .sort(function (a, b) {
        return b.score - a.score;
      });

    if (scored.length === 0) {
      searchResults.innerHTML = '<p class="search-hint">No matching entries found for "' + escapeHtml(query) + '".</p>';
      return;
    }

    searchResults.innerHTML = scored
      .slice(0, 10)
      .map(function (entry) {
        var p = entry.item;
        var tagsText = (p.tags || []).map(function (t) { return "#" + t; }).join(" ");
        return (
          '<a class="search-result-item" href="' + escapeHtml(p.url) + '">' +
          '<p class="search-result-title">' + escapeHtml(p.title) + "</p>" +
          '<div class="search-result-meta">' + escapeHtml(p.date) + (tagsText ? " &middot; " + escapeHtml(tagsText) : "") + "</div>" +
          '<p class="search-result-excerpt">' + escapeHtml(p.excerpt) + "</p>" +
          "</a>"
        );
      })
      .join("");
  }

  function openSearch() {
    if (!searchModal || !searchInput) return;
    searchModal.hidden = false;
    document.body.style.overflow = "hidden";
    searchInput.focus();
    loadSearchIndex().then(function () {
      renderSearchResults(searchInput.value);
    });
  }

  function closeSearch() {
    if (!searchModal) return;
    searchModal.hidden = true;
    document.body.style.overflow = "";
  }

  if (searchOpenBtn && searchModal) {
    searchOpenBtn.addEventListener("click", openSearch);

    var closeEls = searchModal.querySelectorAll("[data-search-close]");
    closeEls.forEach(function (el) {
      el.addEventListener("click", closeSearch);
    });

    if (searchInput) {
      searchInput.addEventListener("input", function () {
        renderSearchResults(searchInput.value);
      });
    }

    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (searchModal.hidden) {
          openSearch();
        } else {
          closeSearch();
        }
      } else if (e.key === "Escape" && !searchModal.hidden) {
        closeSearch();
      }
    });
  }

  // 4. Blog page interactive tag/category filter
  var filterButtons = document.querySelectorAll("[data-filter]");
  var filterableCards = document.querySelectorAll("#blog-posts-grid .post-card");
  var filterCountEl = document.getElementById("filter-count");

  if (filterButtons.length > 0 && filterableCards.length > 0) {
    filterButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var selected = btn.getAttribute("data-filter");
        filterButtons.forEach(function (b) {
          b.classList.toggle("is-active", b === btn);
          b.setAttribute("aria-pressed", String(b === btn));
        });

        var visibleCount = 0;
        filterableCards.forEach(function (card) {
          var tags = (card.getAttribute("data-tags") || "").split(/\s+/);
          var cats = (card.getAttribute("data-categories") || "").split(/\s+/);
          var matches = selected === "all" || tags.indexOf(selected) !== -1 || cats.indexOf(selected) !== -1;
          card.style.display = matches ? "" : "none";
          if (matches) visibleCount++;
        });

        if (filterCountEl) {
          filterCountEl.textContent =
            "Showing " + visibleCount + " " + (visibleCount === 1 ? "entry" : "entries");
        }
      });
    });
  }

  // 5. Auto-generated Table of Contents for posts
  var postContent = document.getElementById("post-content");
  var tocAside = document.getElementById("post-toc-aside");
  var tocNav = document.getElementById("post-toc");
  var postLayout = document.querySelector(".post-body-layout");

  if (postContent && tocAside && tocNav && postLayout) {
    var headings = postContent.querySelectorAll("h2, h3");
    if (headings.length >= 2) {
      var tocLinks = [];
      headings.forEach(function (h, idx) {
        if (!h.id) {
          h.id = "section-" + idx + "-" + h.textContent.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
        }
        var link = document.createElement("a");
        link.href = "#" + h.id;
        link.textContent = h.textContent;
        if (h.tagName.toLowerCase() === "h3") {
          link.className = "toc-sub";
        }
        tocNav.appendChild(link);
        tocLinks.push({ id: h.id, el: link });
      });

      tocAside.hidden = false;
      postLayout.classList.add("has-toc");

      if ("IntersectionObserver" in window) {
        var observer = new IntersectionObserver(
          function (entries) {
            entries.forEach(function (entry) {
              if (entry.isIntersecting) {
                tocLinks.forEach(function (item) {
                  item.el.classList.toggle("is-active", item.id === entry.target.id);
                });
              }
            });
          },
          { rootMargin: "-80px 0px -70% 0px", threshold: 0.1 }
        );
        headings.forEach(function (h) {
          observer.observe(h);
        });
      }
    }
  }

  // 6. Mermaid diagrams (progressive enhancement for ```mermaid blocks)
  var mermaidEntries = [];
  var mermaidContainers = document.querySelectorAll(
    "div.language-mermaid, pre > code.language-mermaid"
  );

  mermaidContainers.forEach(function (el) {
    if (el.closest('[data-mermaid-processed="true"]')) return;
    var target = el.tagName.toLowerCase() === "code" ? el.parentElement : el;
    if (!target || target.dataset.mermaidProcessed === "true") return;

    var codeEl = el.tagName.toLowerCase() === "code" ? el : el.querySelector("code");
    var source = (codeEl ? codeEl.textContent : el.textContent || "").trim();
    if (!source) return;

    target.dataset.mermaidProcessed = "true";

    var wrapper = document.createElement("div");
    wrapper.className = "mermaid-diagram";
    wrapper.setAttribute("role", "img");
    wrapper.setAttribute("aria-label", "Mermaid diagram");

    mermaidEntries.push({
      source: source,
      original: target,
      wrapper: wrapper,
      mounted: false,
    });
  });

  function getMermaidConfig(theme) {
    var isLight = theme === "light";
    return {
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      themeVariables: isLight
        ? {
            darkMode: false,
            background: "#ffffff",
            primaryColor: "#e0f2fe",
            primaryTextColor: "#0f172a",
            primaryBorderColor: "#0284c7",
            secondaryColor: "#eef2ff",
            secondaryTextColor: "#0f172a",
            secondaryBorderColor: "#4f46e5",
            tertiaryColor: "#f1f5f9",
            tertiaryTextColor: "#0f172a",
            tertiaryBorderColor: "#cbd5e1",
            lineColor: "#475569",
            textColor: "#0f172a",
            mainBkg: "#ffffff",
            nodeBorder: "#0284c7",
            clusterBkg: "#f8fafc",
            clusterBorder: "#cbd5e1",
            actorBkg: "#f1f5f9",
            actorBorder: "#0284c7",
            actorTextColor: "#0f172a",
            actorLineColor: "#94a3b8",
            signalColor: "#334155",
            signalTextColor: "#0f172a",
            labelBoxBkgColor: "#f8fafc",
            labelBoxBorderColor: "#cbd5e1",
            labelTextColor: "#0f172a",
            noteBkgColor: "#e0f2fe",
            noteBorderColor: "#0284c7",
            noteTextColor: "#0f172a",
            edgeLabelBackground: "#ffffff",
          }
        : {
            darkMode: true,
            background: "#0d1320",
            primaryColor: "#131c2e",
            primaryTextColor: "#e6edf7",
            primaryBorderColor: "#38bdf8",
            secondaryColor: "#182338",
            secondaryTextColor: "#e6edf7",
            secondaryBorderColor: "#818cf8",
            tertiaryColor: "#111827",
            tertiaryTextColor: "#e6edf7",
            tertiaryBorderColor: "#2d3e5e",
            lineColor: "#9aa8c2",
            textColor: "#e6edf7",
            mainBkg: "#131c2e",
            nodeBorder: "#38bdf8",
            clusterBkg: "#111827",
            clusterBorder: "#2d3e5e",
            actorBkg: "#131c2e",
            actorBorder: "#38bdf8",
            actorTextColor: "#e6edf7",
            actorLineColor: "#6e7e99",
            signalColor: "#9aa8c2",
            signalTextColor: "#e6edf7",
            labelBoxBkgColor: "#111827",
            labelBoxBorderColor: "#2d3e5e",
            labelTextColor: "#e6edf7",
            noteBkgColor: "#182338",
            noteBorderColor: "#818cf8",
            noteTextColor: "#e6edf7",
            edgeLabelBackground: "#0d1320",
          },
    };
  }

  var mermaidRenderSeq = 0;
  var mermaidRunToken = 0;

  function renderMermaidDiagrams(theme) {
    if (!window.mermaid || mermaidEntries.length === 0) return;
    var runToken = ++mermaidRunToken;
    var activeTheme = theme || document.documentElement.getAttribute("data-theme") || "dark";
    window.mermaid.initialize(getMermaidConfig(activeTheme));

    mermaidEntries.reduce(function (chain, entry, idx) {
      return chain.then(function () {
        if (runToken !== mermaidRunToken) return;
        var renderId = "mermaid-svg-" + idx + "-" + (++mermaidRenderSeq);
        return window.mermaid
          .render(renderId, entry.source)
          .then(function (result) {
            if (runToken !== mermaidRunToken) return;
            entry.wrapper.innerHTML = result.svg;
            if (!entry.mounted && entry.original.parentNode) {
              entry.original.parentNode.replaceChild(entry.wrapper, entry.original);
              entry.mounted = true;
            }
          })
          .catch(function (err) {
            console.error("Mermaid render failed:", err);
          });
      });
    }, Promise.resolve());
  }

  if (mermaidEntries.length > 0) {
    var mermaidSources = [
      "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js",
      "https://unpkg.com/mermaid@11/dist/mermaid.min.js",
    ];

    function loadMermaidScript(index) {
      if (index >= mermaidSources.length) return;
      var script = document.createElement("script");
      script.src = mermaidSources[index];
      script.async = true;
      script.onload = function () {
        renderMermaidDiagrams();
      };
      script.onerror = function () {
        loadMermaidScript(index + 1);
      };
      document.head.appendChild(script);
    }

    if (window.mermaid) {
      renderMermaidDiagrams();
    } else {
      loadMermaidScript(0);
    }

    document.addEventListener("emperoar:theme-change", function (e) {
      var nextTheme = e && e.detail ? e.detail.theme : undefined;
      renderMermaidDiagrams(nextTheme);
    });
  }

  // 7. Copy button for code blocks
  if (postContent) {
    var codeBlocks = postContent.querySelectorAll("pre");
    codeBlocks.forEach(function (pre) {
      if (pre.closest(".language-mermaid") || pre.querySelector("code.language-mermaid")) {
        return;
      }
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "code-copy-btn";
      btn.textContent = "Copy";
      btn.addEventListener("click", function () {
        var code = pre.querySelector("code");
        var text = code ? code.innerText : pre.innerText;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            btn.textContent = "Copied!";
            setTimeout(function () {
              btn.textContent = "Copy";
            }, 1600);
          });
        }
      });
      pre.appendChild(btn);
    });
  }
})();
