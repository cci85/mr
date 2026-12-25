// 因素分析頁：在 R 執行的分析（產生 R 程式碼 → 帶回報表 → 依標準判讀 → AI 指令與 Word 報告）
// 1. EFA：共同因素法、平行分析、oblimin／promax；CFA：CR、AVE、Fornell-Larcker、HTMT、構念相關信賴區間、單因素模型比較。
// 2. R 把報表存在資料檔所在的資料夾（檔名_EFA報表_N題.txt、檔名_CFA報表_N題.txt），同時顯示在 R 畫面上。
//    報表一行一筆，欄位以分號分隔、行尾為分號，最後一行「共 N 筆」，用來檢查是否完整。
// 3. 資料夾有新報表時自動帶入（依報表內的時間取較新者），也可以貼上或選檔。
// 用法：放在頁面主程式與 docx-report.js 之後、store.js 之前；主程式以 window.FAPage 提供資料與共用函式。
(() => {
  const P = window.FAPage; if (!P) return;
  const { S, esc, f3, pTxt, toast, copyText, itemRef } = P;
  const $ = id => document.getElementById(id);
  const f2 = x => { const s = Math.abs(x).toFixed(2).replace(/^0/, ""); return (x < 0 && s !== ".00" ? "-" : "") + s; };
  const clean = s => String(s).replace(/[\r\n]+/g, " ").replace(/;/g, "；").trim();
  const stemTxt = n => { const c = S.numCols.find(x => clean(x.name) === n); return c ? String(c.stem || "").replace(/^\s*\d+\s*[.．、]\s*/, "").trim() : ""; };
  const itemTxt = n => stemTxt(n) || n;
  const refTxt = n => stemTxt(n) ? itemRef(n) + "「" + stemTxt(n) + "」" : n;      // 沒有題目內容時直接寫欄名，避免不同構念的題號混淆
  const fileStem = () => String(S.fileName || "").replace(/\.[^.]+$/, "");

  /* ================= R 程式碼 ================= */
  const rq = s => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n") + '"';
  const rvec = a => "c(" + a.map(rq).join(", ") + ")";
  const canRead = () => /\.(xlsx|csv)$/i.test(S.fileName || "");
  function head(title, pkgs) {
    const csv = /\.csv$/i.test(S.fileName), p = pkgs.concat(csv ? [] : ["readxl"]);
    return ["# " + title,
      "# 由行銷研究工具箱「因素分析」產生。建議使用 R 4.2 以上版本。",
      "# 執行後會跳出選檔視窗，請選資料檔：" + clean(S.fileName), "",
      "# 1. 安裝（第一次執行才需要）並載入套件",
      "pkgs <- " + rvec(p),
      "need <- pkgs[!vapply(pkgs, requireNamespace, logical(1), quietly = TRUE)]",
      'if (length(need)) install.packages(need, repos = "https://cloud.r-project.org")', "",
      "# 2. 讀取資料",
      "data_file <- file.choose()",
      csv ? 'raw <- read.csv(data_file, fileEncoding = "UTF-8-BOM", check.names = FALSE)'
        : 'raw <- as.data.frame(readxl::read_excel(data_file, sheet = ' + rq($("sheet").value) + ', guess_max = 100000, .name_repair = "minimal"))',
      "names(raw) <- trimws(names(raw))"];
  }
  const pick = ["miss <- setdiff(items, names(raw))",
    'if (length(miss)) stop("資料檔中找不到這些欄位，請確認選對檔案：", paste(miss, collapse = "、"))',
    "d <- as.data.frame(lapply(raw[items], function(v) suppressWarnings(as.numeric(as.character(v)))))",
    'names(d) <- paste0("x", seq_along(items))        # 分析時使用簡短的代號，報表仍寫原欄名',
    "d <- d[complete.cases(d), ]                      # 任一題缺漏的受訪者整筆排除",
    "N <- nrow(d)"];
  const recFn = ["# 報表：一行一筆，欄位以分號分隔",
    "report <- character(0)",
    'txt <- function(x) gsub(";", "；", gsub("[\\r\\n]+", " ", x))',
    'n4 <- function(x) ifelse(is.finite(x), sprintf("%.4f", x), "NA")',
    'rec <- function(...) report[length(report) + 1] <<- paste0(paste(c(...), collapse = "; "), ";")'];
  const tail = (kind, n) => ["# 儲存報表，並顯示在畫面上",
    'report <- c(report, paste0("共 ", length(report), " 筆"))',
    "report_file <- file.path(dirname(data_file), paste0(tools::file_path_sans_ext(basename(data_file)), " + rq("_" + kind + "報表_" + n + "題.txt") + "))",
    "tryCatch({",
    '  con <- file(report_file, "wb"); writeLines(enc2utf8(report), con, useBytes = TRUE); close(con)',
    '  message("報表已存成：", report_file)',
    '}, error = function(e) message("無法存檔，請複製下方報表貼回網站。"))',
    'cat(report, sep = "\\n")'];

  function efaItems() { return S.res ? S.res.cols.map(c => c.name) : []; }
  function efaCode() {
    if (!S.fileName) return { err: "請先上傳資料檔" };
    if (!canRead()) return { err: "R 程式碼支援 .xlsx 與 .csv；jamovi 檔請先匯出成 CSV，再上傳一次" };
    const it = efaItems(); if (it.length < 3) return { err: "請先在步驟 2 勾選至少 3 個題項" };
    const own = $("r-efa-nfmode").value === "own", nf = parseInt($("r-efa-nf").value, 10), rot = $("r-efa-rot").value;
    if (own && !(nf >= 1 && nf < it.length)) return { err: "請輸入因素個數（1 到 " + (it.length - 1) + "）" };
    const L = head("探索性因素分析：共同因素法、" + (own ? "自行指定 " + nf + " 個因素" : "平行分析") + "、" + rot + " 斜交轉軸", ["psych", "GPArotation"]).concat([
      "items <- " + rvec(it)], pick, [""], recFn, [
      'rec("報表", "EFA", "1")',
      'rec("資料檔", txt(basename(data_file)))',
      'rec("時間", format(Sys.time(), "%Y-%m-%d %H:%M:%S"))',
      'rec("設定", "共同因素法", ' + rq(rot) + ", " + rq(own ? "自行指定" : "平行分析") + ")",
      'rec("樣本數", N, nrow(raw) - N)', "",
      "# 3. 資料適不適合：KMO 與 Bartlett 球形檢定",
      "R <- cor(d)",
      "bart <- psych::cortest.bartlett(R, n = N)",
      'rec("KMO", n4(psych::KMO(R)$MSA))',
      'rec("Bartlett", n4(bart$chisq), bart$df, n4(bart$p.value))', "",
      "# 4. 平行分析：和 1,000 組隨機資料的平均特徵值比較",
      "set.seed(2026)",
      "ev <- eigen(R)$values",
      "ev_random <- rowMeans(replicate(1000, eigen(cor(matrix(rnorm(N * ncol(d)), N)))$values))",
      "k_pa <- which(c(ev <= ev_random, TRUE))[1] - 1",
      'for (i in seq_along(ev)) rec("平行分析", i, n4(ev[i]), n4(ev_random[i]))',
      own ? "k <- " + nf + "        # 自行指定的因素個數" : "k <- k_pa",
      'if (k < 1) stop("平行分析沒有找到值得保留的因素，請檢查題目與資料。")',
      'rec("因素個數", k, k_pa)', "",
      "# 5. 共同因素法（反覆主軸因素法）與斜交轉軸",
      "suppressPackageStartupMessages(library(GPArotation))",
      'efa <- psych::fa(d, nfactors = k, fm = "pa", rotate = if (k > 1) ' + rq(rot) + ' else "none", max.iter = 1000, min.err = 1e-6)',
      "for (i in seq_along(items)) rec(\"負荷量\", txt(items[i]), n4(efa$loadings[i, ]))",
      'if (k > 1) for (i in 2:k) for (j in 1:(i - 1)) rec("因素相關", i, j, n4(efa$Phi[i, j]))', ""], tail("EFA", it.length));
    return { code: L.join("\n") + "\n", n: it.length };
  }
  const cons = () => (S.cfa ? S.cfa.cons : []).filter(c => c.items.size).map((c, a) => ({ name: (c.name || "").trim() || "構念" + (a + 1), items: S.numCols.filter(x => c.items.has(x.ci)).map(x => x.name) }));
  function cfaCode() {
    if (!S.fileName) return { err: "請先上傳資料檔" };
    if (!canRead()) return { err: "R 程式碼支援 .xlsx 與 .csv；jamovi 檔請先匯出成 CSV，再上傳一次" };
    const C = cons(); if (!C.length) return { err: "請先在步驟 2 設定構念與題項" };
    if (C.some(c => c.items.length < 3)) return { err: "每個構念至少需要 3 個題項" };
    const m = C.length, all = [].concat(...C.map(c => c.items)), fl = $("r-cfa-fl").checked, ht = $("r-cfa-htmt").checked, ci = $("r-cfa-ci").checked, boot = $("r-cfa-boot").checked, one = $("r-cfa-one").checked;
    const dv = [fl && "FL", ht && "HTMT", ci && "CI"].filter(Boolean);
    let k = 0;
    const L = head("驗證性因素分析：最大概似法", ["lavaan"]).concat([
      "constructs <- list(", C.map(c => "  " + rq(c.name) + " = " + rvec(c.items)).join(",\n"), ")",
      "items <- unlist(constructs, use.names = FALSE)"], pick, [
      "m <- length(constructs)",
      "own <- rep(seq_len(m), lengths(constructs))      # 每一題屬於第幾個構念", ""], recFn, [
      'rec("報表", "CFA", "1")',
      'rec("資料檔", txt(basename(data_file)))',
      'rec("時間", format(Sys.time(), "%Y-%m-%d %H:%M:%S"))',
      'rec("設定", "最大概似法", ' + rq(dv.join("、") || "無") + ")",
      'rec("樣本數", N, nrow(raw) - N)',
      'for (a in seq_len(m)) rec("構念", a, txt(names(constructs)[a]))', "",
      "# 3. 估計模型",
      "warn <- character(0)",
      "run_cfa <- function(model) withCallingHandlers(lavaan::cfa(model, data = d),",
      '  warning = function(w) { warn <<- c(warn, conditionMessage(w)); invokeRestart("muffleWarning") })',
      "fit_line <- function(label, f) {",
      '  if (!lavaan::lavInspect(f, "converged")) stop("模型沒有收斂，無法估計：", label)',
      '  v <- lavaan::fitMeasures(f, c("chisq", "df", "pvalue", "cfi", "tli", "rmsea", "srmr"))',
      '  rec("適配", label, n4(v[1]), v[2], n4(v[3:7]))',
      "}",
      "model <- " + rq(C.map((c, a) => "F" + (a + 1) + " =~ " + c.items.map(() => "x" + (++k)).join(" + ")).join("\n")).replace(/\\n/g, "\n"),
      "f <- run_cfa(model)",
      'fit_line("本模型", f)'],
      one && m > 1 ? ['fit_line("單因素模型", run_cfa(paste("G =~", paste(names(d), collapse = " + "))))'] : [], ["",
      "# 4. 收斂效度：標準化負荷量、CR 與 AVE",
      "s <- lavaan::standardizedSolution(f)",
      's_load <- s[s$op == "=~", ]',
      "for (i in seq_along(items)) with(s_load[i, ], rec(\"負荷量\", own[i], txt(items[i]), n4(c(est.std, pvalue, ci.lower, ci.upper))))",
      "for (a in seq_len(m)) {",
      "  l <- s_load$est.std[own == a]",
      '  rec("CR與AVE", a, n4(sum(l)^2 / (sum(l)^2 + sum(1 - l^2))), n4(mean(l^2)))',
      "}", ""],
      m > 1 && (fl || ci) ? ["# 5. 構念相關與 95% 信賴區間",
      "for (a in seq_len(m - 1)) for (b in (a + 1):m) {",
      '  r <- s[s$op == "~~" & s$lhs == paste0("F", a) & s$rhs == paste0("F", b), ]',
      '  rec("構念相關", a, b, n4(c(r$est.std, r$pvalue, r$ci.lower, r$ci.upper)))',
      "}", ""] : [],
      m > 1 && ht ? ["# 6. HTMT：不同構念題目的平均相關 ÷ √(兩個構念各自題目的平均相關相乘)",
      "pairs <- utils::combn(m, 2)",
      "htmt <- function(z) {",
      "  R <- suppressWarnings(cor(z))",
      "  within <- vapply(seq_len(m), function(a) { q <- R[own == a, own == a]; mean(q[lower.tri(q)]) }, 0)",
      "  suppressWarnings(apply(pairs, 2, function(q) mean(R[own == q[1], own == q[2]]) / sqrt(within[q[1]] * within[q[2]])))",
      "}",
      "h <- htmt(d)",
      ...(boot ? ["set.seed(2026)                                   # 拔靴法 5,000 次",
      "B <- matrix(replicate(5000, htmt(d[sample(N, replace = TRUE), ])), nrow = ncol(pairs))",
      "h_ci <- apply(B, 1, quantile, c(.025, .975), na.rm = TRUE)"] : ["h_ci <- matrix(NA_real_, 2, ncol(pairs))"]),
      'for (i in seq_along(h)) rec("HTMT", pairs[1, i], pairs[2, i], n4(c(h[i], h_ci[, i])))', ""] : [], [
      'for (w in unique(warn)) rec("提醒", txt(w))'], tail("CFA", all.length));
    return { code: L.join("\n") + "\n", n: all.length };
  }

  /* ================= 讀報表 ================= */
  const KEYS = ["報表", "資料檔", "時間", "設定", "樣本數", "KMO", "Bartlett", "平行分析", "因素個數", "負荷量", "因素相關", "構念", "適配", "CR與AVE", "構念相關", "HTMT", "提醒"];
  function parse(text, kind) {
    let L = String(text || "").replace(/\r/g, "").split("\n").map(l => l.replace(/^\s*[>+]\s+/, "").trim()).filter(Boolean);
    let st = -1; L.forEach((l, i) => { if (/^報表\s*;/.test(l)) st = i; });          // 貼上整個 R 畫面時，取最後一份
    if (st < 0) return { err: "找不到報表的開頭「報表; " + kind + "; 1;」，請從這一行開始複製到最後的「共 N 筆」" };
    L = L.slice(st);
    const en = L.findIndex(l => /^共\s*\d+\s*筆$/.test(l));
    if (en < 0) return { err: "報表不完整：缺少最後一行「共 N 筆」，請重新複製完整的報表" };
    const want = +L[en].match(/\d+/)[0], body = L.slice(0, en).filter(l => KEYS.includes(l.split(";")[0].trim()));
    const cut = body.filter(l => !/;$/.test(l));
    if (cut.length) return { err: "有 " + cut.length + " 行內容被截斷，例如「" + cut[0].slice(0, 30) + "」，請重新複製" };
    if (body.length !== want) return { err: "報表應有 " + want + " 筆，只讀到 " + body.length + " 筆，請重新複製完整的報表" };
    const rows = body.map(l => l.replace(/;$/, "").split(";").map(x => x.trim()));
    const all = k => rows.filter(r => r[0] === k).map(r => r.slice(1)), one = k => all(k)[0] || [], N = v => v === undefined || v === "NA" || v === "" ? null : +v;
    if (one("報表")[0] !== kind) return { err: "這是 " + one("報表")[0] + " 報表，請貼到「" + (kind === "EFA" ? "驗證性因素分析（CFA）" : "探索性因素分析（EFA）") + "」分頁" };
    const R = { kind, file: one("資料檔")[0] || "", time: one("時間")[0] || "", set: one("設定"), n: N(one("樣本數")[0]), dropped: N(one("樣本數")[1]), notes: all("提醒").map(r => r[0]) };
    if (kind === "EFA") {
      R.kmo = N(one("KMO")[0]); R.bart = one("Bartlett").map(N); R.pa = all("平行分析").map(r => r.map(N)); [R.k, R.kpa] = one("因素個數").map(N);
      R.items = all("負荷量").map(r => ({ name: r[0], row: r.slice(1).map(N) })); R.phi = all("因素相關").map(r => r.map(N));
      if (!R.k || !R.items.length || R.items.some(x => x.row.length !== R.k || x.row.includes(null))) return { err: "負荷量的欄數和因素個數不符，請重新執行 R 程式碼" };
    } else {
      R.cons = all("構念").map(r => r[1]); R.fit = all("適配").map(r => ({ name: r[0], v: r.slice(1).map(N) }));
      R.items = all("負荷量").map(r => ({ c: +r[0] - 1, name: r[1], l: N(r[2]), p: N(r[3]), lo: N(r[4]), hi: N(r[5]) }));
      R.per = all("CR與AVE").map(r => ({ cr: N(r[1]), ave: N(r[2]) }));
      R.cor = all("構念相關").map(r => ({ a: +r[0] - 1, b: +r[1] - 1, r: N(r[2]), p: N(r[3]), lo: N(r[4]), hi: N(r[5]) }));
      R.htmt = all("HTMT").map(r => ({ a: +r[0] - 1, b: +r[1] - 1, v: N(r[2]), lo: N(r[3]), hi: N(r[4]) }));
      if (!R.cons.length || !R.items.length || !R.fit.length || R.per.length !== R.cons.length) return { err: "報表缺少構念、負荷量或適配指標，請重新執行 R 程式碼" };
    }
    return R;
  }

  /* ================= 判讀 ================= */
  const val = (id, d) => { const v = parseFloat($(id).value); return isFinite(v) ? v : d; };
  const OK = "ok", BAD = "bad", WARN = "warn";
  const kmoWord = v => v >= .9 ? "極佳" : v >= .8 ? "良好" : v >= .7 ? "中等" : v >= .6 ? "普通" : v >= .5 ? "勉強" : "不適合";
  function judgeEfa(R) {
    const cut = { main: val("r-efa-main", .4), cross: val("r-efa-cross", .3), gap: val("r-efa-gap", .2) }, J = [];
    J.push(["資料適不適合", "KMO = " + f3(R.kmo) + "；Bartlett 球形檢定 " + pTxt(R.bart[2]),
      R.kmo >= .6 && R.bart[2] < .05 ? "KMO 屬於" + kmoWord(R.kmo) + "，Bartlett 球形檢定顯著，適合做因素分析。" : (R.kmo < .6 ? "KMO 低於 .60。" : "") + (R.bart[2] >= .05 ? "Bartlett 球形檢定不顯著。" : "") + "不適合做因素分析，請先檢查題目設計與資料品質。",
      R.kmo >= .6 && R.bart[2] < .05 ? OK : BAD]);
    const a = R.pa[R.kpa - 1], b = R.pa[R.kpa];
    J.push(["因素個數", "平行分析建議 " + R.kpa + " 個；本次使用 " + R.k + " 個",
      (a ? "第 " + R.kpa + " 個特徵值 " + a[1].toFixed(2) + " 大於隨機資料的 " + a[2].toFixed(2) : "第 1 個特徵值就不大於隨機資料") + (b ? "，第 " + (R.kpa + 1) + " 個 " + b[1].toFixed(2) + " 不大於 " + b[2].toFixed(2) : "") + "。" + (R.k === R.kpa ? "" : "本次的因素個數是自行指定，和平行分析不同，需要用理論說明理由。"),
      R.k === R.kpa ? OK : WARN]);
    R.items.forEach(x => {
      const o = x.row.map((v, j) => j).sort((p, q) => Math.abs(x.row[q]) - Math.abs(x.row[p]));
      x.best = o[0]; x.main = Math.abs(x.row[o[0]]); x.second = o.length > 1 ? Math.abs(x.row[o[1]]) : null; x.why = [];
      if (!(x.main > cut.main)) x.why.push("主要負荷量 " + f2(x.main) + "，沒有大於 " + f2(cut.main));
      if (x.second !== null) {
        if (!(x.second < cut.cross)) x.why.push("交叉負荷量 " + f2(x.second) + "，沒有小於 " + f2(cut.cross));
        if (!(x.main - x.second > cut.gap)) x.why.push("兩者相差 " + f2(x.main - x.second) + "，沒有大於 " + f2(cut.gap));
      }
    });
    const bad = R.items.filter(x => x.why.length);
    J.push(["題項", bad.length ? bad.length + " 題未達標準：" + bad.map(x => x.name).join("、") : R.items.length + " 題都符合標準",
      bad.length ? bad.map(x => x.name + "：" + x.why.join("；") + "。").join("") + "請對照題意與構念定義，再決定保留、修改或刪除。決定刪除時，在步驟 2 取消勾選該題，重新產生程式碼再分析一次。" : "每一題都清楚屬於一個因素，不需要刪題。", bad.length ? WARN : OK]);
    if (R.phi.length) { const v = R.phi.map(p => p[2]);
      J.push(["因素相關", v.map(f2).join("、"), "這份報表使用斜交轉軸，允許因素之間有相關。相關的絕對值最高是 " + f2(Math.max(...v.map(Math.abs))) + "。", OK]); }
    R.cut = cut; R.bad = bad; return J;
  }
  const pairName = (R, x) => R.cons[x.a] + "與" + R.cons[x.b];
  const tier = hi => hi < .8 ? "沒有問題" : hi < .9 ? "輕微" : hi < 1 ? "中等" : "嚴重";
  function judgeCfa(R) {
    const hc = +$("r-cfa-hcut").value, J = [], m = R.cons.length, F = R.fit[0].v, sig = R.items.every(x => x.p !== null && x.p < .05), dv = R.set[1] || "";
    R.hc = hc; R.showFL = m > 1 && /FL/.test(dv) && R.cor.length > 0; R.showCI = m > 1 && /CI/.test(dv) && R.cor.length > 0;
    if (F[1] > 0) {
      const miss = []; if (F[3] < .9) miss.push("CFI"); if (F[4] < .9) miss.push("TLI"); if (F[5] > .08) miss.push("RMSEA"); if (F[6] > .08) miss.push("SRMR");
      const good = F[3] >= .95 && F[4] >= .95 && F[5] <= .05 && F[6] <= .08;
      J.push(["模型適配", "χ²(" + F[1] + ") = " + F[0].toFixed(2) + "，" + pTxt(F[2]) + "；CFI = " + f3(F[3]) + "，TLI = " + f3(F[4]) + "，RMSEA = " + f3(F[5]) + "，SRMR = " + f3(F[6]),
        miss.length ? miss.join("、") + " 沒有達到可接受的標準（CFI、TLI ≥ .90；RMSEA、SRMR ≤ .08）。" : good ? "各項指標都達到良好的標準。" : "各項指標都達到可接受的標準。", miss.length ? BAD : OK]);
    } else J.push(["模型適配", "自由度為 0", "模型剛好識別，適配指標沒有意義，請改看負荷量、CR 與 AVE。", WARN]);
    const G = R.fit[1];
    if (G) { const g = G.v, better = F[3] > g[3] && F[4] > g[4] && F[5] < g[5] && F[6] < g[6];
      J.push(["和單因素模型比較", "單因素模型：χ²(" + g[1] + ") = " + g[0].toFixed(2) + "；CFI = " + f3(g[3]) + "，TLI = " + f3(g[4]) + "，RMSEA = " + f3(g[5]) + "，SRMR = " + f3(g[6]),
        better ? "本模型的每一項指標都比單因素模型好，把題目分成 " + m + " 個構念比較符合資料。" : "本模型沒有在每一項指標都優於單因素模型，請檢查構念是否真的能夠區分。", better ? OK : WARN]); }
    const ls = R.items.map(x => x.l), low = R.items.filter(x => x.l < .7), vlow = R.items.filter(x => x.l < .5);
    J.push(["標準化負荷量", f2(Math.min(...ls)) + " 到 " + f2(Math.max(...ls)) + (sig ? "，都顯著" : "，有題項不顯著"),
      !low.length ? "每一題都在 .70 以上。" : "低於 .70 的題項：" + low.map(x => x.name + "（" + f2(x.l) + "）").join("、") + "。" + (vlow.length ? "其中 " + vlow.map(x => x.name).join("、") + " 低於 .50，沒有達到可接受的標準。" : "都在 .50 以上，屬於可接受。") + "請同時考慮 CR、AVE 與題目內容，再決定是否保留。",
      vlow.length || !sig ? BAD : low.length ? WARN : OK]);
    const pb = R.per.map((p, a) => [p.cr < .7 && "CR", p.ave < .5 && "AVE"].filter(Boolean).length ? R.cons[a] + "的 " + [p.cr < .7 && "CR", p.ave < .5 && "AVE"].filter(Boolean).join("、") : "").filter(Boolean);
    J.push(["CR 與 AVE", R.per.map((p, a) => R.cons[a] + " " + f2(p.cr) + "、" + f2(p.ave)).join("；"), pb.length ? pb.join("、") + " 沒有達到標準（CR ≥ .70、AVE ≥ .50）。" : "各構念的 CR 都在 .70 以上，AVE 都在 .50 以上，具有收斂效度。", pb.length ? BAD : OK]);
    if (R.showFL) { const no = R.cor.filter(x => !(Math.abs(x.r) < Math.sqrt(Math.min(R.per[x.a].ave, R.per[x.b].ave))));
      J.push(["Fornell-Larcker 準則", R.cor.map(x => pairName(R, x) + " " + f2(x.r)).join("；"), no.length ? no.map(x => pairName(R, x)).join("、") + "沒有通過：構念相關不小於 AVE 的平方根。" : "每個構念的 AVE 平方根都大於它和其他構念的相關，通過。", no.length ? BAD : OK]); }
    if (R.htmt.length) { const na = R.htmt.filter(x => x.v === null), no = R.htmt.filter(x => x.v !== null && !(x.v < hc)), up = R.htmt.filter(x => x.hi !== null && x.v !== null && x.v < hc && !(x.hi < hc)), hasCI = R.htmt.some(x => x.hi !== null);
      J.push(["HTMT", R.htmt.map(x => pairName(R, x) + " " + (x.v === null ? "無法計算" : f2(x.v)) + (x.hi !== null ? " [" + f2(x.lo) + ", " + f2(x.hi) + "]" : "")).join("；"),
        (na.length ? na.map(x => pairName(R, x)).join("、") + "無法計算，請檢查是否有反向題還沒有轉換。" : "") + (no.length ? no.map(x => pairName(R, x)).join("、") + "沒有低於 " + f2(hc) + "，兩個構念難以區分。" : "") + (up.length ? up.map(x => pairName(R, x)).join("、") + "的數值低於 " + f2(hc) + "，但是信賴區間上限沒有低於 " + f2(hc) + "，解讀要保守。" : "")
        + (!na.length && !no.length && !up.length ? "數值" + (hasCI ? "和 95% 信賴區間的上限" : "") + "都低於 " + f2(hc) + "，具有區別效度。" : ""), no.length || na.length ? BAD : up.length ? WARN : OK]); }
    if (R.showCI) { const w = Math.max(...R.cor.map(x => x.hi));
      J.push(["構念相關的信賴區間", R.cor.map(x => pairName(R, x) + " " + f2(x.r) + " [" + f2(x.lo) + ", " + f2(x.hi) + "]").join("；"),
        w < .8 ? "上限都低於 .80，屬於沒有問題。" : R.cor.filter(x => x.hi >= .8).map(x => pairName(R, x) + "的上限是 " + f2(x.hi) + "，區別效度的問題屬於" + tier(x.hi)).join("；") + "。", w < .8 ? OK : w < .9 ? WARN : BAD]); }
    if (R.notes.length) J.push(["R 的提醒", R.notes.join("；"), "估計時出現提醒訊息，結果可能不穩定，請檢查樣本數、題項是否重複，以及是否有負的誤差變異數。", WARN]);
    return J;
  }

  /* ================= 結果表 ================= */
  const wrapT = (cap, html, note) => '<p class="fa-cap">' + esc(cap) + '</p><div class="table-scroll">' + html + "</div>" + (note ? '<p class="hint small">' + esc(note) + "</p>" : "");
  const tbl = (hd, rows, leftCols) => '<table class="fa1"><thead><tr>' + hd.map(h => "<th>" + esc(h) + "</th>").join("") + "</tr></thead><tbody>" + rows.map(r => "<tr>" + r.map((c, j) => c === null ? "" : typeof c === "object"
    ? "<td" + (c.rs ? ' rowspan="' + c.rs + '"' : "") + ' class="c"' + (c.b ? ' style="font-weight:bold"' : "") + ">" + esc(c.t) + "</td>" : '<td class="' + ((leftCols || []).includes(j) ? "l" : "c") + '">' + esc(c) + "</td>").join("") + "</tr>").join("") + "</tbody></table>";
  const facName = j => { const e = $("r-efa-fn" + (j + 1)); return e && e.value.trim() || "因素" + (j + 1); };
  function efaTables(R) {
    const ord = R.items.slice().sort((a, b) => a.best - b.best || b.main - a.main), T = {};
    T[1] = { cap: "表1　探索性因素分析的負荷量", html: tbl(["題項"].concat(R.items[0].row.map((_, j) => facName(j))), ord.map(x => [itemTxt(x.name)].concat(x.row.map((v, j) => ({ t: f2(v), b: j === x.best })))), [0]),
      note: "註：N = " + R.n + "。萃取方法為共同因素法" + (R.k > 1 ? "，轉軸方法為 " + R.set[1] + " 斜交轉軸" : "") + "；粗體為主要負荷量。" };
    if (R.k > 1) { const g = (i, j) => (R.phi.find(p => p[0] === Math.max(i, j) + 1 && p[1] === Math.min(i, j) + 1) || [])[2];
      T[2] = { cap: "表2　因素之間的相關", html: tbl(["因素"].concat(Array.from({ length: R.k }, (_, j) => facName(j))), Array.from({ length: R.k }, (_, i) => [facName(i)].concat(Array.from({ length: R.k }, (_, j) => j > i ? "" : i === j ? "1" : f2(g(i, j)))))) , note: "" }; }
    return T;
  }
  function cfaTables(R) {
    const T = {}; let n = 0;
    T[++n] = { cap: "表" + n + "　模型適配指標", html: tbl(["模型", "χ²", "自由度", "p", "CFI", "TLI", "RMSEA", "SRMR"], R.fit.map((x, i) => [i ? x.name : R.fit.length > 1 ? R.cons.length + " 個構念的模型" : "測量模型", x.v[0].toFixed(2), String(x.v[1]), x.v[2] === null ? "—" : x.v[2] < .001 ? "< .001" : f3(x.v[2])].concat(x.v.slice(3).map(v => v === null ? "—" : f3(v))))), note: "註：N = " + R.n + "。" };
    const rows = []; R.cons.forEach((c, a) => { const it = R.items.filter(x => x.c === a); it.forEach((x, k) => rows.push([k ? null : { t: c, rs: it.length }, itemTxt(x.name), f2(x.l), k ? null : { t: f2(R.per[a].cr), rs: it.length }, k ? null : { t: f2(R.per[a].ave), rs: it.length }])); });
    T[++n] = { cap: "表" + n + "　標準化負荷量、CR 與 AVE", html: tbl(["構念", "題項", "標準化負荷量", "CR", "AVE"], rows, [1]), note: R.items.every(x => x.p !== null && x.p < .001) ? "註：所有負荷量的 p < .001。" : "" };
    if (R.showFL) T[++n] = { cap: "表" + n + "　構念相關與 AVE 的平方根", html: tbl(["構念"].concat(R.cons), R.cons.map((c, i) => [c].concat(R.cons.map((_, j) => j > i ? "" : i === j ? { t: f2(Math.sqrt(R.per[i].ave)), b: true } : f2(R.cor.find(x => x.a === j && x.b === i).r))))), note: "註：對角線的粗體是 AVE 的平方根，其他數字是構念相關。" };
    if (R.htmt.length || R.showCI) { const src = R.htmt.length ? R.htmt : R.cor, ci = x => x && x.hi !== null ? "[" + f2(x.lo) + ", " + f2(x.hi) + "]" : "—", hb = R.htmt.some(x => x.hi !== null);
      T[++n] = { cap: "表" + n + "　區別效度", html: tbl(["構念配對"].concat(R.htmt.length ? ["HTMT"].concat(hb ? ["HTMT 的 95% 信賴區間"] : []) : [], R.showCI ? ["構念相關", "構念相關的 95% 信賴區間"] : []), src.map(p => { const h = R.htmt.find(x => x.a === p.a && x.b === p.b), r = R.cor.find(x => x.a === p.a && x.b === p.b);
        return [pairName(R, p)].concat(h ? [h.v === null ? "—" : f2(h.v)].concat(hb ? [ci(h)] : []) : [], R.showCI ? [f2(r.r), ci(r)] : []); })), note: hb ? "註：HTMT 的信賴區間以拔靴法 5,000 次估計。" : "" }; }
    return T;
  }

  /* ================= AI 指令 ================= */
  const RULES = T => ["二、寫作規則",
    "- 採正式學術報告文體，以繁體中文撰寫；用詞一律使用「變數」，不得使用「變項」。",
    "- 只能使用【分析結果】中的數值與判讀，不得自行增加數值、文獻或分析。",
    "- 引用題項時，寫作「項目＋題號（簡稱）」；標示需自訂簡稱者，依題意自訂至多 6 個字的簡稱；只有欄名、沒有題目內容者，直接寫欄名，不得自行猜測題意。",
    "- 相關、負荷量、CR、AVE 等數值寫到小數點後兩位並省略整數位的 0，例如 .81；適配指標與 p 值寫到小數點後三位。",
    "- 表格由分析工具產生，不需輸出。第一次以「如表N所示」引用表格的段落之後，另起一行單獨輸出「〔插入表N〕」；本報告的表格為：" + Object.values(T).map(t => t.cap.replace("　", "（") + "）").join("、") + "。"];
  const jText = J => J.map(j => "- " + j[0] + "：" + j[1] + "。判讀：" + j[2].replace("決定刪除時，在步驟 2 取消勾選該題，重新產生程式碼再分析一次。", ""));
  function efaPrompt(R, J, T) {
    const del = $("r-efa-del").value.trim(), names = Array.from({ length: R.k }, (_, j) => facName(j)), pa = R.set[2] === "平行分析";
    return ["請根據下方【分析結果】，撰寫正式研究報告中的「探索性因素分析」一節。", "", "一、寫作內容（依序撰寫，以完整段落呈現）",
      "1. 資料適宜性：報告樣本數、KMO 與 Bartlett 球形檢定，說明是否適合做因素分析。",
      "2. 分析方法：說明以共同因素法萃取，因為目的是找出題目背後共同的構念；" + (pa ? "因素個數以平行分析決定；" : "因素個數由研究者指定，並說明平行分析的建議與兩者是否一致；") + (R.k > 1 ? "採 " + R.set[1] + " 斜交轉軸，因為構念之間可能有相關；" : "") + "題項的標準為主要負荷量大於 " + f2(R.cut.main) + "、交叉負荷量小於 " + f2(R.cut.cross) + "、兩者相差大於 " + f2(R.cut.gap) + "（Howard & Henderson, 2023）。",
      "3. 題項檢查：" + (del ? "依【已刪除的題項】說明刪除的題項、數值與題意上的理由，以及刪除後已重新分析；" : "") + (R.bad.length ? "指出未達標準的題項與數值，寫明須由研究者對照題意決定，不得逕自宣稱已刪除。" : "說明目前的題項都符合標準。"),
      "4. 因素內容：依題目的共同意思為每個因素命名並說明" + (R.k > 1 ? "，最後報告因素之間的相關" : "") + "，以「如表1所示」引用表格。", ""].concat(RULES(T), ["",
      "三、輸出格式", "依序輸出各段文字，表格位置標記單獨成行。最後一行輸出：建議因素名稱：" + names.map((_, j) => "因素" + (j + 1) + "＝名稱").join("；"), "",
      "=====================", "【分析結果】", "=====================", "樣本數：" + R.n + (R.dropped ? "（排除缺漏 " + R.dropped + " 筆）" : ""),
      "Bartlett 球形檢定：χ²(" + R.bart[1] + ") = " + R.bart[0].toFixed(2) + "，" + pTxt(R.bart[2])], jText(J), ["", "平行分析（真實資料的特徵值／隨機資料的平均特徵值）：" + R.pa.slice(0, Math.min(R.pa.length, Math.max(R.k, R.kpa) + 1)).map(p => "第 " + p[0] + " 個 " + p[1].toFixed(2) + "／" + p[2].toFixed(2)).join("、"),
      "", "負荷量（依序為" + names.map((n, j) => "因素" + (j + 1) + (n !== "因素" + (j + 1) ? "「" + n + "」" : "")).join("、") + "）："], R.items.map(x => "- " + refTxt(x.name) + "：" + x.row.map(f2).join("、") + "；主要負荷在因素" + (x.best + 1)),
      R.phi.length ? ["", "因素相關：" + R.phi.map(p => "因素" + p[1] + "與因素" + p[0] + " " + f2(p[2])).join("、")] : [], del ? ["", "【已刪除的題項】", del] : []).join("\n");
  }
  function cfaPrompt(R, J, T) {
    const m = R.cons.length, dv = [R.showFL && "Fornell-Larcker 準則", R.htmt.length && "HTMT（標準為低於 " + f2(R.hc) + "）", R.showCI && "構念相關的 95% 信賴區間（依 Rönkkö & Cho, 2022，上限低於 .80 為沒有問題）"].filter(Boolean);
    const tn = k => { const n = Object.keys(T).find(i => T[i].cap.includes(k)); return n ? "表" + n : ""; };
    const W = ["研究目的與方法：說明以驗證性因素分析檢驗" + R.cons.map(c => "「" + c + "」").join("、") + "的測量品質，估計方法為最大概似法。",
      "模型適配：報告 χ²、自由度、p、CFI、TLI、RMSEA 與 SRMR" + (R.fit.length > 1 ? "，並和單因素模型比較" : "") + "，引用表1。",
      "收斂效度：報告標準化負荷量的範圍、CR 與 AVE，引用" + tn("CR 與 AVE") + "；若有負荷量低於 .70 的題項，須明確指出，並說明是否保留須考慮整體指標與題目內容。"];
    if (dv.length && m > 1) W.push("區別效度：依序報告 " + dv.join("、") + "的結果，引用" + [tn("平方根"), tn("　區別效度")].filter(Boolean).join("與") + "。");
    return ["請根據下方【分析結果】，撰寫正式研究報告中的「驗證性因素分析」一節，說明量表的測量品質。", "", "一、寫作內容（依序撰寫，以完整段落呈現）"].concat(W.map((x, i) => (i + 1) + ". " + x), [""], RULES(T), ["",
      "三、輸出格式", "依序輸出各段文字，表格位置標記單獨成行，不可省略，也不可併入段落文字。", "", "=====================", "【分析結果】", "=====================", "樣本數：" + R.n + (R.dropped ? "（排除缺漏 " + R.dropped + " 筆）" : "")], jText(J), ["", "標準化負荷量："],
      R.items.map(x => "- " + R.cons[x.c] + "｜" + refTxt(x.name) + "：" + f2(x.l) + "，" + pTxt(x.p)),
      R.showFL ? ["", "AVE 的平方根：" + R.per.map((p, a) => R.cons[a] + " " + f2(Math.sqrt(p.ave))).join("、")] : []).join("\n");
  }

  /* ================= 畫面 ================= */
  const css = document.createElement("style");
  css.textContent = ".rset{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:8px 14px;align-items:center;margin:8px 0 12px;font-size:14px}.rset>b{font-weight:700}.rset label{margin-right:12px;white-space:nowrap}.rset input[type=number]{width:5em}.rjudge td{white-space:normal;text-align:left;vertical-align:top;line-height:1.6}.rjudge td:first-child{white-space:nowrap;font-weight:700}.rjudge .ok{color:var(--good)}.rjudge .warn{color:var(--warn)}.rjudge .bad{color:var(--danger)}.rbox>summary{font-size:15px;font-weight:700;color:var(--accent-strong)}.rauto{font-size:14px;margin:8px 0}.rauto select{max-width:100%;font:inherit;padding:3px 6px}@media (max-width:620px){.rset{grid-template-columns:minmax(0,1fr)}}";
  document.head.appendChild(css);
  const settings = {
    efa: '<b>萃取方法</b><span>共同因素法</span>'
      + '<b>因素個數</b><span><select id="r-efa-nfmode" aria-label="因素個數的決定方式"><option value="pa">平行分析（1,000 組隨機資料）</option><option value="own">自行輸入</option></select> <input type="number" id="r-efa-nf" min="1" step="1" aria-label="自行輸入的因素個數" hidden></span>'
      + '<b>轉軸</b><span><select id="r-efa-rot" aria-label="轉軸方法"><option value="oblimin">oblimin</option><option value="promax">promax</option></select></span>'
      + '<b>題項標準</b><span><label>主要負荷量大於 <input type="number" id="r-efa-main" min="0" max="1" step="0.05" value="0.4"></label><label>交叉負荷量小於 <input type="number" id="r-efa-cross" min="0" max="1" step="0.05" value="0.3"></label><label>兩者相差大於 <input type="number" id="r-efa-gap" min="0" max="1" step="0.05" value="0.2"></label></span>',
    cfa: '<b>收斂效度</b><span>標準化負荷量、CR、AVE</span>'
      + '<b>區別效度</b><span><label><input type="checkbox" id="r-cfa-fl" checked> Fornell-Larcker 準則</label><label><input type="checkbox" id="r-cfa-htmt" checked> HTMT</label><label><input type="checkbox" id="r-cfa-ci" checked> 構念相關的信賴區間</label></span>'
      + '<b>HTMT</b><span><label>標準：低於 <select id="r-cfa-hcut"><option value="0.85">.85</option><option value="0.9">.90</option></select></label><label><input type="checkbox" id="r-cfa-boot" checked> 以拔靴法 5,000 次估計信賴區間</label></span>'
      + '<b>模型比較</b><span><label><input type="checkbox" id="r-cfa-one" checked> 和單因素模型比較</label></span>'
  };
  const cfg = {
    efa: { K: "EFA", title: "探索性因素分析", sum: "用 R 做共同因素法與平行分析", code: efaCode, judge: judgeEfa, tables: efaTables, prompt: efaPrompt,
      intro: "上方步驟使用主成分分析與 Varimax。如果目的是找出題目背後的構念，而且構念之間可能有相關，可以改用共同因素法與斜交轉軸（Howard & Henderson, 2023）。網站會依步驟 2 勾選的題項產生 R 程式碼，在 R 執行後，再把報表帶回這裡解讀。" },
    cfa: { K: "CFA", title: "驗證性因素分析", sum: "用 R 檢查 HTMT、構念相關的信賴區間與單因素模型", code: cfaCode, judge: judgeCfa, tables: cfaTables, prompt: cfaPrompt,
      intro: "上方步驟只用 Fornell-Larcker 準則檢查區別效度。這裡依步驟 2 設定的構念產生 R 程式碼，加上 HTMT（Hair et al., 2024）、構念相關的信賴區間（Rönkkö & Cho, 2022），以及和單因素模型的比較；在 R 執行後，再把報表帶回這裡解讀。" }
  };
  const state = { efa: null, cfa: null };
  function build(k) {
    const c = cfg[k], box = $("r-" + k), id = s => "r-" + k + "-" + s;
    box.innerHTML = '<h2 id="' + id("h") + '"><span class="step">R</span>' + c.sum + '</h2><p class="hint">' + c.intro + "</p>"
      + '<details class="rbox" id="' + id("box") + '"><summary>展開設定、R 程式碼與報表解讀</summary>'
      + '<h3>設定</h3><div class="rset">' + settings[k] + "</div>"
      + '<h3>R 程式碼</h3><ol class="steps"><li>下載 .R 檔並用 RStudio 開啟，或複製後貼到 R。第一次執行會自動安裝套件，需要連線。</li><li>全選並執行。跳出選檔視窗時，選目前分析的資料檔' + '<span id="' + id("fname") + '"></span>。</li><li>完成後，報表會存在資料檔所在的資料夾，也會顯示在 R 畫面上。</li></ol>'
      + '<div class="row"><button type="button" class="primary" id="' + id("copy") + '">複製 R 程式碼</button><button type="button" id="' + id("dl") + '">下載 .R 檔</button><span class="small" id="' + id("cmsg") + '"></span></div>'
      + '<details id="' + id("view") + '"><summary>檢視 R 程式碼</summary><pre class="prompt" style="font-family:Consolas,Menlo,monospace" id="' + id("code") + '"></pre></details>'
      + '<h3>帶回報表</h3><p class="hint">資料檔放在工具箱的資料夾時，報表會自動帶入。沒有自動帶入時，請選報表檔，或把 R 畫面上的報表貼在下方。</p><div class="rauto" id="' + id("auto") + '"></div>'
      + '<div class="row"><label class="inline">選報表檔 <input type="file" id="' + id("file") + '" accept=".txt,text/plain"></label></div>'
      + '<label for="' + id("report") + '" class="small">' + c.K + " 報表</label><textarea id=\"" + id("report") + '" rows="6" spellcheck="false" placeholder="從「報表; ' + c.K + '; 1;」複製到「共 N 筆」"></textarea><div id="' + id("msg") + '"></div>'
      + '<div id="' + id("out") + '" hidden><h3>判讀</h3><div id="' + id("judge") + '"></div>'
      + (k === "efa" ? '<label for="r-efa-del" class="small">已刪除的題項與理由（選填，會寫進 AI 指令）</label><textarea id="r-efa-del" rows="2" placeholder="例：第一次分析有 10 題，第 10 題的主要負荷量 .44、交叉負荷量 .39，題意同時提到網紅和產品，刪除後重新分析"></textarea>' : "")
      + '<h3>結果表</h3><div id="' + id("tables") + '"></div>'
      + '<h3>AI 報告指令</h3><div class="row"><button type="button" class="primary" id="' + id("pcopy") + '">複製' + c.title + '報告指令</button><span class="small" id="' + id("plen") + '"></span></div><details><summary>檢視指令內容</summary><pre class="prompt" id="' + id("prompt") + '"></pre></details>'
      + '<div class="replybox"><b>貼上 AI 回覆</b>　貼上完整回覆後，按「下載 Word 報告」，表格會自動放進報告。<textarea id="' + id("reply") + '" rows="4" placeholder="貼上 AI 的完整回覆"></textarea><div class="row"><button type="button" class="primary" id="' + id("docx") + '">下載 Word 報告（.docx）</button><span class="small" id="' + id("rmsg") + '"></span></div></div>'
      + (k === "efa" ? '<h3>因素命名</h3><p class="hint">貼上 AI 回覆後會自動填入，也可以自行修改；名稱會顯示在表1與表2。</p><div class="fnames" id="r-efa-names"></div>' : "")
      + "</div></details>";
    const refreshCode = () => { const r = c.code(); $(id("code")).textContent = r.err ? r.err : r.code; $(id("cmsg")).textContent = r.err || ""; $(id("fname")).textContent = S.fileName ? "「" + S.fileName + "」" : ""; return r; };
    c.refreshCode = refreshCode;
    $(id("copy")).addEventListener("click", () => { const r = refreshCode(); if (r.err) toast(r.err); else copyText(r.code, "已複製 R 程式碼"); });
    $(id("dl")).addEventListener("click", () => { const r = refreshCode(); if (r.err) { toast(r.err); return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([r.code], { type: "text/plain;charset=utf-8" })); a.download = fileStem() + "_" + c.K + "_" + r.n + "題.R"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
    $(id("report")).addEventListener("input", e => { show(k); if (!e.isTrusted) later(k); });
    $(id("file")).addEventListener("change", async e => { const f = e.target.files[0]; if (f) { setReport(k, await f.text()); } e.target.value = ""; });
    $(id("pcopy")).addEventListener("click", () => copyText($(id("prompt")).textContent, "已複製" + c.title + "報告指令"));
    $(id("box")).addEventListener("toggle", () => { if ($(id("box")).open) { refreshCode(); scan(k); } });
    box.querySelector(".rset").addEventListener("change", () => { if (k === "efa") $("r-efa-nf").hidden = $("r-efa-nfmode").value !== "own"; refreshCode(); show(k); });
    if (k === "efa") $("r-efa-del").addEventListener("input", () => prompt(k));
    DocxReport.bind({ textarea: id("reply"), button: id("docx"), msg: id("rmsg"), toast, filename: "R" + c.title + "報告", title: c.title,
      nameLine: k === "efa" ? /^建議因素名稱/ : null, onNames: k === "efa" ? pasteNames : null, ready: () => !!state[k], notReady: "尚未帶回報表", tables: () => { const T = c.tables(state[k]); return T; } });
  }
  function pasteNames(t) {
    const re = /因素\s*(\d+)\s*[＝=：:]\s*([^；;，,、（(\n\r]+)/g; let m, n = 0;
    while ((m = re.exec(t))) { const e = $("r-efa-fn" + m[1]), v = m[2].trim().replace(/[。」』]+$/, ""); if (e && v && v !== "名稱" && e.value !== v) { e.value = v; n++; } }
    if (n) { tables("efa"); prompt("efa"); }
  }
  const tables = k => { const T = cfg[k].tables(state[k]); $("r-" + k + "-tables").innerHTML = Object.values(T).map(t => wrapT(t.cap, t.html, t.note)).join(""); };
  const prompt = k => { const R = state[k]; if (!R) return; const t = cfg[k].prompt(R, R.J, cfg[k].tables(R)); $("r-" + k + "-prompt").textContent = t; $("r-" + k + "-plen").textContent = "共 " + t.length.toLocaleString() + " 字"; };
  function mismatch(k, R) {
    if (!S.fileName) return "";
    const now = k === "efa" ? efaItems().map(clean) : [].concat(...cons().map(c => c.items.map(i => clean(c.name) + "/" + clean(i)))), rep = k === "efa" ? R.items.map(x => x.name) : R.items.map(x => R.cons[x.c] + "/" + x.name);
    if (!now.length) return "";
    const same = now.length === rep.length && now.every(x => rep.includes(x));
    return same ? "" : "報表的" + (k === "efa" ? "題項" : "構念或題項") + "和步驟 2 目前的設定不同（報表 " + rep.length + " 題，目前 " + now.length + " 題）。如果已經修改設定，請重新產生程式碼並執行。";
  }
  /* 換一份報表時，因素的順序可能改變：依主要負荷的題項對應原本的名稱，對應不到就留空 */
  let named = null;
  function carry(R, vals) {
    const sets = Array.from({ length: R.k }, (_, j) => R.items.filter(x => x.best === j).map(x => x.name)), prev = named; named = { time: R.time, sets };
    if (!prev || prev.time === R.time) return vals;
    return sets.map(s => { const i = prev.sets.findIndex(q => { const n = s.filter(x => q.includes(x)).length; return n > s.length / 2 && n > q.length / 2; }); return i >= 0 ? vals[i] || "" : ""; });
  }
  function show(k) {
    const id = s => $("r-" + k + "-" + s), t = id("report").value;
    if (!t.trim()) { state[k] = null; id("msg").innerHTML = ""; id("out").hidden = true; return; }
    const R = parse(t, cfg[k].K);
    if (R.err) { state[k] = null; id("msg").innerHTML = '<div class="notice bad">' + esc(R.err) + "</div>"; id("out").hidden = true; return; }
    R.J = cfg[k].judge(R); state[k] = R;
    const mm = mismatch(k, R);
    id("msg").innerHTML = '<div class="notice ok">報表完整：' + esc(R.file) + "，N = " + R.n + (R.time ? "，" + esc(R.time) : "") + "。</div>" + (mm ? '<div class="notice warn">' + esc(mm) + "</div>" : "");
    id("judge").innerHTML = '<div class="table-scroll"><table class="rjudge"><thead><tr><th class="l">項目</th><th class="l">結果</th><th class="l">判讀</th></tr></thead><tbody>' + R.J.map(j => "<tr><td>" + esc(j[0]) + "</td><td>" + esc(j[1]) + '</td><td class="' + j[3] + '">' + esc(j[2]) + "</td></tr>").join("") + "</tbody></table></div>"
      + '<p class="hint small">' + (k === "efa" ? "KMO 的用詞參考 Kaiser（1974）；題項標準參考 Howard & Henderson（2023），可在上方設定修改。" : "適配指標、負荷量、CR 與 AVE 的標準和上方步驟 3 相同；構念相關信賴區間的分級參考 Rönkkö & Cho（2022）：上限低於 .80 沒有問題，.80 以上輕微，.90 以上中等，1 以上嚴重。") + "</p>";
    if (k === "efa") { const nm = $("r-efa-names"), old = carry(R, Array.from(nm.querySelectorAll("input")).map(e => e.value));
      if (old.length !== R.k || !nm.children.length || nm.children.length !== R.k) { nm.innerHTML = Array.from({ length: R.k }, (_, j) => '<div class="fname"><label for="r-efa-fn' + (j + 1) + '"><b>因素' + (j + 1) + '</b><span></span></label><input type="text" id="r-efa-fn' + (j + 1) + '" placeholder="因素名稱"></div>').join("");
        nm.querySelectorAll("input").forEach(e => e.addEventListener("input", () => { tables("efa"); prompt("efa"); })); }
      nm.querySelectorAll("input").forEach((e, j) => { if (e.value !== (old[j] || "")) e.value = old[j] || ""; });
      nm.querySelectorAll("label span").forEach((e, j) => { e.textContent = R.items.filter(x => x.best === j).map(x => itemTxt(x.name)).join("、"); }); }
    id("out").hidden = false; tables(k); prompt(k);
  }
  function setReport(k, text) { const e = $("r-" + k + "-report"); e.value = text.replace(/^\ufeff/, "").trim(); $("r-" + k + "-box").open = true; e.dispatchEvent(new Event("change", { bubbles: true })); show(k); }

  /* 資料夾中的報表：檔名以目前資料檔的檔名開頭；自動帶入比目前報表更新的一份 */
  const timer = {};
  const later = k => { clearTimeout(timer[k]); timer[k] = setTimeout(() => scan(k), 1500); };
  const timeOf = t => { const m = /(?:^|\n)\s*時間;\s*([\d-]+ [\d:]+)/.exec(t || ""); return m ? m[1] : ""; };
  async function scan(k) {
    const st = window.MRStore, box = $("r-" + k + "-auto"); if (!st || !st.list || !S.fileName) { box.innerHTML = ""; return; }
    let L = []; try { L = await st.list(); } catch (e) { return; }
    const pre = fileStem() + "_" + cfg[k].K + "報表"; L = L.filter(f => f.name.startsWith(pre) && /\.txt$/i.test(f.name)).sort((a, b) => b.mtime - a.mtime);
    if (!L.length) { box.innerHTML = ""; return; }
    box.innerHTML = '資料夾中的報表：<select data-nosave aria-label="資料夾中的報表">' + L.map((f, i) => '<option value="' + i + '">' + esc(f.name) + "</option>").join("") + '</select> <button type="button" class="ghost">載入</button>';
    box.querySelector("button").addEventListener("click", async () => { try { setReport(k, await (await L[+box.querySelector("select").value].get()).text()); toast("已載入報表"); } catch (e) { toast("無法讀取報表"); } });
    let t = ""; try { t = await (await L[0].get()).text(); } catch (e) { return; }
    const cur = $("r-" + k + "-report").value;
    if (!/共\s*\d+\s*筆\s*$/.test(t)) return;                      // R 還在寫入
    if (!cur.trim() || timeOf(t) > timeOf(cur)) { setReport(k, t); toast("已帶入新的 " + cfg[k].K + " 報表：" + L[0].name); }
  }
  ["efa", "cfa"].forEach(build);
  const both = () => { later("efa"); later("cfa"); };
  let lastFile = "";
  window.addEventListener("fa-change", () => {
    ["efa", "cfa"].forEach(k => { if ($("r-" + k + "-box").open) cfg[k].refreshCode(); });
    if (S.fileName !== lastFile) { if (lastFile) ["efa", "cfa"].forEach(k => { $("r-" + k + "-report").value = ""; }); lastFile = S.fileName; both(); }
    ["efa", "cfa"].forEach(k => { if ($("r-" + k + "-report").value.trim()) show(k); });
  });
  window.addEventListener("focus", () => { if (S.fileName) both(); });       // 從 R 切回瀏覽器時檢查新報表
})();
