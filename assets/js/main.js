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

  // 6. Copy button for code blocks
  if (postContent) {
    var codeBlocks = postContent.querySelectorAll("pre");
    codeBlocks.forEach(function (pre) {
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
