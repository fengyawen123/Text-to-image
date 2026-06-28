# pretty-card — styles & sizes reference

Set these into the template's `:root` CSS variables and the `html, body` / `.card` dimensions.

## Styles (palettes + fonts)

### `magazine` (default) — warm beige, magazine feel
```
--bg:        #ece7de;   /* beige paper       */
--accent:    #e8682a;   /* warm orange       */
--ink:       #2a2520;   /* near-black ink    */
--ink-soft:  #5c5448;   /* muted brown-grey  */
--line:      #cfc6b8;   /* hairline rules    */
--font-serif: "Noto Serif SC", "Playfair Display", serif;
--font-sans:  "Noto Sans SC", sans-serif;
```
English accent words: Playfair Display italic, in `--accent`.

### `xiaohongshu` — bright, soft, friendly (小红书风)
```
--bg:        #fff6f0;   /* cream-pink        */
--accent:    #ff5a6e;   /* coral red         */
--ink:       #33272a;
--ink-soft:  #8a7177;
--line:      #f3dcd6;
--font-serif: "Noto Serif SC", "Playfair Display", serif;
--font-sans:  "Noto Sans SC", sans-serif;
```
Softer feel: bump `border-radius` on the tag/cards, slightly larger subtitle. Optionally round card corners.

### `morandi` — muted, dusty, low-saturation (莫兰迪)
```
--bg:        #d6d2c8;   /* dusty greige      */
--accent:    #8a9a8e;   /* muted sage        */
--ink:       #3f3b35;
--ink-soft:  #726c63;
--line:      #bfbab0;
--font-serif: "Noto Serif SC", "Playfair Display", serif;
--font-sans:  "Noto Sans SC", sans-serif;
```
Keep contrast gentle; accent is a quiet sage, not a pop color. Alt accent: dusty rose `#b08a86`.

### `journal` — handbook / washi-tape look (手帐) — uses a DIFFERENT template
This style is **structural, not a palette swap**. Use `assets/template-journal.html` instead of `template.html`.
It has: paper bg, a taped sheet, washi-tape strips, date+weather header, a checklist (with
done/now/soon tags), a mood-dot row, a dashed note sticky, handwritten accents.
Content model differs: instead of "points", fill a **checklist** + **mood** + **note quote**.

**Pick a sub-theme via the `<body>` class** (the template ships with all 4 built in — just set the class):

| theme | `<body>` class | look |
|-------|----------------|------|
| 奶油原味 (default) | `<body>` | warm beige paper, terracotta + sage + dusty blue, dotted bg |
| 可爱 cute | `<body class="theme-cute">` | pastel pink, ♥ checkmarks, rounded sheet, 站酷快乐体 (ZCOOL KuaiLe) bubbly title |
| 格子 mint-grid | `<body class="theme-grid">` | fresh mint, graph-paper bg, clean stationery feel |
| 牛皮纸 kraft | `<body class="theme-kraft">` | vintage kraft brown, outlined rubber-stamp label |

All themes recolor automatically because the washi tapes / dots / checkboxes read from CSS
variables (`--terra --sage --blue --rose --paper --sheet --display`). To invent another theme,
add a new `body.theme-xyz{ … }` block overriding those vars (see existing ones for the shape).

### `minimal` — white, black, lots of whitespace (极简)
```
--bg:        #fafafa;
--accent:    #111111;   /* accent = ink, used sparingly */
--ink:       #111111;
--ink-soft:  #888888;
--line:      #e3e3e3;
--font-serif: "Playfair Display", "Noto Serif SC", serif;
--font-sans:  "Noto Sans SC", sans-serif;
```
Increase `--pad`, drop the tag background (outline or plain caps text), thinner rules. Restraint over decoration.

## Sizes

| key         | dimensions  | use                          | render flags                     |
|-------------|-------------|------------------------------|----------------------------------|
| `xhs` (def) | 1080 × 1350 | Xiaohongshu vertical (4:5)   | `--width 1080 --height 1350`     |
| `square`    | 1080 × 1080 | Instagram / WeChat square    | `--width 1080 --height 1080`     |
| `landscape` | 1280 × 720  | slide / cover (16:9)         | `--width 1280 --height 720`      |

For smaller heights (`square`, `landscape`): reduce `h1` font-size, cut to 2–3 points, tighten `--pad` so content fits one screen.

## Render command

```bash
.venv-shot/bin/shot-scraper <name>-card.html --width <W> --height <H> --retina --wait 2000 -o <name>-card.png
```

Always include `--retina` (2× crisp output) and `--wait 2000` (let web fonts load).
