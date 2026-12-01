---
name: canvy-agent
description: Make, save and keep up to date hand-drawn Canvy diagrams (flowchart, sequence, state, mind map, ER, class, timeline, gantt, kanban, quadrant) in Thai or English, including saving them to the person's Canvy account with short links. Use when an agent should draw a system, process, plan or data model, save it to Canvy, update a diagram saved earlier, list saved diagrams, or keep a diagram in sync with code or docs.
---

# Canvy for AI agents

Canvy (https://canvy.thasala.dev/) draws editable hand-drawn diagrams from short text. Two ways to deliver one:

| Way | Needs | What the person gets |
| --- | --- | --- |
| **Link** | nothing | A short link `https://canvy.thasala.dev/p/<id>` (the diagram text is kept on Canvy, no account, expires 400 days after its last change) plus an edit link with the diagram inside it. |
| **Saved** | a Canvy API key (`cvy_…`) | The diagram in their Canvy account, with a short link `https://canvy.thasala.dev/p/<id>` that always opens the newest version. You can update it later by id. |

Use **Saved** when the person has given you a key (MCP tools `save_diagram` / `list_my_diagrams` are available, or `CANVY_API_KEY` is set), or asks to keep, update or share a diagram long-term. Otherwise use **Link**. Never ask for or print the person's Google login; the API key is the only credential, and never echo it back in full.

## Workflow

1. **Pick the type** from what the request is about (table below). When unsure, a flowchart.
2. **Write the diagram** in that type's syntax: [reference/diagram-types.md](reference/diagram-types.md). Labels 1–4 words, in the person's language (Thai stays as Thai).
3. **Check it** against the type's rules in the reference (the first line names the type; flowcharts repeat a label to branch).
4. **Deliver it**, first match wins:
   - MCP tool `save_diagram` is available → call it with `diagram`, `title`, `direction` (`TB`/`LR`), and `project_id` when updating. Give the short link.
   - MCP tool `create_diagram` is available → call it; give the `short_url` (fall back to `edit_url` if it is missing).
   - You can run code → `node scripts/canvy.mjs save --title "…" --file d.txt` (with `CANVY_API_KEY`) or `node scripts/canvy.mjs link --title "…" --file d.txt` (no key: prints `short_url`, `id` and `edit_key`; update it later with `save --id ID --edit-key KEY`).
   - You can make HTTP requests → `POST /api/projects` without a key gives a short link (see API below).
   - Otherwise build the link by hand: `https://canvy.thasala.dev/app/#c=<percent-encoded diagram>&title=<percent-encoded>&dir=TB`.
5. **Answer** with the link as a Markdown link, the diagram text in a code block (so the person can tweak it), and, for saved diagrams, the id.

| The request is about… | Type | First line |
| --- | --- | --- |
| steps, a process, decisions, architecture, an org chart | flowchart | (none: Canvy syntax) or `flowchart TB` |
| who calls whom, in what order (APIs, login, payments) | sequence | `sequenceDiagram` |
| states something moves through (order, ticket, document) | state | `stateDiagram-v2` |
| ideas around one topic, brainstorm, outline | mind map | `mindmap` |
| database tables and how they relate | ER | `erDiagram` |
| classes, interfaces, inheritance | class | `classDiagram` |
| dated milestones or history | timeline | `timeline` |
| a schedule with durations and dependencies | gantt | `gantt` |
| work items by status | kanban | `kanban` |
| items rated on two scales (effort/impact) | quadrant | `quadrantChart` |

## Keeping a saved diagram up to date

- Save once, remember the returned `id` (write it next to the diagram source in the repo, e.g. a `<!-- canvy:AbCd1234 -->` comment), and pass it as `project_id` / `--id` on later saves. The short link never changes.
- `list_my_diagrams` / `node scripts/canvy.mjs list` finds an id by title.
- If the person has changed the diagram by hand in Canvy since your last save, `save_diagram` and the script stop with a message instead of saving (`get` shows `edited_in_canvy: true`). Saving new text would replace their changes: ask first, then pass `overwrite: true` / `--overwrite`.
- Anyone with the short link can view; only the owner edits. Add `?view=1` for a read-only link.

## API (for code that cannot run the script)

`Authorization: Bearer $CANVY_API_KEY`, JSON bodies, base `https://canvy.thasala.dev`. Details and errors: [reference/api.md](reference/api.md).

```
POST /api/projects          {"title","diagram","dir","style"}  → {id, short_url, …}
PUT  /api/projects/<id>     {"diagram"} and/or {"title"}       → updated project
GET  /api/projects                                             → {projects:[{id,title,updated}]}
GET  /api/projects/<id>                                        → {id,title,src,code,mine,…}
```

MCP over HTTP with the key (Claude Code):

```
claude mcp add --transport http canvy https://canvy.thasala.dev/mcp --header "Authorization: Bearer cvy_…"
```

## Good diagrams

- 3–25 boxes; split bigger systems into sections (`## Heading`) or several diagrams.
- Every decision `{…?}` has each way out labelled.
- Sequence: one message per line, replies dashed (`-->>`), `alt/else/end` for branches.
- Gantt: real dates `YYYY-MM-DD`, `after <id>` for dependencies.
- Thai and English labels both work; don't translate the person's own terms.
