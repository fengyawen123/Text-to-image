---
name: pretty-card
description: Turn any chunk of text into a polished visual card PNG (magazine / Xiaohongshu / Morandi / minimal / journal-手帐 styles, vertical / square / landscape sizes). Use when the user wants to make a "卡片 / book card / quote card / 知识卡片 / 手帐 / 小红书图" from text — pasted, from a local file, scraped from a web page, or passed in by a plugin. Renders HTML via the shot-scraper CLI (requires playwright<1.51).
---

# pretty-card

Convert a block of text into a designed visual card image. The card is authored as a self-contained HTML file and rendered to PNG with `shot-scraper` (headless Chromium).

## When to use

Trigger when the user wants a shareable image from text, e.g.:
- "把这段话做成一张卡片 / 知识卡片 / 书摘卡"
- "给小红书做一张图"
- "summarize this article into a card"
- text arrives from a file, a scraped page, or a plugin and they want it visualized

## Inputs you accept

Any text source — pasted text, a local file (`Read` it), a scraped page, or plugin-passed content. If the source is long, **distill it first**: one title, one subtitle, and 2–4 key points. Cards are for glanceable content, not walls of text.

## Workflow

1. **Get the text.** Read the file / use the pasted text / fetch the page. Distill into:
   - a serial label + course/section tag (top bar) — optional, invent something fitting
   - a short tag word (e.g. `CONCEPT`, `NOTE`, `TIP`)
   - a big title (+ optional English line) and a one-line subtitle
   - 2–4 numbered points, each `title` + one-sentence `desc`
   - a footer brand + tagline
2. **Pick style & size.** Default = `magazine` style + `xhs` size (1080×1350). If the user named a style or size, use it. See [reference.md](reference.md) for the palettes, font stacks, and size table.
   > **`journal` (手帐) is special:** it's a structural layout, not a palette swap. Use `assets/template-journal.html` instead of `template.html`, and fill a **checklist + mood + note quote** rather than numbered points. See its entry in reference.md.
3. **Author the HTML.** Copy `assets/template.html` (or `assets/template-journal.html` for journal style), then:
   - fill in the content slots
   - set the four CSS variables in `:root` (`--bg --accent --ink --ink-soft --line`) from the chosen palette
   - set the `--font-serif` / `--font-sans` stacks from the palette
   - set `html, body`, `.card` width/height to the chosen size
   - adjust `--pad`, `h1` font-size, and point count so everything fits on one screen without overflow
   Write it to `<name>-card.html` in the working directory.
4. **Render.** Use the venv-installed shot-scraper:
   ```bash
   .venv-shot/bin/shot-scraper <name>-card.html --width <W> --height <H> --retina --wait 2000 -o <name>-card.png
   ```
   (If `.venv-shot` doesn't exist, see Setup below.)
5. **Verify.** `Read` the PNG to check nothing overflows / fonts loaded, fix the HTML if needed, then tell the user the output path.

## Setup (only if shot-scraper isn't installed yet)

`shot-scraper` needs **playwright < 1.51** — newer playwright removed the `devtools` launch arg that shot-scraper 1.8 passes, which crashes rendering. Pin it.

```bash
python3 -m venv .venv-shot
.venv-shot/bin/pip install -q --upgrade pip shot-scraper 'playwright==1.48.0'
.venv-shot/bin/shot-scraper install        # downloads matching Chromium
.venv-shot/bin/shot-scraper --version       # verify
```

If rendering ever fails with `launch() got an unexpected keyword argument 'devtools'`, the playwright version is too new — re-run `pip install 'playwright==1.48.0'` then `shot-scraper install`.

## Notes

- Always render with `--retina --wait 2000` — retina doubles resolution for crisp output; the wait lets the Google web fonts load before the screenshot.
- Keep it to one screenful. If content is too long, drop points or shorten copy rather than letting it overflow.
- Visual conventions (spacing, the top/bottom rules, italic English accent, numbered points) follow the original `vibe-card.html`; keep that DNA across styles.
