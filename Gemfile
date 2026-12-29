source "https://rubygems.org"

# GitHub Pages gem bundles Jekyll and all GitHub Pages supported plugins
gem "github-pages", group: :jekyll_plugins

# Required for Ruby 3.0+ local development
gem "webrick", "~> 1.8"

# Windows does not include zoneinfo files, so bundle the tzinfo-data gem
platforms :mingw, :x64_mingw, :mswin, :jruby do
  gem "tzinfo", ">= 1", "< 3"
  gem "tzinfo-data"
end

# Performance-booster for watching directories on Windows
gem "wdm", "~> 0.1.1", :install_if => Gem.win_platform?
