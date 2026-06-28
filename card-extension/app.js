/* pretty-card extension — in-browser card engine.
   Designs content locally (heuristic distiller; optional Claude API) and renders
   cards to PNG with html2canvas. No backend / no shot-scraper at runtime. */

"use strict";

/* ---------- styles & sizes ---------- */
const SIZES = { xhs: [1080, 1350], square: [1080, 1080], landscape: [1280, 720] };
const SIZE_NAMES = { xhs: "竖版 1080×1350", square: "方版 1080×1080", landscape: "横版 1280×720" };

const BASE_PALETTES = {
  magazine:    { bg:"#ece7de", accent:"#e8682a", ink:"#2a2520", inkSoft:"#5c5448", line:"#cfc6b8",
                 serif:'"Noto Serif SC","Playfair Display",serif', pad:[86,88,72] },
  xiaohongshu: { bg:"#fff6f0", accent:"#ff5a6e", ink:"#33272a", inkSoft:"#8a7177", line:"#f3dcd6",
                 serif:'"Noto Serif SC","Playfair Display",serif', pad:[86,88,72] },
  morandi:     { bg:"#d6d2c8", accent:"#8a9a8e", ink:"#3f3b35", inkSoft:"#726c63", line:"#bfbab0",
                 serif:'"Noto Serif SC","Playfair Display",serif', pad:[86,88,72] },
  minimal:     { bg:"#fafafa", accent:"#111111", ink:"#111111", inkSoft:"#888888", line:"#e3e3e3",
                 serif:'"Playfair Display","Noto Serif SC",serif', pad:[70,72,60] },
};

const JOURNAL_THEMES = {
  "journal":      { paper:"radial-gradient(circle,#d8cdb4 1.6px,transparent 1.8px) 0 0/34px 34px,#f7f0e1",
                    sheet:"#fffdf7", sheetR:"10px", ink:"#4a4138", inkSoft:"#8a7e6f",
                    terra:"#d98c5f", sage:"#9caf88", blue:"#88a7b5", rose:"#d9928f",
                    display:'"Noto Serif SC",serif', box:"square", check:"check", stamp:"fill" },
  "journal-cute": { paper:"radial-gradient(circle,#ffd1e1 2px,transparent 2.3px) 0 0/30px 30px,#ffe9f1",
                    sheet:"#fffafc", sheetR:"28px", ink:"#6b4a57", inkSoft:"#bb8aa6",
                    terra:"#ff8fb1", sage:"#8fdcc2", blue:"#a9c7ff", rose:"#ff6f9c",
                    display:'"ZCOOL KuaiLe","Baloo 2","Noto Sans SC",sans-serif', box:"round", check:"heart", stamp:"fill" },
  "journal-grid": { paper:"repeating-linear-gradient(#dcefe4 0 1px,transparent 1px 28px),repeating-linear-gradient(90deg,#dcefe4 0 1px,transparent 1px 28px),#eef8f2",
                    sheet:"#ffffff", sheetR:"14px", ink:"#33514a", inkSoft:"#7c978f",
                    terra:"#3fb593", sage:"#7fc7a6", blue:"#6fb0c5", rose:"#e58fa2",
                    display:'"Noto Serif SC",serif', box:"square", check:"check", stamp:"fill" },
  "journal-kraft":{ paper:"linear-gradient(135deg,#d3bd95,#c4a877)",
                    sheet:"#e7d9bd", sheetR:"6px", ink:"#46371f", inkSoft:"#8a7550",
                    terra:"#bd5e2c", sage:"#7c8a55", blue:"#6f8a8f", rose:"#a96a52",
                    display:'"Noto Serif SC",serif', box:"square", check:"check", stamp:"outline" },
};

// order + display labels for the picker
const STYLES = [
  { id:"magazine",      name:"杂志",        chip:{bg:"#ece7de",accent:"#e8682a",ink:"#2a2520",sub:"#5c5448",serif:true} },
  { id:"xiaohongshu",   name:"小红书",      chip:{bg:"#fff6f0",accent:"#ff5a6e",ink:"#33272a",sub:"#8a7177",serif:true} },
  { id:"morandi",       name:"莫兰迪",      chip:{bg:"#d6d2c8",accent:"#8a9a8e",ink:"#3f3b35",sub:"#726c63",serif:true} },
  { id:"minimal",       name:"极简",        chip:{bg:"#fafafa",accent:"#111",ink:"#111",sub:"#888",serif:true} },
  { id:"journal",       name:"手帐·奶油",   chip:{bg:"#f7f0e1",accent:"#d98c5f",ink:"#4a4138",sub:"#8a7e6f",j:true} },
  { id:"journal-cute",  name:"手帐·可爱",   chip:{bg:"#ffe9f1",accent:"#ff8fb1",ink:"#6b4a57",sub:"#bb8aa6",j:true} },
  { id:"journal-grid",  name:"手帐·格子",   chip:{bg:"#eef8f2",accent:"#3fb593",ink:"#33514a",sub:"#7c978f",j:true} },
  { id:"journal-kraft", name:"手帐·牛皮纸", chip:{bg:"#d3bd95",accent:"#bd5e2c",ink:"#46371f",sub:"#8a7550",j:true} },
];

const state = { style:"magazine", count:1, size:"xhs" };

/* ---------- color helpers (replace CSS color-mix for html2canvas) ---------- */
function hx(h){ h=h.replace("#",""); if(h.length===3) h=h.split("").map(c=>c+c).join(""); return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16)); }
function lighten(hex,r){ const[a,b,c]=hx(hex); const f=v=>Math.round(v+(255-v)*r); return `rgb(${f(a)},${f(b)},${f(c)})`; }
function rgba(hex,al){ const[a,b,c]=hx(hex); return `rgba(${a},${b},${c},${al})`; }
function esc(s){ return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

/* ---------- content design (local distiller) ---------- */
function splitPoint(line){
  line = line.replace(/^[\s\-•·*◦▪.、)）0-9]+/, "").trim();
  for(const sep of ["：",":","——","—"," - ","-","·"]){
    const i = line.indexOf(sep);
    if(i>0){ const a=line.slice(0,i).trim(), b=line.slice(i+sep.length).trim();
      if(a.length>0 && a.length<=18 && b) return [a,b]; }
  }
  if(line.length<=18) return [line,""];
  const m = line.match(/^(.{1,20}?)[，,。.；;！!？?](.+)$/);
  if(m) return [m[1].trim(), m[2].trim()];
  return [line.slice(0,16)+"…", line];
}

function distill(text){
  text = text.trim();
  let lines = text.split(/\r?\n/).map(l=>l.replace(/^[\s\-•·*◦▪]+/, "").trim()).filter(Boolean);
  if(!lines.length) lines = ["未命名卡片"];
  const title = lines[0];
  let rest = lines.slice(1);
  if(!rest.length) rest = title.split(/[。.！!？?；;]/).map(s=>s.trim()).filter(Boolean).slice(1);
  // FIX #2: only borrow line 2 as the subtitle when it reads like a sentence (has a comma)
  // AND there are still >=2 points left after it — otherwise keep it as a point.
  let subtitle = "";
  if(rest.length && rest[0].length<=30 && (rest[0].includes("，")||rest[0].includes(",")) && rest.length>=3){
    subtitle = rest[0]; rest = rest.slice(1);
  }
  let points = rest.map(splitPoint).filter(p=>p[0]);
  if(!points.length) points = [[title,""]];
  // english accent
  let en = "";
  const m = (title+" "+(subtitle||"")).match(/[A-Za-z][A-Za-z ]{3,}[A-Za-z]/);
  if(m) en = m[0].trim();
  if(en && title.includes(en)) en = "";   // FIX #3: don't echo Latin already in the title
  return { title, en, subtitle: subtitle || "把复杂的事，说成一句话。", points };
}

async function claudeDesign(text, count, apiKey){
  const prompt = `把下面的文本设计成 ${count} 张知识卡片的内容，返回 JSON 数组，每个对象含：`
    + `title(大标题,简短), en(英文小标,可空), subtitle(一句话副标题), `
    + `points(数组,每项 [小标题, 一句说明], 2-4 条)。只返回 JSON。\n\n文本：\n${text}`;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method:"POST",
    headers:{ "x-api-key":apiKey, "anthropic-version":"2023-06-01",
              "anthropic-dangerous-direct-browser-access":"true", "content-type":"application/json" },
    body: JSON.stringify({ model:"claude-sonnet-4-6", max_tokens:2000,
                           messages:[{role:"user", content:prompt}] }),
  });
  if(!res.ok) throw new Error("Claude API "+res.status);
  const data = await res.json();
  let txt = data.content[0].text.trim().replace(/^```[a-z]*|```$/gm,"").trim();
  const arr = JSON.parse(txt);
  return arr.slice(0,count).map(c=>({
    title:c.title||"", en:c.en||"", subtitle:c.subtitle||"",
    // FIX #1: normalize every point to exactly 2 strings
    points:(c.points||[]).map(p=>Array.isArray(p) ? [String(p[0]??""), String(p[1]??"")] : [String(p),""]),
  }));
}

async function makeCards(text, count){
  const cfg = await getSettings();
  if(cfg.useClaude && cfg.apiKey){
    try { const cards = await claudeDesign(text, count, cfg.apiKey); if(cards.length) return cards; }
    catch(e){ console.warn("Claude design failed, falling back to local:", e); }
  }
  const base = distill(text);
  const pts = base.points;
  const per = Math.max(1, Math.ceil(pts.length / count));
  const chunks = [];
  for(let i=0;i<pts.length;i+=per) chunks.push(pts.slice(i,i+per));
  if(!chunks.length) chunks.push(pts);
  const circ = "①②③④⑤⑥";
  const cards = [];
  for(let i=0;i<count;i++){
    const chunk = i<chunks.length ? chunks[i] : chunks[chunks.length-1];
    cards.push({ title: base.title + (count>1 ? " "+circ[i] : ""),
                 en: base.en, subtitle: base.subtitle, points: chunk.slice(0,4) });
  }
  return cards;
}

/* ---------- card HTML builders ---------- */
function buildBase(styleId, w, h, card){
  const p = BASE_PALETTES[styleId];
  const [pt, ph, pb] = p.pad;
  // NOTE: html2canvas (1.4.1) does not render flexbox/grid reliably, so this
  // layout uses only block flow + float + absolute positioning.
  const css = `
#pc-stage .card{--bg:${p.bg};--accent:${p.accent};--ink:${p.ink};--ink-soft:${p.inkSoft};--line:${p.line};--serif:${p.serif};--sans:"Noto Sans SC",sans-serif;
 width:${w}px;height:${h}px;padding:${pt}px ${ph}px ${pb}px;position:relative;overflow:hidden;background:var(--bg);color:var(--ink);font-family:var(--sans);-webkit-font-smoothing:antialiased}
#pc-stage .top{padding-bottom:26px;border-bottom:2px solid var(--ink);overflow:hidden}
#pc-stage .top .no{float:left;font-family:"Playfair Display",serif;font-style:italic;font-size:34px;color:var(--accent)}
#pc-stage .top .course{float:right;font-size:22px;letter-spacing:5px;color:var(--ink-soft);text-transform:uppercase;line-height:46px;white-space:nowrap}
#pc-stage .title-block{margin-top:58px}
#pc-stage .tag{display:inline-block;background:var(--accent);color:#fff;font-size:21px;font-weight:700;letter-spacing:7px;padding:9px 20px 8px;border-radius:3px;margin-bottom:28px}
#pc-stage h1{font-family:var(--serif);font-weight:900;font-size:82px;line-height:1.1;color:var(--ink)}
#pc-stage h1 .en{font-family:"Playfair Display",serif;font-style:italic;font-weight:900;color:var(--accent)}
#pc-stage .subtitle{margin-top:26px;font-size:30px;font-weight:300;line-height:1.55;color:var(--ink-soft);max-width:780px}
#pc-stage .points{margin-top:50px}
#pc-stage .point{padding:32px 0;border-top:1px solid var(--line);overflow:hidden}
#pc-stage .point.last{border-bottom:1px solid var(--line)}
#pc-stage .idx{float:left;width:88px;font-family:"Playfair Display",serif;font-weight:700;font-size:54px;line-height:1;color:var(--accent)}
#pc-stage .body{margin-left:122px}
#pc-stage .pt-title{font-family:var(--serif);font-weight:700;font-size:37px;color:var(--ink);margin-bottom:10px}
#pc-stage .pt-desc{font-size:25px;font-weight:300;line-height:1.5;color:var(--ink-soft)}
#pc-stage .footer{position:absolute;left:${ph}px;right:${ph}px;bottom:${pb}px;padding-top:26px;border-top:2px solid var(--ink);overflow:hidden}
#pc-stage .footer .brand{float:left;font-family:"Playfair Display",serif;font-weight:700;font-size:26px;color:var(--ink)}
#pc-stage .footer .brand span{color:var(--accent)}
#pc-stage .footer .meta{float:right;font-size:20px;letter-spacing:3px;color:var(--ink-soft);line-height:26px;white-space:nowrap}`;
  const en = card.en ? `<br><span class="en">${esc(card.en)}</span>` : "";
  let pts = "";
  const n = card.points.length;
  card.points.forEach(([t,d],i)=>{
    const desc = d ? `<div class="pt-desc">${esc(d)}</div>` : "";
    pts += `<div class="point${i===n-1?" last":""}"><div class="idx">${String(i+1).padStart(2,"0")}</div>`
         + `<div class="body"><div class="pt-title">${esc(t)}</div>${desc}</div></div>`;
  });
  const html = `<div class="card"><div class="top"><div class="no">No. 01</div><div class="course">pretty-card</div></div>`
    + `<div class="title-block"><div class="tag">CONCEPT</div><h1>${esc(card.title)}${en}</h1>`
    + `<div class="subtitle">${esc(card.subtitle)}</div></div>`
    + `<div class="points">${pts}</div>`
    + `<div class="footer"><div class="brand">pretty<span>·</span>card</div><div class="meta">AI 设计 · 一键成图</div></div></div>`;
  return { css, html };
}

function buildJournal(styleId, w, h, card){
  const t = JOURNAL_THEMES[styleId];
  // html2canvas-safe: block flow + float + absolute (no flexbox).
  let css = `
#pc-stage .card{--ink:${t.ink};--ink-soft:${t.inkSoft};--terra:${t.terra};--sage:${t.sage};--blue:${t.blue};--rose:${t.rose};--hand:"Caveat",cursive;--display:${t.display};--sans:"Noto Sans SC",sans-serif;
 width:${w}px;height:${h}px;padding:74px 76px;position:relative;overflow:hidden;background:${t.paper};color:var(--ink);font-family:var(--sans);-webkit-font-smoothing:antialiased}
#pc-stage .sheet{position:relative;height:100%;background:${t.sheet};border-radius:${t.sheetR};box-shadow:0 24px 60px rgba(74,65,56,.13);padding:58px 60px 44px}
#pc-stage .washi{position:absolute;width:230px;height:56px;opacity:.9}
#pc-stage .t1{top:36px;left:60px;transform:rotate(-7deg);background:repeating-linear-gradient(45deg,var(--terra) 0 12px,${lighten(t.terra,.45)} 12px 24px);opacity:.85}
#pc-stage .t2{top:44px;right:56px;transform:rotate(6deg);width:200px;background:repeating-linear-gradient(90deg,var(--sage) 0 16px,${lighten(t.sage,.45)} 16px 28px);opacity:.8}
#pc-stage .t3{bottom:30px;right:110px;transform:rotate(-5deg);width:180px;height:48px;background:repeating-linear-gradient(45deg,var(--blue) 0 12px,${lighten(t.blue,.45)} 12px 24px);opacity:.78}
#pc-stage .head{overflow:hidden}
#pc-stage .hl{float:left}
#pc-stage .d-big{font-family:var(--hand);font-size:70px;font-weight:700;color:var(--terra);line-height:.9}
#pc-stage .d-sub{font-size:23px;letter-spacing:4px;color:var(--ink-soft);margin-top:6px}
#pc-stage .weather{float:right;text-align:right;font-family:var(--hand);font-size:38px;color:var(--blue)}
#pc-stage .weather small{display:block;font-size:19px;letter-spacing:3px;color:var(--ink-soft)}
#pc-stage .title{margin-top:30px}
#pc-stage .stamp{display:inline-block;font-size:18px;letter-spacing:6px;color:#fff;background:var(--sage);padding:7px 16px;border-radius:4px;transform:rotate(-2deg);white-space:nowrap}
#pc-stage .title h1{font-family:var(--display);font-weight:900;font-size:74px;color:var(--ink);margin-top:14px;letter-spacing:1px}
#pc-stage .title .en{font-family:var(--hand);font-size:42px;font-weight:600;color:var(--terra);margin-top:2px}
#pc-stage .list{margin-top:30px}
#pc-stage .item{overflow:hidden;margin-bottom:22px}
#pc-stage .box{float:left;width:34px;height:34px;border:3px solid var(--ink-soft);border-radius:8px;margin-right:22px;position:relative}
#pc-stage .item.done .box{background:var(--sage);border-color:var(--sage)}
#pc-stage .item.done .box::after{content:"✓";position:absolute;left:0;right:0;top:-4px;color:#fff;font-size:30px;text-align:center;font-weight:700}
#pc-stage .tag{float:right;font-family:var(--hand);font-size:30px;color:var(--rose);line-height:38px}
#pc-stage .txt{display:block;overflow:hidden;font-size:31px;color:var(--ink);line-height:38px}
#pc-stage .item.done .txt{color:var(--ink-soft);text-decoration:line-through;text-decoration-color:var(--terra)}
#pc-stage .mood{overflow:hidden;margin-top:28px}
#pc-stage .mood .lbl{float:left;font-family:var(--hand);font-size:36px;color:var(--blue);margin-right:16px;line-height:30px}
#pc-stage .dot{display:inline-block;width:30px;height:30px;border-radius:50%;border:3px solid var(--terra);margin-right:14px;vertical-align:middle}
#pc-stage .dot.fill{background:var(--terra)}
#pc-stage .note{position:absolute;left:60px;right:60px;bottom:102px;border:2.5px dashed var(--blue);border-radius:14px;padding:24px 28px;background:${rgba(t.blue,.08)}}
#pc-stage .note .pin{position:absolute;top:-16px;left:40px;font-family:var(--hand);font-size:28px;background:var(--rose);color:#fff;padding:4px 16px;border-radius:20px;transform:rotate(-3deg)}
#pc-stage .note p{font-family:var(--display);font-size:29px;line-height:1.5;color:var(--ink);font-weight:600}
#pc-stage .foot{position:absolute;left:60px;right:60px;bottom:40px;overflow:hidden}
#pc-stage .foot .brand{float:left;font-family:var(--hand);font-size:33px;color:var(--terra)}
#pc-stage .foot .doodle{float:right;font-size:25px;color:var(--sage);letter-spacing:8px}`;
  if(t.box==="round") css += `\n#pc-stage .box{border-radius:50%}`;
  if(t.check==="heart") css += `\n#pc-stage .item.done .box::after{content:"♥";font-size:21px;top:-2px}`;
  if(t.stamp==="outline") css += `\n#pc-stage .stamp{background:transparent;color:var(--terra);border:2.5px solid var(--terra)}`;

  const pts = (card.points && card.points.length) ? card.points : [[card.title,""]];
  const tags = ["done ♡","done ♡","now ✶","soon ☼"];
  const doneCount = Math.max(1, Math.floor(pts.length/2));
  let items = "";
  pts.slice(0,5).forEach(([t0],i)=>{
    const done = i<doneCount ? " done" : "";
    items += `<div class="item${done}"><span class="box"></span><span class="tag">${tags[Math.min(i,3)]}</span>`
           + `<span class="txt">${esc(t0)}</span></div>`;
  });
  const note = esc(card.subtitle) || "把想做的事写下来，就完成了一半。";
  const en = esc(card.en) || "slow living, little joys ~";
  const html = `<div class="card"><span class="washi t1"></span><span class="washi t2"></span><span class="washi t3"></span>`
    + `<div class="sheet"><div class="head"><div class="hl"><div class="d-big">Today</div><div class="d-sub">2026 · 手帐</div></div>`
    + `<div class="weather">☀️ 晴<small>记录此刻</small></div></div>`
    + `<div class="title"><span class="stamp">TODAY'S NOTE</span><h1>${esc(card.title)}</h1><div class="en">${en}</div></div>`
    + `<div class="list">${items}</div>`
    + `<div class="note"><span class="pin">note ✎</span><p>${note}</p></div>`
    + `<div class="foot"><span class="brand">my little journal</span><span class="doodle">✦ ✿ ✦</span></div></div></div>`;
  return { css, html };
}

function buildCard(styleId, w, h, card){
  return styleId.startsWith("journal") ? buildJournal(styleId, w, h, card) : buildBase(styleId, w, h, card);
}

/* ---------- render to PNG ---------- */
const FONT_FAMILIES = ['"Noto Sans SC"','"Noto Serif SC"','"ZCOOL KuaiLe"','"Caveat"','"Playfair Display"','"Baloo 2"'];

// Load the EXACT glyphs the card uses, for every family, so CJK display fonts
// (e.g. ZCOOL KuaiLe) are ready before the DOM is captured — otherwise the live
// DOM paints a fallback and the screenshot freezes that fallback.
async function loadFontsFor(cardEl){
  const sample = (cardEl.innerText || "") + "今日手帐记录此刻早起喝读写散步晴";
  const jobs = [];
  for(const f of FONT_FAMILIES) for(const wt of ["400","700","900"]) jobs.push(document.fonts.load(`${wt} 80px ${f}`, sample));
  try { await Promise.all(jobs); } catch(_){}
  try { await document.fonts.ready; } catch(_){}
}

async function renderToPng({css, html}, w, h){
  const stage = document.getElementById("pc-stage");
  stage.innerHTML = `<style>${css}</style>${html}`;
  const cardEl = stage.querySelector(".card");
  await loadFontsFor(cardEl);
  await new Promise(r=>setTimeout(r, 160));   // let layout settle with loaded fonts
  // modern-screenshot uses the real browser layout engine (SVG foreignObject)
  // and inlines web fonts — far more faithful than html2canvas for CJK + complex CSS.
  const dataUrl = await modernScreenshot.domToPng(cardEl, {
    width: w, height: h, scale: 2, backgroundColor: null,
  });
  stage.innerHTML = "";
  return dataUrl;
}

/* ---------- settings (chrome.storage) ---------- */
function getSettings(){
  return new Promise(resolve=>{
    try {
      chrome.storage.local.get(["apiKey","useClaude"], v=>resolve({ apiKey:v.apiKey||"", useClaude:!!v.useClaude }));
    } catch(_) { resolve({ apiKey:"", useClaude:false }); }
  });
}
function saveSettings(patch){
  try { chrome.storage.local.set(patch); } catch(_) {}
}

/* ---------- UI wiring ---------- */
function $(id){ return document.getElementById(id); }

function buildThumbs(){
  const wrap = $("thumbs");
  STYLES.forEach(s=>{
    const c = s.chip;
    const t = document.createElement("div");
    t.className = "thumb" + (s.id===state.style ? " active":"");
    const ff = c.j ? "'Comic Sans MS','Noto Sans SC',cursive" : (c.serif ? "Georgia,'Noto Serif SC',serif" : "Inter,sans-serif");
    t.innerHTML = `<div class="preview" style="background:${c.bg}">
        <div class="bar" style="background:${c.accent}"></div>
        <div class="h" style="color:${c.ink};font-family:${ff}">${c.j?"今日 ✎":"标题 Aa"}</div>
        <div class="l" style="background:${c.sub}"></div>
        <div class="l s" style="background:${c.accent}"></div>
      </div><span class="name">${s.name}</span>`;
    t.onclick = ()=>{ state.style=s.id;
      document.querySelectorAll(".thumb").forEach(x=>x.classList.remove("active"));
      t.classList.add("active"); updateSum(); };
    wrap.appendChild(t);
  });
}

function wirePills(id, key, cast){
  document.querySelectorAll(`#${id} .pill`).forEach(p=>{
    p.onclick = ()=>{
      document.querySelectorAll(`#${id} .pill`).forEach(x=>x.classList.remove("active"));
      p.classList.add("active"); state[key]=cast(p.dataset.v); updateSum();
    };
  });
}

function updateSum(){
  const name = (STYLES.find(s=>s.id===state.style)||{}).name || state.style;
  $("sum").innerHTML = `<b>${name}</b> · <b>${state.count}</b> 张 · ${SIZE_NAMES[state.size]}`;
}

function flash(msg){ $("result").innerHTML = `<div class="err">${msg}</div>`; }
function loading(){
  const name = (STYLES.find(s=>s.id===state.style)||{}).name || state.style;
  $("result").innerHTML = `<div class="spinner"></div>
    <div class="loading-txt"><span class="step">设计排版中…</span><br>正在生成 ${state.count} 张「${name}」卡片</div>`;
}
function showResults(images){
  if(!images.length){ flash("没有生成任何图片"); return; }
  const g = document.createElement("div"); g.className = "gallery";
  images.forEach((src,i)=>{
    const card = document.createElement("div");
    card.className = "shot"; card.style.animationDelay = (i*0.12)+"s";
    card.innerHTML = `<img src="${src}" alt="card ${i+1}">
      <a class="dl" href="${src}" download="pretty-card-${state.style}-${i+1}.png">⬇ 下载第 ${i+1} 张</a>`;
    g.appendChild(card);
  });
  const r = $("result"); r.innerHTML = ""; r.appendChild(g);
}

async function onGenerate(){
  const text = $("text").value.trim();
  if(!text){ flash("请先在左侧输入文本 🙂"); return; }
  const btn = $("gen"); btn.disabled = true; btn.textContent = "生成中…";
  loading();
  try {
    const cards = await makeCards(text, state.count);
    const [w,h] = SIZES[state.size] || SIZES.xhs;
    const images = [];
    for(const card of cards){ images.push(await renderToPng(buildCard(state.style, w, h, card), w, h)); }
    showResults(images);
  } catch(e){
    flash("😕 生成失败：" + (e && e.message ? e.message : e));
    console.error(e);
  } finally {
    btn.disabled = false; btn.textContent = "✦ 生成卡片";
  }
}

async function init(){
  // offscreen render stage
  const stage = document.createElement("div");
  stage.id = "pc-stage";
  stage.style.cssText = "position:fixed;left:0;top:0;z-index:-1;pointer-events:none;";
  document.body.appendChild(stage);

  buildThumbs();
  wirePills("count","count",v=>parseInt(v,10));
  wirePills("size","size",v=>v);
  $("text").addEventListener("input", e=>{ $("count-chars").textContent = e.target.value.length+" 字"; });
  $("gen").onclick = onGenerate;
  updateSum();

  // settings
  const cfg = await getSettings();
  $("apikey").value = cfg.apiKey;
  $("useclaude").checked = cfg.useClaude;
  $("apikey").addEventListener("change", e=>saveSettings({ apiKey:e.target.value.trim() }));
  $("useclaude").addEventListener("change", e=>saveSettings({ useClaude:e.target.checked }));
}

document.addEventListener("DOMContentLoaded", init);
