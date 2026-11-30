# Canvy diagram types

The first line names the type (Mermaid-compatible). Without a known first line the text is a Canvy flowchart.
`%%` starts a comment. Labels can be Thai or English.

## Flowchart (Canvy syntax)

```
start:รับคำสั่งซื้อ -> ตรวจสต็อก -> {มีของ?}
{มีของ?} -(มี)-> จัดส่ง -> end:เสร็จ
{มีของ?} -(ไม่มี)-> แจ้งลูกค้า
```

| Write | Gives |
| --- | --- |
| `a -> b -> c` | boxes joined by arrows |
| `a -(label)-> b` or `a -> b: label` | arrow label |
| `a -- b` · `a <-> b` · `a ..> b` | line · two-way · dashed |
| `db:` `queue:` `user:` `note:` `cloud:` `doc:` `io:` `hex:` `start:` `end:` `decision:` `card:` | shape by prefix |
| `[(db)]` `(round)` `{Decision?}` `{{hex}}` `[/io/]` `([pill])` | shape by brackets |
| `## Heading` | section title |
| `,` `;` or new line | next chain |

The same label is the same box: write branches as separate chains that repeat it.
Mermaid `flowchart TB` / `graph LR` also works (`A[Text] --> B{Ok?}`, `B -- yes --> C`).

## Sequence

```
sequenceDiagram
  autonumber
  actor U as ลูกค้า
  participant W as Web
  participant A as API
  U->>W: กดชำระเงิน
  W->>A: POST /pay
  alt จ่ายสำเร็จ
    A-->>W: 200
  else บัตรถูกปฏิเสธ
    A-->>W: 402
  end
  Note right of A: บันทึก log
```

- `participant X as Label`, `actor X` (stick figure). Undeclared names appear in order of use.
- `->>` arrow, `-->>` dashed reply, `->` / `-->` without head, `<<->>` both ways. `A->>A: retry` loops on itself.
- Blocks: `loop`, `alt`/`else`, `opt`, `par`/`and`, `critical`, `break`, each closed with `end`.
- `Note left of|right of|over A[,B]: text`, `autonumber`, `title …`.

## State

```
stateDiagram-v2
  [*] --> Draft
  Draft --> Review : submit
  Review --> Draft : changes
  Review --> Approved : approve
  Approved --> [*]
```

`[*]` is start/end. `state "Long name" as S1`, `state C <<choice>>`, `direction LR`.

## Mind map

```
mindmap
  root((เปิดร้านกาแฟ))
    ทำเล
      ใกล้ออฟฟิศ
    เมนู
      กาแฟ
      ขนม
    การตลาด
```

Indentation makes the tree; the first line is the centre. Optional shapes: `((circle))`, `(rounded)`, `[box]`, `{{hex}}`, `)cloud(`.
Plain indented lines or `- bullets` work too.

## ER

```
erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE_ITEM : contains
  CUSTOMER {
    int id PK
    string email UK
  }
```

Cardinality ends: `||` one, `o|` zero or one, `}o`/`o{` zero or more, `}|`/`|{` one or more. `..` instead of `--` is dashed.
Attributes: `type name [PK|FK|UK]`. Entities without attributes are single-row tables.

## Class

```
classDiagram
  class Animal {
    <<abstract>>
    +String name
    +eat() void
  }
  Animal <|-- Duck
  Duck *-- Wing
  Duck --> Pond : lives in
  Shape ..|> Drawable
```

`<|--` inheritance, `*--` composition, `o--` aggregation, `-->` association, `..>` dependency, `..|>` realisation, `--` link.
`Class : +member` adds a member; `"1" --> "*"` cardinalities become the arrow label; `List~T~` shows as `List<T>`.

## Timeline

```
timeline
  title ประวัติบริษัท
  section ก่อตั้ง
    2019 : เปิดร้านแรก
    2020 : ขายออนไลน์ : มีแอป
  section ขยาย
    2023 : สาขาที่ 10
```

`period : event : event`; a line starting with `:` adds events to the period above.

## Gantt

```
gantt
  title Website
  dateFormat YYYY-MM-DD
  section Design
  Research   :done, r1, 2026-01-05, 7d
  Wireframes :active, w1, after r1, 10d
  section Build
  Backend    :crit, b1, after w1, 3w
  Launch     :milestone, after b1, 0d
```

`Name :[tags,] [id,] start, end-or-duration`. Tags `done` `active` `crit` `milestone`. Start is a date or `after id`;
end is a date or a duration in `d`/`w`. Leave the start out to follow the previous task.

## Kanban

```
kanban
  To do
    [Write the brief]
    [Pick a domain]@{ assigned: 'Mali', priority: 'High' }
  In progress
    [Design the landing page]
  Done
    [Kick-off]
```

Columns at the left edge, cards indented under them. `## Column` + `- card` lines work too.

## Quadrant

```
quadrantChart
  title Effort vs impact
  x-axis Low effort --> High effort
  y-axis Low impact --> High impact
  quadrant-1 Big bets
  quadrant-2 Quick wins
  quadrant-3 Fill-ins
  quadrant-4 Money pits
  Dark mode: [0.3, 0.8]
```

Quadrant 1 is top right, 2 top left, 3 bottom left, 4 bottom right. Points are `[x, y]` from 0 to 1.
