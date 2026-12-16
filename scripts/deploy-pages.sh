#!/bin/sh
# Publish public/ to the gh-pages branch (GitHub Pages demo, free HTTPS).
set -e
git subtree push --prefix public origin gh-pages
