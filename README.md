# Canvy

A hand-drawn diagram canvas that runs in the browser. No account is needed and there is no build step; signing in with Google adds diagrams saved to an account with short links.

- `index.html` is the landing page
- `app/index.html` is the editor

### Sharing and presenting (phase 3)
- **View-only links**: tick "View only" in Share, and the link (`?view=1#d=…`) opens read-only with pan/zoom and an "Edit a copy" button. Nothing is saved on the viewer's side.
- **Embed**: "Copy embed code" gives an `<iframe>` (`?embed=1`) for blogs and Notion.
- **QR code** for the share link (long diagrams may be too big; share a `.canvy` file instead).
- **PDF**: one page per frame, built in the browser.
- **Speaker notes**: right-click a frame → Speaker notes. While presenting, `N` shows the notes and `L` turns on the laser pointer.
- **Excalidraw import**: open or drop a `.excalidraw` file.
- **Photo to diagram (beta)**: take or choose a photo of a diagram on paper, a whiteboard or a screen (try the example in the dialog). Text is read by [OpenThai2.0-OCR-Text](https://huggingface.co/iapp/OpenThai2.0-OCR-Text) (Apache-2.0) running in the browser with ONNX Runtime Web; boxes, ellipses, diamonds, arrows, arrow labels and fill colours are found from the picture itself. The model (~4 MB) and runtime (~15 MB) download once, from Hugging Face and jsDelivr, and are cached. The photo never leaves the device. Boxes and arrows are found in hand-drawn sketches too; handwriting itself is read only partly, so every word is listed for checking before insert.
- **Ctrl/⌘ K** command palette: tools, actions, templates, looks, exports, and "go to" any labelled shape.
- New Thai templates: ผังองค์กร, เส้นทางลูกค้า, ขั้นตอนอนุมัติเอกสาร, วิเคราะห์ SWOT, แผนงานรายไตรมาส.

## What the editor does

- **Hand-drawn canvas:** 12 shapes plus tables (box, pill, ellipse, decision, database, hexagon, in/out, document, cloud, sticky, person), 35 icons, arrows, lines, pen, highlighter, text and frames
- **Right-click menus:** right-click, long-press or tap Space on empty canvas for tools, zoom and view. Right-clicking a shape opens its own menu
- **Smooth editing:**
  - shapes snap to their neighbours' edges and centres, with guide lines (hold Ctrl/⌘ to place freely)
  - long labels wrap inside their shape, Thai at word boundaries
  - group (Ctrl/⌘ G), ungroup (Ctrl/⌘ Shift G) and lock (Ctrl/⌘ Shift L)
  - hover a shape and drag or click a + to add a connected shape
  - paste or drop pictures
  - two-finger pinch zoom on touch screens
  - an overview map when the diagram is bigger than the window
  - Ctrl/⌘ F to find a shape by name
  - drag the ◇ in the middle of an arrow to bend it, or the ○ above a shape to rotate it (Shift for 15° steps)
  - cards with a title and bullet points, and tables (type `| Task | Owner | Status |`, Tab moves between cells)
- **Floating toolbar** above the selection:
  - change shape, fill, line, width, text size
  - bold, numbered badge, ✓ ✗ ⚠ marks, paper-shadow lift, pencil shading, stack ×N
  - arrow ends (→ ↔ — crow's foot), dashed, elbow routing
  - align and distribute
- **Insert panel (I):** blocks with live previews in Sections, Systems, Data & APIs, Notes, Patterns, Icons and Thai, plus templates
- **Text to diagram:** `user:Customer -> API -(SQL)-> db:Orders`, `a -- b`, `a <-> b`, `a ..> b`, self-loops, `## Heading`, left-to-right or top-to-bottom layout, and typing an existing name flies to it
- **Mermaid:** paste a `graph` or `flowchart` to import it; use Share → Copy as Mermaid to export
- **Tidy (Shift T):** re-lays out each connected group of shapes
- **Look (Shift L):** six skins (Pencil, Chalkboard, Whiteboard, Blueprint, Clean ink, Neon), four papers (Plain, Dots, Grid, Ruled) and three stroke modes (Sketch, Clean, Marker)
- **Frames and presenting:** frames become slides in Present (Shift P). Keys 1–9 fly to a frame, 0 fits everything and Shift 2 zooms to the selection
- **Thai support:** Playpen Sans Thai for the hand-drawn skins and IBM Plex Sans Thai for the clean ones
- **Storage:** diagrams live in IndexedDB with autosave and up to 30 versions each. Older `localStorage` data moves over automatically, and open tabs stay in sync
- **Files:** save and open `.canvy` files (Ctrl/⌘ Shift S, Ctrl/⌘ O), or drop one onto the canvas. Ctrl/⌘ S writes back to the same file once it has been saved
- **Offline:** a service worker (`sw.js`) caches the app. Pages are fetched fresh when online, so a new deploy shows up right away
- **SEO:** meta tags, Open Graph and Twitter cards, JSON-LD, `sitemap.xml`, and an `og-image.png` drawn by Canvy itself
- **Sharing:** the whole diagram is compressed into the URL hash (`#d=…`) and never sent to a server
- **Export:** PNG, SVG and JSON, plus JSON import

### More diagram types

Type or paste Mermaid with one of these first lines (or pick one in **Insert → Templates**). Each is drawn as ordinary Canvy shapes, so it stays editable:

| First line | Draws |
| --- | --- |
| `sequenceDiagram` | participants and actors, lifelines, messages (dashed replies, self-calls, autonumber), notes, `loop`/`alt`/`opt`/`par` frames |
| `stateDiagram-v2` | states with start and end, `<<choice>>`; loops back without breaking the top-down order |
| `mindmap` | a centre with balanced branches left and right |
| `erDiagram` | entities as tables with their attributes, crow's-foot relationships |
| `classDiagram` | classes as cards, UML ends: ▷ inheritance, ◆ composition, ◇ aggregation |
| `timeline` | periods on an axis with their events, grouped by section |
| `gantt` | bars on a date axis: `after id`, durations, `done`/`active`/`crit`, milestones |
| `kanban` | columns as frames with cards |
| `quadrantChart` | four quadrants, axis labels and points |

Arrows can now also end in ▷ ◆ ◇ (the arrow-ends button cycles through them). When `a -> b` and `b -> a` both exist, the second arrow bows so the two labels stay apart.

### Short links, accounts and saved diagrams

**Anyone can make a short link**, signed in or not: **Share → Make short link** gives `https://canvy.thasala.dev/p/<id>`. Without an account, the browser that made the link keeps a private edit key, so later edits there keep updating the same link. A link without an account expires 400 days after its last change. One address can make up to 60 new links an hour. After signing in, **Move to my account** keeps the same link.

Sign in with Google (top right) to keep diagrams in your account:

- **Share → Save to my account** stores the diagram and gives a short link, `https://canvy.thasala.dev/p/<id>`, that always opens the newest version. Anyone with the link can view it (or open a copy); only the owner can change it. `?view=1` opens it read-only.
- Diagrams linked to the account save there automatically as you work (pictures stay in the browser). **My diagrams → My account** lists them on any device.
- If the diagram was changed somewhere else since this tab opened it, Canvy stops syncing and asks before overwriting.
- **API key for AI agents** (in the account menu) lets Claude and other agents save and update diagrams in the account; see [skills/canvy-agent](skills/canvy-agent/SKILL.md).

Without the Worker (GitHub Pages or `python3 -m http.server`) the editor works exactly as before and the account features stay hidden.

### AI chat

Press **AI** in the top bar (or `Shift+C`) to open a chat panel on the right. It is closed until you open it. Describe a diagram and the reply comes with a preview; **Add to canvas** draws it (one undo takes it back) and **Open as new diagram** leaves the current one alone.

With a drawing on the canvas it can also:

- **Explain it**: "What is this diagram for?", "Summarise it", "Is a step missing?"
- **Change it**: "Add a stock check before payment", "Rename Cart to Basket", "Remove the approval step". You see a preview and a list of what is added, changed and removed; nothing happens until you press **Change the diagram**, and one undo takes it back. Everything else keeps its place and look. Select a shape first to say "this one". Locked shapes are left alone; tables, pictures and pen drawings cannot be edited this way.

Choose which AI answers in the panel's settings:

- **Canvy's AI**: Typhoon, free, with a daily limit. Messages and the text in the diagram go through the Worker to Typhoon, which may use them to improve its models, so leave out personal or confidential information. The site owner has to switch it on (see [below](#set-up-the-default-ai-cloudflare-worker)).
- **My own AI**: any OpenAI-compatible service. Enter its base URL, key and model. They are kept in this browser's local storage and requests go straight from the browser to the provider, never through Canvy. The service must accept requests from web pages (CORS); for Ollama, set `OLLAMA_ORIGINS`.

Conversations are kept in this browser only, one per diagram. They are not in share links, `.canvy` files or your account, and the server keeps none of them, only a count of questions per day.

### Text-to-diagram syntax

| Input | Result |
| --- | --- |
| `a -> b -> c` | Boxes joined by arrows |
| `a -(HTTPS)-> b` or `a -> b: label` | Label on an arrow |
| `a -- b` · `a <-> b` · `a ..> b` | Plain line · both ways · dashed |
| `db:` `queue:` `user:` `note:` `cloud:` `doc:` `io:` `hex:` `start:` `end:` | Pick a shape by name |
| `[(db)]` `(round)` `{Decision?}` `{{hex}}` `[/io/]` `([pill])` | Pick a shape with brackets |
| `## Heading` | Section title above the new shapes |
| `, ; or new line` | Separate chains |

### Diagrams in a GitHub README

In the editor's Share box, **Make README image** uploads a PNG of the diagram and copies Markdown like:

```md
[![Canvy architecture](https://canvy.thasala.dev/r/<slot>.png)](https://canvy.thasala.dev/r/<slot>)
```

GitHub shows the picture; clicking it opens the diagram in Canvy. After editing, **Update README image** replaces the picture in place (GitHub shows it within about 5 minutes), so the README never needs editing again. Each slot has a random key kept only in the browser that made it; the Worker stores just its hash, so nobody else can replace the picture.

### Use Canvy from AI

- **Command links**: `app/#c=<diagram>&title=…&dir=LR|TB&style=…` builds a diagram from Canvy syntax or Mermaid written into the link. Add `?view=1` for read-only.
- **MCP server** for Claude Desktop (`canvy.mcpb`), Claude Code (`npx -y github:kimookpong/canvy`) and, once the Worker is deployed, claude.ai (`https://canvy.thasala.dev/mcp`). See [mcp/README.md](mcp/README.md).
- **[llms.txt](llms.txt)** and a **Claude skill** ([skills/canvy-diagrams](skills/canvy-diagrams/SKILL.md)) teach any AI the syntax and the link format.
- **Agent skill** ([skills/canvy-agent](skills/canvy-agent/SKILL.md)): picks the right diagram type, saves and updates diagrams in the person's account with an API key (MCP `save_diagram`, REST API, or the `scripts/canvy.mjs` command-line helper), and never overwrites hand edits without asking.

## Run locally

Open `index.html` directly, or serve the folder:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deploy to GitHub Pages

1. Push this folder to the `main` branch of a GitHub repository.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then pick `main` and `/ (root)`.
4. The site appears at `https://<user>.github.io/<repo>/` after a minute. The editor is at `/app/`.

All paths are relative, so the site also works from a project subpath or a custom domain. The empty `.nojekyll` file tells GitHub Pages to serve the files as they are.

## Set up Google sign-in (Cloudflare Worker)

Accounts need the Worker (see [mcp/README.md](mcp/README.md#deploy-the-worker-canvythasaladev)) and a Google OAuth client:

1. In Google Cloud Console → **APIs & Services → Credentials**, create an **OAuth client ID** of type *Web application*.
2. Authorised redirect URI: `https://canvy.thasala.dev/auth/google/callback` (add `http://localhost:8787/auth/google/callback` for `wrangler dev`).
3. Store the two values as Worker secrets:

   ```sh
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```

Sessions, accounts, saved diagrams and API keys live in the existing `PREVIEWS` KV namespace (or a `CLOUD` KV binding if you add one). Only hashes of session tokens and API keys are stored. Until the secrets are set, sign-in stays switched off.

## Set up the default AI (Cloudflare Worker)

The chat's default AI works only with both the key and `AI_ENABLED`. People can use their own AI without any of this.

1. Get Typhoon's written permission first. Its [terms](https://opentyphoon.ai/tac) do not let other people use the service through your account without it.
2. Store the key as a Worker secret (never in the repo):

   ```sh
   npx wrangler secret put TYPHOON_API_KEY
   ```

3. Check that `AI_ENABLED` is `"1"` in `wrangler.jsonc`, then deploy.

The other values in `wrangler.jsonc`: `AI_MODEL`, `AI_BASE_URL`, and the questions per day for people who are signed out (`AI_DAILY_ANON`, counted by address) and signed in (`AI_DAILY_USER`). To switch the AI off again, set `AI_ENABLED` to `"0"`. Counting uses a Durable Object, which the first deploy creates.

## Tests

```sh
pip install playwright && playwright install chromium
python tests/smoke.py
```

The smoke tests serve the repo locally and drive the editor in headless Chromium: typed diagrams, drawing, Thai labels, undo, reload persistence, share links, the right-click menu, the Thai interface, Mermaid export and every diagram type.

```sh
node worker/test.mjs        # accounts API: sign-in, projects, short links, API keys, MCP account tools; the default AI
python tests/chat_e2e.py    # the AI chat panel, with both AIs faked
python tests/cloud_e2e.py   # the same in a browser: tests/worker-server.mjs stands in for Cloudflare and Google
node mcp/test.mjs           # MCP server (stdio, Worker, .mcpb)
```

## Storage notes

- Diagrams belong to one browser on one device. Clearing site data deletes them, so save a `.canvy` file to keep a copy or move diagrams to another device.
- IndexedDB allows far more space than `localStorage` (usually hundreds of MB), and Canvy asks the browser to keep it persistent.
- Very large diagrams make long share links. Some chat apps cut links at a few thousand characters, so send a JSON export instead.

Fonts load from Google Fonts: Kalam for the hand-drawn text and Instrument Sans for the interface.
