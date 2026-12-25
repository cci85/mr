// 選項檢查：依講義〈市場定義與複選題問卷〉第 4 節的檢查表檢查問卷，只提醒、不禁止。
// 依據：Allenby & Brazell (2016) 附錄 A；Esteban-Bravo & Vidal-Sanz (2021) 第 13 章；Sarstedt & Mooi (2019) 第 4 章。
// 用文字規則自動判斷的方式是本工具自己的設計，判斷不了的項目請研究者自行檢查。
(() => {
  const OTHER = /^(其他|其它)/, NONE = /^以上皆[非無不]/;
  const MULTI = /複選|最多選|可選/, STOP = /不列入樣本|停止作答|結束作答/;
  const CATS = ["產品或品牌", "使用情境", "媒體接觸", "通路使用"];
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const NUM = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  const toNum = s => /^\d+$/.test(s) ? +s : s.length === 1 ? NUM[s] || 1 : s === "半" ? 0.5
    : s[0] === "十" ? 10 + (NUM[s[1]] || 0) : (NUM[s[0]] || 1) * (s[1] === "十" ? 10 : 1) + (NUM[s[2]] || 0);

  function category(x) {
    if (/資訊|訊息|媒體|得知/.test(x)) return CATS[2];
    if (/情境|場合|時候|時機|用途|情況/.test(x)) return CATS[1];
    if (/通路|商圈|地點|(哪裡|哪裏|哪些地方|哪些方式).{0,8}(購買|買|取得|消費)|(購買|取得|消費).{0,6}(哪裡|哪裏)/.test(x)) return CATS[3];
    if (/品牌|車款|廠牌|業者|產品|供應商|(考慮|買|喝|吃|用|使用|購買|去|造訪)過/.test(x)) return CATS[0];
    return "";
  }
  /* 期間：只檢查詢問過去行為的題目；回傳 ok、none（沒有期間）、long（超過一年）、na（不適用） */
  function period(x) {
    if (!/曾|[買喝吃用去慮訪購聽看]過/.test(x)) return "na";
    const ms = [...x.matchAll(/(\d+|[一二兩三四五六七八九十半]{1,3})\s*個?\s*(天|日|週|周|星期|月|年)/g)];
    if (!ms.length) return /(今年|本月|本週|上個?月|去年)/.test(x) ? "ok" : "none";
    const days = m => toNum(m[1]) * ({ 天: 1, 日: 1, 週: 7, 周: 7, 星期: 7, 月: 30, 年: 365 }[m[2]]);
    return ms.some(m => days(m) > 366) ? "long" : "ok";
  }
  /* 一個選項是否寫了兩件事：先去掉括號內的舉例，再看連接用的符號與文字 */
  function twoThings(op) {
    const t = op.replace(/（[^）]*）|\([^)]*\)|\[[^\]]*\]/g, "");
    return /[／\/、＋+]|與|以及|且/.test(t) || /[A-Za-z0-9]\s*[或和及]|[或和及]\s*[A-Za-z0-9]/.test(t);
  }
  function run(doc) {
    const rows = [], seen = {};
    (doc && doc.blocks || []).forEach(b => {
      if (b.t !== "q") return;
      const opts = (b.opts || []).map(o => String(o).trim()).filter(Boolean);
      const multi = opts.length > 0 && MULTI.test(b.x), screen = !multi && opts.some(o => STOP.test(o));
      if (!multi && !screen) return;
      const p = period(b.x), todo = [], r = { no: b.no || "", x: b.x, multi, cat: multi ? category(b.x) : "篩選題", period: p };
      if (p === "none") todo.push("寫明期間");
      if (p === "long") todo.push("期間超過一年，請縮短");
      if (multi) {
        const io = opts.findIndex(o => OTHER.test(o)), ino = opts.findIndex(o => NONE.test(o));
        const real = opts.filter(o => !OTHER.test(o) && !NONE.test(o));
        r.J = real.length; r.pairs = r.J * (r.J - 1) / 2; r.other = io >= 0; r.none = ino >= 0;
        r.two = real.filter(twoThings);
        if (!r.other) todo.push("加上「其他（請說明）」");
        if (!r.none) todo.push("加上「以上皆非」");
        if ((r.none && ino !== opts.length - 1) || (r.other && io !== opts.length - 1 - (r.none ? 1 : 0))) todo.push("「其他」與「以上皆非」移到最後");
        if (r.two.length) todo.push("確認這些選項是不是寫了兩件事：" + r.two.join("；"));
        if (r.cat) (seen[r.cat] = seen[r.cat] || []).push(r.no || "未編號");
      }
      r.todo = todo; rows.push(r);
    });
    return { rows, cats: CATS.map(c => ({ name: c, nos: seen[c] || [] })) };
  }
  function html(doc) {
    const { rows, cats } = run(doc);
    if (!rows.length) return "";
    const miss = cats.filter(c => !c.nos.length), bad = rows.filter(r => r.todo.length);
    const yn = v => v ? "有" : "沒有", P = { ok: "有", none: "沒有", long: "超過一年", na: "不適用" };
    const sty = ' style="border:1px solid var(--border,#dcdfd8);padding:4px 8px;text-align:left;vertical-align:top"';
    const row = (a, t) => "<tr>" + a.map(x => "<" + t + sty + ">" + x + "</" + t + ">").join("") + "</tr>";
    const short = x => x.length > 30 ? x.slice(0, 30) + "…" : x;
    return '<h3 style="font-size:15px;margin:12px 0 4px">選項檢查</h3>'
      + '<p class="sve-msg" style="margin:0 0 8px">' + (bad.length || miss.length ? "有 " + bad.length + " 題需要確認" + (miss.length ? "；沒有找到的題目類別：" + miss.map(c => c.name).join("、") : "") + "。" : "自動檢查的項目都通過。")
      + "只提醒，不影響後面的步驟；需要確認不表示一定錯。</p>"
      + '<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:13px;min-width:640px"><thead>'
      + row(["題號與題目", "類別", "選項數 J", "配對數 J(J−1)/2", "其他", "以上皆非", "期間", "需要確認的地方"], "th") + "</thead><tbody>"
      + rows.map(r => row([esc((r.no ? r.no + " " : "") + short(r.x)), esc(r.cat || "其他題目"), r.multi ? r.J : "—", r.multi ? r.pairs : "—", r.multi ? yn(r.other) : "—", r.multi ? yn(r.none) : "—", P[r.period], r.todo.length ? esc(r.todo.join("；")) : "通過"], "td")).join("")
      + "</tbody></table></div>"
      + '<h3 style="font-size:15px;margin:14px 0 4px">定義市場的四類題目</h3><div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:13px"><thead>'
      + row(["類別", "題號"], "th") + "</thead><tbody>" + cats.map(c => row([c.name, c.nos.length ? esc(c.nos.join("、")) : "沒有找到"], "td")).join("") + "</tbody></table></div>"
      + '<p class="sve-msg" style="margin:8px 0 14px">選項數不計「其他」與「以上皆非」。程式無法判斷的項目請自行檢查：選項有沒有遺漏、用詞是否中立、受訪者是否看得懂。全部通過仍要做前測。</p>';
  }
  window.PickanyCheck = { run, html, category, period, twoThings };
})();
