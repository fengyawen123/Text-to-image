#!/usr/bin/env python3
"""
pretty-card web tool — local backend engine.

Serves index.html and exposes POST /api/generate, which:
  1. designs card content from the input text (local distiller; auto-upgrades to a
     live Claude API call if ANTHROPIC_API_KEY is set),
  2. fills the pretty-card HTML templates,
  3. renders real PNGs via the shot-scraper venv,
  4. returns them as base64 data URLs.

Stdlib only. Run:  python3 server.py   then open http://localhost:8765
"""
import os, re, json, base64, tempfile, subprocess, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)
SHOT = os.path.join(PROJECT, ".venv-shot", "bin", "shot-scraper")
PORT = 8765

SIZES = {"xhs": (1080, 1350), "square": (1080, 1080), "landscape": (1280, 720)}

PALETTES = {
    "magazine":    dict(bg="#ece7de", accent="#e8682a", ink="#2a2520", ink_soft="#5c5448", line="#cfc6b8",
                        serif='"Noto Serif SC","Playfair Display",serif', sans='"Noto Sans SC",sans-serif'),
    "xiaohongshu": dict(bg="#fff6f0", accent="#ff5a6e", ink="#33272a", ink_soft="#8a7177", line="#f3dcd6",
                        serif='"Noto Serif SC","Playfair Display",serif', sans='"Noto Sans SC",sans-serif'),
    "morandi":     dict(bg="#d6d2c8", accent="#8a9a8e", ink="#3f3b35", ink_soft="#726c63", line="#bfbab0",
                        serif='"Noto Serif SC","Playfair Display",serif', sans='"Noto Sans SC",sans-serif'),
    "minimal":     dict(bg="#fafafa", accent="#111111", ink="#111111", ink_soft="#888888", line="#e3e3e3",
                        serif='"Playfair Display","Noto Serif SC",serif', sans='"Noto Sans SC",sans-serif'),
}

FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">'
         '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
         '<link href="https://fonts.googleapis.com/css2?'
         'family=Caveat:wght@500;600;700&'
         'family=Playfair+Display:ital,wght@0,500;0,700;0,900;1,500;1,900&'
         'family=Noto+Serif+SC:wght@500;700;900&'
         'family=Noto+Sans+SC:wght@300;400;500;700&display=swap" rel="stylesheet">')


# ---------------------------------------------------------------- content design
def _fetch_url(url):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        html = urllib.request.urlopen(req, timeout=15).read().decode("utf-8", "ignore")
        html = re.sub(r"(?is)<(script|style|nav|header|footer)[^>]*>.*?</\1>", " ", html)
        text = re.sub(r"(?s)<[^>]+>", "\n", html)
        text = re.sub(r"&[a-z#0-9]+;", " ", text)
        lines = [l.strip() for l in text.splitlines() if len(l.strip()) > 8]
        return "\n".join(lines[:40])
    except Exception:
        return url


def _split_point(line):
    line = line.strip(" \t-•·*◦▪.、)）0123456789")
    for sep in ["：", ":", "——", "—", " - ", "-", "·"]:
        if sep in line:
            a, b = line.split(sep, 1)
            if 0 < len(a.strip()) <= 18 and b.strip():
                return a.strip(), b.strip()
    if len(line) <= 18:
        return line, ""
    parts = re.split(r"[，,。.；;！!？?]", line, 1)
    if len(parts) == 2 and 0 < len(parts[0].strip()) <= 20 and parts[1].strip():
        return parts[0].strip(), parts[1].strip()
    return line[:16] + "…", line


def distill(text):
    text = text.strip()
    if re.match(r"^https?://", text.splitlines()[0].strip()):
        text = _fetch_url(text.splitlines()[0].strip())
    lines = [re.sub(r"^[\s\-•·*◦▪]+", "", l).strip() for l in text.splitlines()]
    lines = [l for l in lines if l]
    if not lines:
        lines = ["未命名卡片"]
    title = lines[0]
    rest = lines[1:]
    if not rest:  # single line -> split into sentences
        rest = [s for s in re.split(r"[。.！!？?；;\n]", title) if s.strip()][1:]
    # subtitle: a short descriptive second line, else first point's full text
    subtitle = ""
    if rest and len(rest[0]) <= 30 and ("，" in rest[0] or "," in rest[0] or len(rest) > 1):
        subtitle = rest[0]
        rest = rest[1:]
    points = [_split_point(l) for l in rest if l]
    if not points:
        points = [(title, "")]
    en = ""
    m = re.search(r"[A-Za-z][A-Za-z ]{3,}[A-Za-z]", title + " " + (subtitle or ""))
    if m:
        en = m.group(0).strip()
    return dict(title=title, en=en, subtitle=subtitle or "把复杂的事，说成一句话。", points=points)


def design_with_claude(text, count):
    """Optional: use Claude API if a key is present. Returns list-of-cards or None."""
    key = os.environ.get("ANTHROPIC_API_KEY")
    if not key:
        return None
    try:
        prompt = ("把下面的文本设计成 %d 张知识卡片的内容，返回 JSON 数组，每个对象含："
                  "title(大标题,简短), en(英文小标,可空), subtitle(一句话副标题), "
                  "points(数组,每项[小标题,一句说明],2-4条)。只返回 JSON。\n\n文本：\n%s" % (count, text))
        body = json.dumps({
            "model": "claude-sonnet-4-6",
            "max_tokens": 2000,
            "messages": [{"role": "user", "content": prompt}],
        }).encode()
        req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=body, headers={
            "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"})
        resp = json.loads(urllib.request.urlopen(req, timeout=40).read())
        txt = resp["content"][0]["text"]
        txt = re.sub(r"^```[a-z]*|```$", "", txt.strip(), flags=re.M).strip()
        arr = json.loads(txt)
        return [dict(title=c.get("title", ""), en=c.get("en", ""),
                     subtitle=c.get("subtitle", ""),
                     points=[tuple(p) if isinstance(p, list) else (str(p), "") for p in c.get("points", [])])
                for c in arr][:count]
    except Exception as e:
        print("  (claude design skipped: %s)" % e)
        return None


def make_cards(text, count):
    cards = design_with_claude(text, count)
    if cards:
        return cards
    base = distill(text)
    pts = base["points"]
    cards = []
    # split points across `count` cards (carousel)
    per = max(1, (len(pts) + count - 1) // count)
    chunks = [pts[i:i + per] for i in range(0, len(pts), per)] or [pts]
    for i in range(count):
        chunk = chunks[i] if i < len(chunks) else (chunks[-1] if chunks else [])
        suffix = " " + "①②③④⑤⑥"[i] if count > 1 else ""
        cards.append(dict(title=base["title"] + suffix, en=base["en"],
                          subtitle=base["subtitle"], points=chunk[:4]))
    return cards


# ---------------------------------------------------------------- HTML building
def esc(s):
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_base(style, w, h, card):
    p = PALETTES[style]
    pad = "70px 72px 60px" if style == "minimal" else "86px 88px 72px"
    root = ("--bg:%s;--accent:%s;--ink:%s;--ink-soft:%s;--line:%s;--serif:%s;--sans:%s;--pad:%s"
            % (p["bg"], p["accent"], p["ink"], p["ink_soft"], p["line"], p["serif"], p["sans"], pad))
    title_en = ('<br><span class="en">%s</span>' % esc(card["en"])) if card.get("en") else ""
    pts = ""
    for i, (t, d) in enumerate(card["points"], 1):
        desc = ('<div class="pt-desc">%s</div>' % esc(d)) if d else ""
        pts += ('<div class="point"><div class="idx">%02d</div><div class="body">'
                '<div class="pt-title">%s</div>%s</div></div>' % (i, esc(t), desc))
    css = """*{margin:0;padding:0;box-sizing:border-box}
:root{__ROOT__}
html,body{width:__W__px;height:__H__px;background:var(--bg);color:var(--ink);font-family:var(--sans);-webkit-font-smoothing:antialiased}
.card{width:__W__px;height:__H__px;padding:var(--pad);display:flex;flex-direction:column;position:relative;overflow:hidden}
.top{display:flex;justify-content:space-between;align-items:baseline;padding-bottom:26px;border-bottom:2px solid var(--ink)}
.top .no{font-family:"Playfair Display",serif;font-style:italic;font-size:34px;color:var(--accent)}
.top .course{font-size:22px;letter-spacing:6px;color:var(--ink-soft);text-transform:uppercase}
.title-block{margin-top:64px}
.tag{display:inline-block;background:var(--accent);color:#fff;font-size:21px;font-weight:700;letter-spacing:7px;padding:9px 20px 8px;border-radius:3px;margin-bottom:30px}
h1{font-family:var(--serif);font-weight:900;font-size:82px;line-height:1.1;color:var(--ink)}
h1 .en{font-family:"Playfair Display",serif;font-style:italic;font-weight:900;color:var(--accent)}
.subtitle{margin-top:28px;font-size:30px;font-weight:300;line-height:1.55;color:var(--ink-soft);max-width:780px}
.points{margin-top:64px;display:flex;flex-direction:column}
.point{display:flex;align-items:flex-start;gap:34px;padding:34px 0;border-top:1px solid var(--line)}
.point:last-child{border-bottom:1px solid var(--line)}
.idx{font-family:"Playfair Display",serif;font-weight:700;font-size:54px;line-height:1;color:var(--accent);min-width:88px}
.pt-title{font-family:var(--serif);font-weight:700;font-size:37px;color:var(--ink);margin-bottom:10px}
.pt-desc{font-size:25px;font-weight:300;line-height:1.5;color:var(--ink-soft)}
.footer{margin-top:auto;padding-top:28px;display:flex;justify-content:space-between;align-items:center;border-top:2px solid var(--ink)}
.footer .brand{font-family:"Playfair Display",serif;font-weight:700;font-size:26px;color:var(--ink)}
.footer .brand span{color:var(--accent)}
.footer .meta{font-size:20px;letter-spacing:3px;color:var(--ink-soft)}"""
    css = css.replace("__ROOT__", root).replace("__W__", str(w)).replace("__H__", str(h))
    body = ('<div class="card"><div class="top"><div class="no">No. 01</div>'
            '<div class="course">pretty-card</div></div>'
            '<div class="title-block"><div class="tag">CONCEPT</div>'
            '<h1>%s%s</h1><div class="subtitle">%s</div></div>'
            '<div class="points">%s</div>'
            '<div class="footer"><div class="brand">pretty<span>·</span>card</div>'
            '<div class="meta">AI 设计 · 一键成图</div></div></div>'
            % (esc(card["title"]), title_en, esc(card["subtitle"]), pts))
    return "<!DOCTYPE html><html lang=zh-CN><head><meta charset=UTF-8>" + FONTS + \
           "<style>" + css + "</style></head><body>" + body + "</body></html>"


def build_journal(style, w, h, card):
    items = ""
    pts = card["points"] or [(card["title"], "")]
    tags = ["done ♡", "done ♡", "now ✶", "soon ☼"]
    for i, (t, _d) in enumerate(pts[:5]):
        done = " done" if i < max(1, len(pts) // 2) else ""
        items += ('<div class="item%s"><span class="box"></span><span class="txt">%s</span>'
                  '<span class="tag">%s</span></div>' % (done, esc(t), tags[min(i, 3)]))
    note = esc(card["subtitle"]) or "把想做的事写下来，就完成了一半。"
    en = esc(card["en"]) or "slow living, little joys ~"
    css = """*{margin:0;padding:0;box-sizing:border-box}
:root{--bg:#f7f0e1;--ink:#4a4138;--ink-soft:#8a7e6f;--terra:#d98c5f;--sage:#9caf88;--blue:#88a7b5;--rose:#d9928f;--hand:"Caveat",cursive;--serif:"Noto Serif SC",serif;--sans:"Noto Sans SC",sans-serif}
html,body{width:__W__px;height:__H__px}
body{background:radial-gradient(circle,#d8cdb4 1.6px,transparent 1.8px) 0 0/34px 34px,var(--bg);color:var(--ink);font-family:var(--sans);-webkit-font-smoothing:antialiased}
.card{width:__W__px;height:__H__px;padding:74px 76px;position:relative;overflow:hidden}
.sheet{position:relative;height:100%;background:#fffdf7;border-radius:10px;box-shadow:0 24px 60px rgba(74,65,56,.13);padding:64px 60px 50px;display:flex;flex-direction:column}
.sheet::before{content:"";position:absolute;inset:0;border-radius:10px;pointer-events:none;background:repeating-linear-gradient(transparent 0 53px,rgba(136,167,181,.10) 53px 54px);margin:140px 0 84px}
.washi{position:absolute;width:230px;height:56px;opacity:.9;box-shadow:0 4px 10px rgba(74,65,56,.12)}
.t1{top:36px;left:60px;transform:rotate(-7deg);background:repeating-linear-gradient(45deg,var(--terra) 0 12px,#e7a87f 12px 24px);opacity:.85}
.t2{top:44px;right:56px;transform:rotate(6deg);width:200px;background:repeating-linear-gradient(90deg,var(--sage) 0 16px,#b7c7a4 16px 28px);opacity:.8}
.t3{bottom:30px;right:110px;transform:rotate(-5deg);width:180px;height:48px;background:repeating-linear-gradient(45deg,var(--blue) 0 12px,#a9c2cd 12px 24px);opacity:.78}
.head{display:flex;justify-content:space-between;align-items:flex-end}
.d-big{font-family:var(--hand);font-size:70px;font-weight:700;color:var(--terra);line-height:.9}
.d-sub{font-size:23px;letter-spacing:4px;color:var(--ink-soft);margin-top:6px}
.weather{font-family:var(--hand);font-size:38px;color:var(--blue);text-align:right}
.weather small{display:block;font-size:19px;letter-spacing:3px;color:var(--ink-soft)}
.title{margin-top:34px}
.stamp{display:inline-block;font-size:18px;letter-spacing:6px;color:#fff;background:var(--sage);padding:7px 16px;border-radius:4px;transform:rotate(-2deg)}
.title h1{font-family:var(--serif);font-weight:900;font-size:72px;color:var(--ink);margin-top:16px}
.title .en{font-family:var(--hand);font-size:42px;font-weight:600;color:var(--terra);margin-top:2px}
.list{margin-top:32px;display:flex;flex-direction:column;gap:22px}
.item{display:flex;align-items:center;gap:20px;font-size:30px;color:var(--ink)}
.box{width:32px;height:32px;border:3px solid var(--ink-soft);border-radius:8px;flex:none;position:relative}
.item.done .box{background:var(--sage);border-color:var(--sage)}
.item.done .box::after{content:"✓";position:absolute;inset:-5px 0 0 0;color:#fff;font-size:28px;text-align:center;font-weight:700}
.item.done .txt{color:var(--ink-soft);text-decoration:line-through;text-decoration-color:var(--terra)}
.item .tag{font-family:var(--hand);font-size:28px;color:var(--rose);margin-left:auto}
.note{margin-top:auto;border:2.5px dashed var(--blue);border-radius:14px;padding:24px 28px;background:rgba(136,167,181,.07);position:relative}
.note .pin{position:absolute;top:-16px;left:40px;font-family:var(--hand);font-size:26px;background:var(--rose);color:#fff;padding:4px 16px;border-radius:20px;transform:rotate(-3deg)}
.note p{font-family:var(--serif);font-size:29px;line-height:1.5;color:var(--ink);font-weight:600}
.foot{margin-top:24px;display:flex;justify-content:space-between;align-items:center}
.foot .brand{font-family:var(--hand);font-size:32px;color:var(--terra)}
.foot .doodle{font-size:24px;color:var(--sage);letter-spacing:8px}"""
    css = css.replace("__W__", str(w)).replace("__H__", str(h))
    body = ('<div class="card"><span class="washi t1"></span><span class="washi t2"></span><span class="washi t3"></span>'
            '<div class="sheet"><div class="head"><div><div class="d-big">Today</div>'
            '<div class="d-sub">pretty-card · 手帐</div></div>'
            '<div class="weather">☀️ 晴<small>记录一天</small></div></div>'
            '<div class="title"><span class="stamp">TODAY\'S NOTE</span>'
            '<h1>%s</h1><div class="en">%s</div></div>'
            '<div class="list">%s</div>'
            '<div class="note"><span class="pin">note ✎</span><p>%s</p></div>'
            '<div class="foot"><span class="brand">my little journal</span>'
            '<span class="doodle">✦ ✿ ✦</span></div></div></div>'
            % (esc(card["title"]), en, items, note))
    return "<!DOCTYPE html><html lang=zh-CN><head><meta charset=UTF-8>" + FONTS + \
           "<style>" + css + "</style></head><body>" + body + "</body></html>"


def render_png(html, w, h):
    with tempfile.TemporaryDirectory() as d:
        hp = os.path.join(d, "card.html")
        pp = os.path.join(d, "card.png")
        with open(hp, "w") as f:
            f.write(html)
        subprocess.run([SHOT, hp, "--width", str(w), "--height", str(h),
                        "--retina", "--wait", "1800", "-o", pp],
                       check=True, capture_output=True, timeout=90)
        with open(pp, "rb") as f:
            return base64.b64encode(f.read()).decode()


def generate(text, style, count, size):
    w, h = SIZES.get(size, SIZES["xhs"])
    cards = make_cards(text, count)
    builder = build_journal if style == "journal" else build_base
    images = []
    for i, card in enumerate(cards):
        print("  rendering card %d/%d (%s %dx%d)…" % (i + 1, len(cards), style, w, h))
        html = builder(style, w, h, card)
        images.append("data:image/png;base64," + render_png(html, w, h))
    return images


# ---------------------------------------------------------------- HTTP server
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path in ("/", "/index.html"):
            with open(os.path.join(HERE, "index.html"), "rb") as f:
                self._send(200, f.read(), "text/html; charset=utf-8")
        else:
            self._send(404, b"not found", "text/plain")

    def do_POST(self):
        if self.path != "/api/generate":
            self._send(404, b'{"error":"not found"}')
            return
        try:
            n = int(self.headers.get("Content-Length", 0))
            req = json.loads(self.rfile.read(n) or b"{}")
            text = (req.get("text") or "").strip()
            if not text:
                self._send(400, json.dumps({"error": "请输入文本"}).encode())
                return
            style = req.get("style", "magazine")
            count = max(1, min(4, int(req.get("count", 1))))
            size = req.get("size", "xhs")
            print("→ generate: style=%s count=%d size=%s" % (style, count, size))
            images = generate(text, style, count, size)
            self._send(200, json.dumps({"images": images}).encode())
        except subprocess.CalledProcessError as e:
            msg = (e.stderr or b"").decode("utf-8", "ignore")[-400:]
            self._send(500, json.dumps({"error": "渲染失败：" + msg}).encode())
        except Exception as e:
            self._send(500, json.dumps({"error": str(e)}).encode())


if __name__ == "__main__":
    if not os.path.exists(SHOT):
        print("!! shot-scraper not found at %s\n   run the pretty-card setup first." % SHOT)
    key = "yes" if os.environ.get("ANTHROPIC_API_KEY") else "no (using local distiller)"
    print("pretty-card tool running →  http://localhost:%d" % PORT)
    print("   shot-scraper: %s" % SHOT)
    print("   Claude API key present: %s" % key)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
