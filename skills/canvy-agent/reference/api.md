# Canvy account API

Base `https://canvy.thasala.dev`. Every call sends `Authorization: Bearer cvy_…` (the person makes the key in Canvy:
sign in with Google → their picture → API key for AI agents). Bodies are JSON. Keys can save, update, list and read
the owner's diagrams; they cannot make more keys or delete diagrams.

## Short links without a key

`POST /api/projects` without `Authorization` takes the same fields as below. It returns `201` with
`{ id, short_url, edit_key: "cve_…", account: false, … }`. The response is the only place `edit_key` appears, so keep it.
`PUT /api/projects/<id>` with the header `X-Canvy-Edit: <edit_key>` updates it. These links expire 400 days after their
last change. One address can make up to 60 an hour (then `429`). If the person signs in and the browser that holds the key
sends `{"claim": true}`, the link moves into their account and keeps its address.

## Save a new diagram

`POST /api/projects`

| Field | |
| --- | --- |
| `diagram` | Canvy syntax or Mermaid (any type in diagram-types.md), up to 8 000 characters for MCP / 20 000 for the API |
| `title` | up to 120 characters |
| `dir` | `LR` or `TB` (flowcharts, state diagrams) |
| `style` | `pencil` `chalk` `marker` `blueprint` `ink` `neon` |

`201` → `{ id, title, short_url, src, code: null, mine: true, updated, … }`. The diagram is drawn the first time someone
opens `short_url`; when the owner opens it, their browser stores the drawing (`code`) back.

## Update

`PUT /api/projects/<id>` with any of `diagram`, `title`, `dir`, `style`. New `diagram` text replaces the drawing,
including any hand edits the owner made in Canvy: `GET` it first and ask the person when `edited` is true.

## List and read

`GET /api/projects` → `{ projects: [{ id, title, updated, n }] }`, newest first.
`GET /api/projects/<id>` → `{ id, title, src, code, edited, dir, style, updated, mine, short_url }`. Reading one needs no key.
`edited: true` means the owner changed it by hand in Canvy after the last text save.

## Errors

`{ "error": "…" }` with `400` (bad input), `401` (missing or wrong key), `403` (someone else's diagram),
`404` (no such id), `409` (an account keeps up to 500 diagrams), `413` (too large).
Deleting (`DELETE /api/projects/<id>`) works only from Canvy itself, not with a key.

## MCP

`https://canvy.thasala.dev/mcp` (Streamable HTTP). With the key header it adds `save_diagram`
(`diagram`, `title`, `direction`, `style`, `project_id`) and `list_my_diagrams` to `create_diagram` and `get_canvy_syntax`.
The local server (`npx -y github:kimookpong/canvy`) does the same when `CANVY_API_KEY` is set.
