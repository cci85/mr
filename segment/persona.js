// 市場區隔分析頁：persona 卡片。文字取自表3，由網頁畫；人物圖由使用者用 AI 繪圖工具產生後放進卡片。
// 1. 只列相對集中（▲）的類別，沒有的項目省略；「低集中輪廓」與混合多個品牌的題組（例如 B1_省油、B2_省油）不放。
// 2. 繪圖指令只用動機、情境與有差別的基本資料，不寫品牌，也不放文字，避免圖上出現錯字或資料沒有的特徵。
// 3. 人物圖存成「persona人物圖_研究_4群_1群名」，重新開啟時自動帶回；群名或群數改變就不帶回，避免放錯群。
// 用法：放在頁面主程式之後；主程式以 window.SegPage 提供資料與共用函式，並在表3 更新時呼叫 window.Persona.render()。
(() => {
  const P = window.SegPage, box = document.getElementById("persona-box"); if (!P || !box) return;
  const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif', W = 720, IMG_H = 405, PAD = 36, SC = 2;
  const COLORS = ["#28594f", "#95591b", "#3b5b8c", "#7a4a78", "#5f6328"];
  const NOTE = "這是這一群相對於全體的傾向，不是每個人都這樣，也不是真實人物。";
  const esc = P.esc, safe = s => String(s).replace(/["'`$\\/:*?<>|%\s]/g, "_");
  const imgs = new Map();      // 圖檔鍵 → HTMLImageElement
  const off = new Set(), seen = new Set();   // 不放進卡片的列；卡片以圖為主，預設只列動機、情境與品牌，其他由使用者勾選
  let timer = null, seq = 0, cards = [];

  /* ---------- 卡片資料 ---------- */
  function brandMixed() {      // 同一代碼有兩個以上編號的複選題：每個品牌各問一次，合在一起看不出是哪個品牌
    const m = {}; P.S.headers.forEach(h => { const x = /^([A-Za-z]+)(\d+)_/.exec(h); if (x) (m[x[1]] = m[x[1]] || new Set()).add(x[2]); });
    return new Set(Object.keys(m).filter(k => m[k].size > 1).map(k => P.S.groupNames[k] || "代碼 " + k));
  }
  function data() {
    const c = P.curRun(), n = P.S.seg.n, mix = brandMixed();
    const rows = P.kitT3Rows().filter(r => !["人數", "百分比", P.T3_LOW].includes(r[0]) && !mix.has(r[0]) && r[1].some(v => v !== "—"));
    rows.forEach(r => { if (!seen.has(r[0])) { seen.add(r[0]); if (r[0] !== "消費動機" && !SIT.test(r[0]) && !BRAND.test(r[0])) off.add(r[0]); } });
    return { rows, mix: [...mix], list: c.N.map((x, g) => ({ g, k: c.k, name: P.slabel(g), n: x, pct: Math.round(x / n * 100), rows: rows.map(r => [r[0], r[1][g]]).filter(r => r[1] !== "—") })) };
  }
  const base = d => "persona人物圖_" + safe(P.stamp()) + "_" + d.k + "群_" + (d.g + 1) + safe(d.name);

  /* ---------- 繪圖指令 ---------- */
  // 網頁不使用 AI：把這一群的資料交給繪圖工具，由它先想一個看得懂的場景，再畫圖。品牌列不放，避免畫出廠牌。
  const BRAND = /品牌|車款|廠牌|車型|業者/, SIT = /情境|場合|時機/;
  const DEMO = [[/性別/, "性別"], [/年齡|年紀/, "年齡"], [/婚|子女|家庭|小孩/, "家庭狀況"]];
  function prompt(d) {
    const target = (window.MRSurveyTarget || (document.getElementById("pos-target-name") || {}).value || "").trim();
    const use = d.rows.filter(r => r[0] !== "消費動機" && !BRAND.test(r[0])), none = DEMO.filter(x => !use.some(r => x[0].test(r[0]) && !SIT.test(r[0]))).map(x => x[1]);
    const L = ["請依下面的市場調查資料，先想一個場景，再畫一張圖，讓人不看文字，也能看出這是哪一種消費者。", "",
      "【這一群消費者】", "名稱：" + d.name];
    if (target) L.push("購買或使用的產品：" + target);
    L.push("最在意的事：" + P.motives(d.g).join("；"));
    use.forEach(r => L.push(r[0] + "：" + r[1]));
    L.push("（以上是和全體相比較多的傾向，不是每個人都這樣）", "",
      "【第一步：把資料變成看得見的東西】",
      "1. 「最在意的事」是畫面的主角，要用動作或物品直接表現出來，不能只靠表情。",
      "2. " + (use.some(r => SIT.test(r[0])) ? "從情境中選一個最能表現「最在意的事」的當場景，不要把所有情境塞在一起。" : "資料沒有特別集中的情境，請依「最在意的事」選一個日常場景。"),
      "3. 再從其他資料挑 2 至 4 項看得見的線索，例如人物、隨身物品或背景；看不見的（例如預算、次數）不用畫。",
      "4. 只用資料裡有的特徵，不要自己增加。" + (none.length ? "沒有列出" + none.join("、") + "，表示沒有資料或沒有特別的傾向，不要刻意強調。" : ""),
      "5. 有兩個人以上時，不要固定男女的分工；人物外觀自然多樣，不要用刻板印象。",
      "先在回覆中用三行文字寫出：場景、主要動作、畫面上的線索各對應哪一項資料。這三行不要寫在圖上。", "",
      "【第二步：畫圖】",
      "- 橫式 16:9，只畫一張完整的場景，主角和關鍵物品放在中央，一眼就看得到。",
      "- 這是一組 " + d.k + " 張插畫的其中一張，請用固定的風格：米白色淺背景、細線條、柔和的平塗色彩、明亮均勻的光線；不要畫成夜晚或偏暗的畫面。主色接近 " + COLORS[d.g % COLORS.length] + "，只用在衣服或主要物品上。",
      "- 產品要符合類別的一般外觀" + (/休旅車/.test(target) ? "（車身較高的休旅車，不是轎車或旅行車）" : "") + "，但不能是可以辨認的真實商品。",
      "- 使用產品的方式要安全、合理" + (/車/.test(target) ? "：開車或坐車的人都要清楚看得到繫好的安全帶，兒童坐在兒童座椅" : "") + "。",
      "- 不要出現任何文字、數字、品牌標誌、車牌號碼或浮水印，也不要畫成真實人物。");
    return L.join("\n");
  }

  /* ---------- 畫卡片 ---------- */
  const cv = document.createElement("canvas").getContext("2d");
  function wrap(t, font, w) {
    cv.font = font; const out = []; let line = "";
    const parts = String(t).split(/(?<=[、；])/);      // 優先在頓號後換行，太長才拆字
    for (const p of parts) {
      if (cv.measureText(line + p).width <= w) { line += p; continue; }
      if (line) { out.push(line); line = ""; }
      for (const ch of p) { if (cv.measureText(line + ch).width > w) { out.push(line); line = ""; } line += ch; }
    }
    if (line) out.push(line); return out;
  }
  const LAB_W = 150, F_V = "500 24px " + FONT, F_L = "500 20px " + FONT, F_N = "400 17px " + FONT, F_H = "700 38px " + FONT;
  function layout(d) {
    const rows = d.rows.filter(r => !off.has(r[0])).map(r => ({ lab: wrap(r[0], F_L, LAB_W - 14), val: wrap(r[1], F_V, W - PAD * 2 - LAB_W) }));
    const head = wrap(d.name, F_H, W - PAD * 2 - 200), h = rows.reduce((s, r) => s + Math.max(r.val.length * 36, r.lab.length * 30) + 18, 0);
    return { rows, head, h: IMG_H + 34 + head.length * 48 + 50 + h + 60 };
  }
  function person(x, cx, base, s, a) {
    x.globalAlpha = a; x.beginPath(); x.arc(cx, base - 118 * s, 38 * s, 0, 7); x.fill();
    x.beginPath(); x.moveTo(cx - 76 * s, base); x.bezierCurveTo(cx - 76 * s, base - 92 * s, cx + 76 * s, base - 92 * s, cx + 76 * s, base); x.closePath(); x.fill(); x.globalAlpha = 1;
  }
  function draw(x, d, L, H, im) {
    const col = COLORS[d.g % COLORS.length];
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.textBaseline = "alphabetic"; x.textAlign = "left";
    if (im) {
      const r = Math.max(W / im.naturalWidth, IMG_H / im.naturalHeight), w = im.naturalWidth * r, h = im.naturalHeight * r;
      x.save(); x.beginPath(); x.rect(0, 0, W, IMG_H); x.clip(); x.drawImage(im, (W - w) / 2, (IMG_H - h) / 2, w, h); x.restore();
    } else {
      x.save(); x.beginPath(); x.rect(0, 0, W, IMG_H); x.clip(); x.fillStyle = col; x.globalAlpha = .12; x.fillRect(0, 0, W, IMG_H); x.globalAlpha = 1;
      person(x, W / 2 - 150, IMG_H, 1.35, .35); person(x, W / 2 + 150, IMG_H, 1.35, .35); person(x, W / 2, IMG_H, 1.8, .85); x.restore();
    }
    x.fillStyle = col; x.fillRect(0, IMG_H, W, 8);
    let y = IMG_H + 34; x.font = F_H; L.head.forEach(t => { x.fillText(t, PAD, y + 36); y += 48; });
    x.textAlign = "right"; x.font = "700 38px " + FONT; x.fillText(d.pct + "%", W - PAD, IMG_H + 70); x.font = "400 19px " + FONT; x.fillStyle = "#655e4d"; x.fillText(d.n + " 人", W - PAD, IMG_H + 100); x.textAlign = "left";
    y += 34; x.fillStyle = "#e6e1d5"; x.fillRect(PAD, y, W - PAD * 2, 2); y += 16;
    L.rows.forEach(r => {
      x.font = F_L; x.fillStyle = "#655e4d"; r.lab.forEach((t, i) => x.fillText(t, PAD, y + 25 + i * 30));
      x.font = F_V; x.fillStyle = "#232019"; r.val.forEach((t, i) => x.fillText(t, PAD + LAB_W, y + 26 + i * 36));
      y += Math.max(r.val.length * 36, r.lab.length * 30) + 18;
    });
    x.font = F_N; x.fillStyle = "#655e4d"; x.fillText(NOTE, PAD, H - 24);
    x.strokeStyle = "#ddd7c9"; x.lineWidth = 2; x.strokeRect(1, 1, W - 2, H - 2);
  }
  async function fonts(D) {
    const t = D.list.map(d => d.name + d.rows.map(r => r.join("")).join("")).join("") + NOTE + "0123456789% 人";
    try { await Promise.race([Promise.all(["400 17px ", "500 24px ", "700 38px "].map(f => document.fonts.load(f + '"Noto Sans TC"', t))), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  }

  /* ---------- 人物圖 ---------- */
  const toImg = blob => new Promise((res, rej) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = () => { URL.revokeObjectURL(u); rej(); }; i.src = u; });
  const err = t => { const m = document.getElementById("pe-msg"); if (m) m.innerHTML = t ? '<div class="notice warn">' + esc(t) + "</div>" : ""; };
  async function setImg(d, blob) {
    if (!blob || !/^image\/(png|jpe?g|webp)$/.test(blob.type)) { err("請選擇 PNG、JPG 或 WebP 圖檔。"); return; }
    let im; try { im = await toImg(blob); } catch (e) { err("這個圖檔讀不出來，請換一張。"); return; }
    err(""); imgs.set(base(d), im); paint();
    if (window.MRStore) window.MRStore.save(base(d) + "." + blob.type.split("/")[1].replace("jpeg", "jpg"), blob, "persona");
  }
  async function restore(D) {
    if (!window.MRStore) return false;
    let L = []; try { L = await window.MRStore.list(); } catch (e) { return false; }
    let hit = false;
    for (const d of D.list) { const b = base(d); if (imgs.has(b)) continue;
      const f = L.filter(x => x.name.replace(/\.(png|jpg|webp)$/i, "") === b).sort((a, z) => z.mtime - a.mtime)[0]; if (!f) continue;
      try { imgs.set(b, await toImg(await f.get())); hit = true; } catch (e) {} }
    return hit;
  }

  /* ---------- 畫面 ---------- */
  function paint() {
    const D = data(), Ls = D.list.map(layout), H = Math.max(...Ls.map(l => l.h));
    cards = D.list.map((d, i) => {
      const c = document.getElementById("pe-c" + i); if (!c) return null;
      c.width = W * SC; c.height = H * SC; const x = c.getContext("2d"); x.setTransform(SC, 0, 0, SC, 0, 0); draw(x, d, Ls[i], H, imgs.get(base(d)));
      c.setAttribute("aria-label", d.name + "，" + d.n + " 人，" + d.pct + "%。" + d.rows.map(r => r[0] + "：" + r[1]).join("；"));
      document.getElementById("pe-x" + i).hidden = !imgs.get(base(d));
      return { c, d };
    }).filter(Boolean);
  }
  const canvasBlob = c => new Promise(r => c.toBlob(r, "image/png"));
  async function download(c, name) {
    const u = URL.createObjectURL(await canvasBlob(c)), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
  function sheet() {
    const n = cards.length, col = n === 4 || n === 2 ? 2 : 3, row = Math.ceil(n / col), g = 24, H = cards[0].c.height / SC, S2 = 1.5;
    const c = document.createElement("canvas"), w = col * W + (col + 1) * g, h = row * H + (row + 1) * g; c.width = w * S2; c.height = h * S2;
    const x = c.getContext("2d"); x.setTransform(S2, 0, 0, S2, 0, 0); x.imageSmoothingQuality = "high"; x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
    cards.forEach((k, i) => x.drawImage(k.c, g + (i % col) * (W + g), g + Math.floor(i / col) * (H + g), W, H)); return c;
  }
  async function build() {
    const id = ++seq, ok = P.S.seg && P.curRun() && P.S.prof && P.S.prof.K === P.curRun().k;
    box.hidden = !ok; if (!ok) return;
    const D = data(), un = D.list.filter(d => /^集群\d+$/.test(d.name));
    let h = '<h3 class="kit-h">persona 卡片</h3><p class="hint">把表3 整理成每群一張的卡片。卡片以圖為主，文字由網頁依表3 產生；圖請用 AI 繪圖工具（如 Gemini）畫，再放進卡片。persona 是一群人的傾向，用來幫助討論，不能當成新的研究結果。</p>';
    if (un.length) h += '<div class="notice warn">還有區隔沒有命名，請先在步驟 3 填入區隔名稱。</div>';
    h += '<ol class="hint"><li>按卡片下方的「複製繪圖指令」，貼給 Gemini。它會先寫出場景與線索，再畫圖；一群用一個新對話，圖比較不會互相影響。</li><li>對照表3 檢查：不看文字，看得出是哪一群嗎？有沒有加入資料沒有的特徵、文字或廠牌標誌？不符合就請它重畫。</li><li>在 Gemini 複製圖片後按「貼上圖片」，或按「選擇圖片」選檔。</li></ol>';
    h += '<div class="row small">卡片要列出：' + D.rows.map((r, i) => '<label class="inline"><input type="checkbox" data-nosave data-row="' + i + '"' + (off.has(r[0]) ? "" : " checked") + '>' + esc(r[0]) + "</label>").join("") + "</div>";
    if (D.mix.length) h += '<p class="hint small">「' + D.mix.map(esc).join("」「") + "」把多個品牌的特質合在一列，看不出是哪一個品牌，所以不放進卡片。</p>";
    h += '<div id="pe-msg"></div><div class="pe-grid">' + D.list.map((d, i) => '<div class="pe-card"><canvas id="pe-c' + i + '" role="img"></canvas><div class="row"><button type="button" data-pe="p" data-i="' + i + '">複製繪圖指令</button><button type="button" data-pe="v" data-i="' + i + '">貼上圖片</button><label class="pe-file">選擇圖片<input type="file" data-nokeep data-i="' + i + '" accept="image/png,image/jpeg,image/webp"></label><button type="button" data-pe="d" data-i="' + i + '">下載這張</button><button type="button" data-pe="x" data-i="' + i + '" id="pe-x' + i + '" hidden>移除圖片</button></div><details><summary>檢視繪圖指令</summary><pre class="prompt" id="pe-t' + i + '"></pre></details></div>').join("") + "</div>";
    h += '<div class="row"><button type="button" class="primary" data-pe="all">下載合併圖（' + D.list.length + " 張卡片）</button></div>";
    box.innerHTML = h; D.list.forEach((d, i) => { document.getElementById("pe-t" + i).textContent = prompt(d); }); paint();
    await fonts(D); if (id !== seq) return; paint(); if (await restore(D) && id === seq) paint();
  }
  box.addEventListener("change", e => {
    const t = e.target;
    if (t.dataset.row !== undefined) { const r = data().rows[+t.dataset.row]; if (r) t.checked ? off.delete(r[0]) : off.add(r[0]); paint(); }
    else if (t.type === "file" && t.files[0]) { setImg(cards[+t.dataset.i].d, t.files[0]); t.value = ""; }
  });
  box.addEventListener("click", async e => {
    const b = e.target.closest("button[data-pe]"); if (!b) return; const k = cards[+b.dataset.i], st = safe(P.stamp());
    if (b.dataset.pe === "p") { document.getElementById("pe-t" + b.dataset.i).textContent = prompt(k.d); P.copyText(prompt(k.d), "已複製「" + k.d.name + "」的繪圖指令"); }
    else if (b.dataset.pe === "d") download(k.c, "persona_" + st + "_" + (k.d.g + 1) + safe(k.d.name) + ".png");
    else if (b.dataset.pe === "x") { imgs.set(base(k.d), null); paint(); if (window.MRStore && window.MRStore.folder) err("已從卡片移除。圖檔「" + base(k.d) + "」還在資料夾，重新開啟會再帶入；不需要時請從資料夾刪除。"); }
    else if (b.dataset.pe === "all") download(sheet(), "persona_" + st + "_全部.png");
    else if (b.dataset.pe === "v") {
      try { const its = await navigator.clipboard.read(); for (const it of its) { const ty = it.types.find(x => /^image\//.test(x)); if (ty) { setImg(k.d, await it.getType(ty)); return; } } err("剪貼簿裡沒有圖片。請先在 Gemini 的圖片上按右鍵，選「複製圖片」。"); }
      catch (x) { err("瀏覽器沒有允許讀取剪貼簿，請改用「選擇圖片」。"); }
    }
  });
  window.Persona = { render: () => { clearTimeout(timer); timer = setTimeout(build, 250); } };
  window.addEventListener("mr-research", () => { if (!box.hidden) window.Persona.render(); });
  window.Persona.render();
})();
