// Canvy MCP core: shared by the local stdio server (mcp/server.mjs) and the Cloudflare Worker (worker/index.mjs).
// No dependencies. A diagram is plain text inside a Canvy command link, so nothing is stored anywhere:
// the tools only write links, and the person's browser builds the diagram when the link is opened.

export const APP_URL = 'https://canvy.thasala.dev/app/';
export const SERVER_INFO = { name: 'canvy', title: 'Canvy diagrams', version: '1.1.0' };
export const PROTOCOL_VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const STYLES = ['pencil', 'chalk', 'marker', 'blueprint', 'ink', 'neon'];
const MAX_DIAGRAM = 8000;
export const DIAGRAM_HEADERS = /^\s*(sequenceDiagram|stateDiagram(-v2)?|mindmap|erDiagram|classDiagram(-v2)?|timeline|gantt|kanban|quadrantChart)\b/i;

export const INSTRUCTIONS = `Canvy turns a short text description into an editable hand-drawn diagram (Thai and English).
Call create_diagram with the diagram written in Canvy syntax or Mermaid flowchart syntax, then give the person the edit link.
Call get_canvy_syntax first if you are unsure of the syntax.
Besides flowcharts it draws sequence, state, mind map, ER, class, timeline, gantt, kanban and quadrant diagrams (Mermaid syntax).`;

export const SYNTAX = `# Canvy syntax

a -> b -> c                 boxes joined by arrows
a -(label)-> b              label on an arrow (or: a -> b: label)
a -- b   a <-> b   a ..> b  plain line, two-way arrow, dashed arrow
db:Orders  queue:Jobs  user:Customer  note:Text  cloud:CDN  doc:Report
io:Input  hex:Step  start:Begin  end:Done  decision:OK?  card:Title
                            shape by prefix
[(Orders)] (Round) {Decision?} {{Hex}} [/Input/] ([Pill])
                            shape by brackets
## Heading                  section title above the shapes that follow
, or ; or a new line        start another chain
| a | b |  (rows)           a table

The same label is the same box, so write branches as separate chains that repeat it:
  start:Order -> Check stock -> {In stock?}
  {In stock?} -(yes)-> Ship -> end:Done
  {In stock?} -(no)-> Tell customer

Mermaid also works:
  flowchart TB
    A[Lamp doesn't work] --> B{Plugged in?}
    B -- No --> C[Plug in lamp]

# Other diagram types (Mermaid syntax, first line names the type)

sequenceDiagram            participant A as Alice / actor U, then  A->>B: text  B-->>A: reply  (-->> dashed)
                           Note right of A: text   loop/alt/else/opt/par ... end   autonumber
stateDiagram-v2            [*] --> Draft,  Draft --> Review : submit,  Review --> [*]
mindmap                    indented lines; first line is the centre:  root((Plan)) / children indented below
erDiagram                  CUSTOMER ||--o{ ORDER : places   and   ORDER { int id PK  string status }
classDiagram               class Animal { +String name  +eat() }   Animal <|-- Duck   Duck --> Pond : lives in
                           <|-- inheritance, *-- composition, o-- aggregation, --> association, ..> dependency
timeline                   title X / section Y / 2024 : event : another event
gantt                      dateFormat YYYY-MM-DD / section Build / Task :done, t1, 2026-01-05, 7d / Next :after t1, 5d
                           tags done, active, crit, milestone; durations in d or w
kanban                     column names at the left edge, cards indented under them: [Write docs]@{ assigned: 'Mali' }
quadrantChart              x-axis Low --> High / y-axis Low --> High / quadrant-1 Name … quadrant-4 / Item: [0.3, 0.7]

Tips: labels of 1-4 words; {…?} for decisions with both ways labelled; db: for stores,
user: for people; direction TB for org charts, approvals and long processes; 3-25 boxes read well.
Thai labels work as they are: ลูกค้า -> สั่งซื้อ -> {มีของ?}`;

export const TOOLS = [
  {
    name: 'create_diagram',
    title: 'Create a Canvy diagram',
    description: 'Make an editable hand-drawn diagram (flowchart, process, architecture, org chart, decision tree, and with Mermaid syntax also sequence, state, mind map, ER, class, timeline, gantt, kanban and quadrant diagrams) from Canvy syntax or Mermaid syntax, in Thai or English. Returns a short link (https://canvy.thasala.dev/p/<id>) and an edit link that open the diagram in the Canvy editor, where the person can edit, restyle, present and export it; plus a read-only link and an embed snippet. Example diagram: "user:Customer -> Web App -> API -(SQL)-> db:Orders". The edit link carries the diagram inside itself; the short link keeps a copy of the diagram text on Canvy so it can be shared anywhere.',
    inputSchema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'The diagram in Canvy syntax (see get_canvy_syntax) or Mermaid syntax (flowchart, sequenceDiagram, stateDiagram-v2, mindmap, erDiagram, classDiagram, timeline, gantt, kanban, quadrantChart). Chains separated by commas, semicolons or new lines.' },
        title: { type: 'string', description: 'Diagram name shown in the editor.' },
        direction: { type: 'string', enum: ['LR', 'TB'], description: 'LR = left to right (default). TB = top to bottom: better for org charts, approvals and long processes.' },
        style: { type: 'string', enum: STYLES, description: 'Look of the drawing. Default pencil.' }
      },
      required: ['diagram'],
      additionalProperties: false
    },
    outputSchema: {
      type: 'object',
      properties: {
        short_url: { type: 'string' }, edit_url: { type: 'string' }, view_url: { type: 'string' }, embed_html: { type: 'string' },
        boxes: { type: 'integer' }, arrows: { type: 'integer' }, warnings: { type: 'array', items: { type: 'string' } }
      },
      required: ['edit_url', 'view_url', 'embed_html']
    },
    annotations: { title: 'Create a Canvy diagram', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'get_canvy_syntax',
    title: 'Canvy syntax guide',
    description: 'Return the Canvy diagram syntax with examples and tips. Read it before writing a diagram for create_diagram if you are unsure.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Canvy syntax guide', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }
];

// Tools that save to a Canvy account. Offered only when the client sends a Canvy API key
// (Authorization: Bearer cvy_… on the Worker, CANVY_API_KEY for the stdio server).
export const ACCOUNT_TOOLS = [
  {
    name: 'save_diagram',
    title: 'Save a diagram to my Canvy account',
    description: 'Save a diagram (Canvy syntax or Mermaid, any type create_diagram accepts) to the signed-in person\'s Canvy account and get a short link (https://canvy.thasala.dev/p/<id>) that opens it. Pass project_id to replace the drawing of a diagram saved earlier; its short link stays the same. If the owner has since changed that diagram by hand in Canvy, the call stops and says so: ask them, then pass overwrite: true to replace their changes. Anyone with the link can view it; only the owner edits it.',
    inputSchema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'The diagram in Canvy syntax or Mermaid syntax.' },
        title: { type: 'string', description: 'Diagram name.' },
        direction: { type: 'string', enum: ['LR', 'TB'] },
        style: { type: 'string', enum: STYLES },
        project_id: { type: 'string', description: 'Id of a diagram saved earlier (8 letters/digits) to update it instead of making a new one.' },
        overwrite: { type: 'boolean', description: 'Replace a diagram the owner has edited by hand in Canvy. Only after they agree.' }
      },
      required: ['diagram'],
      additionalProperties: false
    },
    annotations: { title: 'Save to Canvy', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  },
  {
    name: 'list_my_diagrams',
    title: 'List my Canvy diagrams',
    description: 'List the diagrams saved in the person\'s Canvy account (newest first) with their ids and short links.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'List my Canvy diagrams', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }
];
export const ACCOUNT_TOOL_NAMES = new Set(ACCOUNT_TOOLS.map(t => t.name));

// api = { create(body), update(id, body), list(), get(id) } -> { project?, projects?, error? }; project has id, title, short_url, edited.
export async function callAccountTool(name, args = {}, api) {
  if (name === 'list_my_diagrams') {
    const r = await api.list(); if (r.error) return toolError(r.error);
    const items = (r.projects || []).map(p => ({ id: p.id, title: p.title, updated: new Date(p.updated).toISOString(), short_url: p.short_url }));
    return { content: [{ type: 'text', text: items.length ? items.map(p => `${p.title} — ${p.short_url} (id ${p.id})`).join('\n') : 'No saved diagrams yet.' }], structuredContent: { projects: items } };
  }
  const diagram = typeof args.diagram === 'string' ? args.diagram : '';
  if (!diagram.trim()) return toolError('diagram is empty.');
  if (diagram.length > MAX_DIAGRAM) return toolError(`diagram is ${diagram.length} characters; keep it under ${MAX_DIAGRAM}.`);
  if (args.project_id && !/^[A-Za-z0-9]{8}$/.test(args.project_id)) return toolError('project_id is 8 letters or digits, from list_my_diagrams or an earlier save.');
  const body = { src: diagram, dir: args.direction, style: args.style };
  if (args.title || !args.project_id) body.title = args.title || 'Diagram from AI';
  if (args.project_id && !args.overwrite) {
    const cur = await api.get(args.project_id); if (cur.error) return toolError(cur.error);
    if (cur.project.edited) return toolError(`“${cur.project.title}” has been changed by hand in Canvy since it was saved. Saving would replace those changes. Ask the person; if they agree, call again with overwrite: true, or save a new diagram without project_id.`);
  }
  const r = args.project_id ? await api.update(args.project_id, body) : await api.create(body);
  if (r.error) return toolError(r.error);
  const p = r.project;
  return { content: [{ type: 'text', text: `Saved “${p.title}”. Short link: ${p.short_url}\nid: ${p.id} (pass it as project_id to update this diagram later). Anyone with the link can view it; the owner can edit it in Canvy.` }], structuredContent: { id: p.id, title: p.title, short_url: p.short_url } };
}

// Rough count of boxes and arrows, and gentle warnings, so the model can fix obvious slips before sharing.
export function inspect(diagram) {
  const text = diagram.trim(), warnings = [];
  if (DIAGRAM_HEADERS.test(text) && !/^\s*stateDiagram/i.test(text)) { const kind = text.match(DIAGRAM_HEADERS)[1]; return { boxes: 0, arrows: 0, kind, warnings }; }
  const mermaid = /^\s*(flowchart|graph)\b/i.test(text);
  const chains = mermaid ? text.split(/\n|;/).slice(1) : text.split(/\n|;|,/);
  const ARROW = mermaid ? /\s*(?:--\s[^-]*?-->|-->|---|-\.->|==>)\s*/ : /\s*(?:<->|\.\.>|-\([^)]*\)->|->|--)\s*/;
  const nodes = new Set(); let arrows = 0;
  for (const raw of chains) {
    const line = raw.trim(); if (!line || line.startsWith('##') || line.startsWith('|')) continue;
    const bits = line.split(ARROW).map(s => s.trim()).filter(Boolean);
    if (!mermaid && bits.length > 1) bits[bits.length - 1] = bits[bits.length - 1].replace(/:\s+.*$/, ''); // "b: label" labels the arrow
    arrows += Math.max(0, bits.length - 1);
    for (const b of bits) nodes.add(mermaid ? b.replace(/^(\w+).*$/, '$1') : b);
  }
  if (!arrows && nodes.size > 1) warnings.push('No arrows found. Join boxes with -> (for example "a -> b").');
  if (nodes.size > 40) warnings.push(`About ${nodes.size} boxes: consider splitting with "## Heading" sections or into two diagrams.`);
  if ([...nodes].some(n => n.length > 60)) warnings.push('Some labels are long; 1-4 words per box reads best.');
  return { boxes: nodes.size, arrows, warnings };
}

export function commandLinks({ diagram, title, direction, style }, appUrl = APP_URL) {
  const p = ['c=' + encodeURIComponent(diagram.trim())];
  if (title) p.push('title=' + encodeURIComponent(String(title).trim().slice(0, 120)));
  if (direction === 'LR' || direction === 'TB') p.push('dir=' + direction);
  if (STYLES.includes(style)) p.push('style=' + style);
  const hash = '#' + p.join('&');
  const view = appUrl + '?view=1' + hash, embed = appUrl + '?embed=1' + hash;
  const safeTitle = String(title || 'Canvy diagram').replace(/[<>"&]/g, c => ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', '&': '&amp;' }[c]));
  return {
    edit_url: appUrl + hash,
    view_url: view,
    embed_html: `<iframe src="${embed.replace(/"/g, '%22')}" width="800" height="500" style="border:0;border-radius:12px" title="${safeTitle}" loading="lazy"></iframe>`
  };
}

// Puts a short link (/p/<id>, made from the diagram text) at the top of a create_diagram result.
export function addShortLink(res, shortUrl) {
  if (!res || res.isError || !shortUrl) return res;
  res.structuredContent = { short_url: shortUrl, ...res.structuredContent };
  res.content[0].text = `Short link: ${shortUrl}\n` + res.content[0].text.replace(/Give the person the edit link\..*$/, 'Give the person the short link (it opens the same diagram and is easy to share). Opening a link builds the diagram in their browser.');
  return res;
}

function toolError(text) { return { content: [{ type: 'text', text }], isError: true }; }

export function callTool(name, args = {}, appUrl = APP_URL) {
  if (name === 'get_canvy_syntax') return { content: [{ type: 'text', text: SYNTAX }] };
  if (name !== 'create_diagram') return null;
  const diagram = typeof args.diagram === 'string' ? args.diagram : '';
  if (!diagram.trim()) return toolError('diagram is empty. Write it in Canvy syntax, for example "user:Customer -> Web App -> db:Orders". Call get_canvy_syntax for the full guide.');
  if (diagram.length > MAX_DIAGRAM) return toolError(`diagram is ${diagram.length} characters; keep it under ${MAX_DIAGRAM} so the link stays usable. Split it into two diagrams.`);
  if (args.direction && !['LR', 'TB'].includes(args.direction)) return toolError('direction must be "LR" or "TB".');
  if (args.style && !STYLES.includes(args.style)) return toolError('style must be one of: ' + STYLES.join(', ') + '.');
  const links = commandLinks(args, appUrl), info = inspect(diagram);
  const out = { ...links, ...info };
  const lines = [
    `Open and edit: ${links.edit_url}`,
    `Read-only: ${links.view_url}`,
    info.kind ? `A ${info.kind} diagram.` : `About ${info.boxes} boxes and ${info.arrows} arrows.`,
    ...info.warnings.map(w => 'Note: ' + w),
    'Give the person the edit link. Opening it builds the diagram in their browser and saves it there; nothing is uploaded.'
  ];
  return { content: [{ type: 'text', text: lines.join('\n') }], structuredContent: out };
}

const err = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const ok = (id, result) => ({ jsonrpc: '2.0', id, result });

// One JSON-RPC message in, one response out (null for notifications).
export function handleMessage(msg, appUrl = APP_URL, extraTools = []) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return msg && 'id' in msg && !('method' in msg) ? null : err(msg?.id, -32600, 'Invalid request');
  }
  const { id, method, params = {} } = msg;
  const isNotification = !('id' in msg);
  if (isNotification) return null;
  switch (method) {
    case 'initialize': {
      const asked = params.protocolVersion;
      return ok(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS
      });
    }
    case 'ping': return ok(id, {});
    case 'tools/list': return ok(id, { tools: [...TOOLS, ...extraTools] });
    case 'tools/call': {
      const r = callTool(params.name, params.arguments || {}, appUrl);
      return r ? ok(id, r) : err(id, -32602, `Unknown tool: ${params.name}`);
    }
    case 'resources/list': return ok(id, { resources: [] });
    case 'prompts/list': return ok(id, { prompts: [] });
    default: return err(id, -32601, `Method not found: ${method}`);
  }
}
