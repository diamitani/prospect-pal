# Prospect Pal skills — canonical tree

This directory (`.agents/skills/` in `diamitani/prospect-pal`) is the **single
canonical source** for the Prospect Pal skill family, as of 2026-12-15.
Edit skills here only. Every other copy is a downstream snapshot and will
drift if edited directly.

## Canonical skills

| Skill | Purpose |
|---|---|
| `prospect-pal-master/` | Master orchestrator skill (+ `references/`) |
| `prospect-pal-orchestrator/` | Campaign orchestration |
| `prospect-pal-workflow/` | n8n workflow generation |
| `prospect-pal-n8n-engineer/` | n8n building/debugging |
| `prospect-pal-analyst/` | Execution analysis |
| `prospect-pal-copywriter/` | Outreach copy |
| `prospect-pal-tools/` | Tool configuration |
| `prospect-pal-package/` | Package metadata/assembler (a.k.a. package-assembler) |

The `unleash-your-sales-greatness/` and `uysg-*/` skills in this directory
belong to a different product and are not part of this family.

## Consolidation notes (2026-12-15)

Copies of master/workflow/n8n-engineer also existed in the workspace trees
`skill-library/`, `rostr-platform/skills/`, `rostr-deploy/skills/`, and
`rostr-platform-ref/skills/`, and had drifted:

- `skill-library/` copies carried extra Inputs / Outputs / Example /
  Errors & edge cases sections (appended Oct 2026) — merged into the
  canonical copies here.
- `rostr-platform/` master carried a Reference Library section — merged in.
- `rostr-platform-ref/` copies were byte-identical to the pre-merge
  canonical copies.
- Frontmatter: the canonical copies keep the richer trigger/tool
  frontmatter; the rewritten LLM-agnostic descriptions from the other
  trees were not adopted.

Those workspace copies remain on disk as snapshots. Treat them as
read-only; regenerate or delete them from this tree rather than editing
them. `prospect-pal-skills-v2.0.1.tar.gz` in this directory is a snapshot
of the pre-consolidation tree — regenerate it from this directory before
distributing, do not edit skills inside the tarball.
