---
title: claims-audit
updated: 2026-09-19
---

# What this does

Reads a target document's public-facing copy, reads the verified-facts file for the named project, and lists every claim in the copy that isn't backed by that facts file.

# Reads

- The target document
- The verified-facts file for the named project

# Produces

Literal excerpts from the target document tagged Verified or Unverified.

# Done looks like

Every claim in the output is a literal substring of the target document.
