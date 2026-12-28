// 市場區隔分析頁：用 Stata 或 R 核對群數（Ward 法、VRC、ω）。網頁不計算這三項，只產生指令。
// 1. 按「複製指令」時，把分群用的因素分數（.csv）與指令檔（.do／.R）存進工具箱的資料夾，並複製一行執行指令。
//    分數檔只含目前參與分群的受訪者與勾選的因素，所以和網頁的 K 平均法使用相同的資料。
// 2. 只比較 3、4、5 群；ω 要用到前後群數的 VRC，所以指令另外計算 2 群與 6 群。
// 3. 瀏覽器讀不到資料夾的完整路徑，只知道名稱，由使用者貼上一次，記在這個瀏覽器。
// 用法：放在頁面主程式之後；主程式以 window.SegPage 提供資料與共用函式。
(() => {
  const P = window.SegPage, box = document.getElementById("cc-box"); if (!P || !box) return;
  const $ = id => document.getElementById(id), KEY = "mr.folderPath", STARTS = 50, MIN_N = 30;
  const nl = a => a.join("\n") + "\n";
  const stem = () => P.stamp().replace(/["'`$\\/:*?<>|%]/g, "_").trim() || "資料";
  const names = () => { const s = stem(); return { csv: "seg-cluster_分數_" + s + ".csv", "do": "群數核對_" + s + ".do", R: "群數核對_" + s + ".R", s }; };
  const folder = () => $("cc-path").value.trim().replace(/^["'“]+|["'”]+$/g, "").trim().replace(/\\/g, "/").replace(/(.)\/+$/, "$1");
  const vars = () => P.S.seg.use.map((_, i) => "f" + (i + 1));
  const facTxt = () => P.S.seg.use.map((j, i) => "f" + (i + 1) + " = " + P.flabel(j).replace(/[\r\n"`$]+/g, " ")).join("；");

  function csv() {
    const { S } = P, g = S.seg, L = [vars().join(",")];
    g.keep.forEach(ri => { const z = S.base.Zall[S.base.pos.get(ri)]; L.push(g.use.map(j => z[j].toFixed(6)).join(",")); });
    return nl(L);
  }

  function stata(dir) {
    const f = names(), v = vars().join(" ");
    return nl([
      "* 群數核對：Ward 法、VRC、ω（由行銷研究工具箱「市場區隔分析」產生，適用 Stata 14 以上）",
      "* " + facTxt(),
      "* 注意：執行後會清除 Stata 目前開啟的資料",
      "set more off",
      'cd "' + dir + '"',
      "capture log close mrcluster",
      'log using "群數核對_Stata結果_' + f.s + '.txt", replace text name(mrcluster)',
      'import delimited using "' + f.csv + '", clear varnames(1) case(preserve)',
      "",
      "* 計算一種分群的組內平方和與組間平方和",
      "capture program drop mr_ss",
      "program define mr_ss, rclass",
      "    args g",
      "    local w = 0",
      "    local b = 0",
      "    foreach v of varlist " + v + " {",
      "        quietly anova `v' `g'",
      "        local w = `w' + e(rss)",
      "        local b = `b' + e(mss)",
      "    }",
      "    return scalar w = `w'",
      "    return scalar b = `b'",
      "end",
      "",
      "* 一、Ward 法與樹狀圖（只畫最後十群）",
      "capture cluster drop mrward",
      "cluster wardslinkage " + v + ", name(mrward)",
      "cluster generate mrw = groups(2/7), name(mrward)",
      "forvalues k = 2/7 {",
      "    mr_ss mrw`k'",
      "    local s`k' = r(w)",
      "    if `k' == 2 local s1 = r(w) + r(b)",
      "}",
      "cluster dendrogram mrward, cutnumber(10) showcount name(mrward, replace)",
      'graph export "群數核對_Stata樹狀圖_' + f.s + '.png", replace width(1600)',
      "",
      "* 二、K 平均法：每種群數換 " + STARTS + " 組起始中心，取組內平方和最小的一組",
      "forvalues k = 2/6 {",
      "    quietly generate mrk`k' = .",
      "    local best = .",
      "    forvalues s = 1/" + STARTS + " {",
      "        capture cluster drop mrtry",
      "        capture drop mrtry_g",
      "        quietly cluster kmeans " + v + ", k(`k') name(mrtry) generate(mrtry_g) start(krandom(`s'))",
      "        mr_ss mrtry_g",
      "        local w = r(w)",
      "        local b = r(b)",
      "        if `w' < `best' {",
      "            local best = `w'",
      "            local ssb = `b'",
      "            quietly replace mrk`k' = mrtry_g",
      "        }",
      "    }",
      "    local w`k' = `best'",
      "    local v`k' = round((`ssb' / (`k' - 1)) / (`best' / (_N - `k')), .1)",
      "    local n`k' = _N",
      "    forvalues g = 1/`k' {",
      "        quietly count if mrk`k' == `g'",
      "        if r(N) < `n`k'' local n`k' = r(N)",
      "    }",
      "}",
      "",
      "* 三、整理結果（ω 用四捨五入到小數一位的 VRC 計算，可以照表上的數字驗算）",
      "local top = 3",
      "local low = 3",
      "forvalues k = 3/5 {",
      "    local a = `k' - 1",
      "    local c = `k' + 1",
      "    local o`k' = (`v`c'' - `v`k'') - (`v`k'' - `v`a'')",
      "    if `v`k'' > `v`top'' local top = `k'",
      "    if `o`k'' < `o`low'' local low = `k'",
      "}",
      'display _newline "表一　Ward 法最後六次合併（人數 " _N "）"',
      'display "合併前  合併後  組內平方和增加量  合併後組內平方和"',
      "forvalues k = 7(-1)2 {",
      "    local a = `k' - 1",
      "    display %4.0f `k' %8.0f `a' %16.1f (`s`a'' - `s`k'') %18.1f `s`a''",
      "}",
      'display _newline "表二　K 平均法比較 3 至 5 群"',
      'display "群數    組內平方和       VRC         ω    最小群人數"',
      "forvalues k = 3/5 {",
      "    display %3.0f `k' %15.1f `w`k'' %11.1f `v`k'' %10.1f `o`k'' %12.0f `n`k''",
      "}",
      'display _newline "VRC 最大：`top\' 群；ω 最小：`low\' 群"',
      "log close mrcluster"
    ]);
  }

  function rcode(dir) {
    const f = names();
    return nl([
      "# 群數核對：Ward 法、VRC、ω（由行銷研究工具箱「市場區隔分析」產生，適用 R 4.2 以上，不用安裝套件）",
      "# " + facTxt(),
      'setwd("' + dir + '")',
      'X <- as.matrix(read.csv("' + f.csv + '"))',
      "n <- nrow(X)",
      "",
      "# 一、Ward 法：height^2 / 2 就是每次合併增加的組內平方和",
      'hc <- hclust(dist(X), method = "ward.D2")',
      "add <- rev(hc$height)^2 / 2",
      "before <- 7:2",
      "ward <- data.frame(before, before - 1, sprintf(\"%.1f\", add[before - 1]),",
      "                   sprintf(\"%.1f\", sapply(before - 1, function(g) sum(add[g:(n - 1)]))))",
      'names(ward) <- c("合併前", "合併後", "組內平方和增加量", "合併後組內平方和")',
      "",
      "# 樹狀圖（只畫最後十群，下方是各群人數）",
      "cutted <- cut(as.dendrogram(hc), h = mean(rev(hc$height)[9:10]))",
      "size <- sapply(cutted$lower, function(b) attr(b, \"members\"))",
      "i <- 0",
      "tree <- dendrapply(cutted$upper, function(b) {",
      "  if (is.leaf(b)) { i <<- i + 1; attr(b, \"label\") <- paste0(\"n=\", size[i]) }",
      "  b",
      "})",
      'draw <- function() plot(tree, ylab = "Height", main = "")',
      'png("群數核對_R樹狀圖_' + f.s + '.png", width = 1600, height = 1000, res = 180); draw(); invisible(dev.off())',
      "if (interactive()) draw()",
      "",
      "# 二、K 平均法：每種群數換 " + STARTS + " 組起始中心，取組內平方和最小的一組",
      "set.seed(20261028)",
      "km <- lapply(2:6, function(k) kmeans(X, k, nstart = " + STARTS + ", iter.max = 100))",
      "w <- sapply(km, function(m) m$tot.withinss)",
      "b <- sapply(km, function(m) m$betweenss)",
      "k <- 2:6",
      "vrc <- round((b / (k - 1)) / (w / (n - k)), 1)",
      "# ω 用四捨五入到小數一位的 VRC 計算，可以照表上的數字驗算",
      "omega <- c(NA, diff(diff(vrc)), NA)",
      "small <- sapply(km, function(m) min(m$size))",
      "s <- 2:4                                   # 只列出 3、4、5 群",
      "tab <- data.frame(k[s], sprintf(\"%.1f\", w[s]), sprintf(\"%.1f\", vrc[s]), sprintf(\"%.1f\", omega[s]), small[s])",
      'names(tab) <- c("群數", "組內平方和", "VRC", "ω", "最小群人數")',
      "",
      "# 三、顯示並儲存結果",
      "out <- c(paste0(\"表一　Ward 法最後六次合併（人數 \", n, \"）\"), capture.output(print(ward, row.names = FALSE)), \"\",",
      "         \"表二　K 平均法比較 3 至 5 群\", capture.output(print(tab, row.names = FALSE)), \"\",",
      "         paste0(\"VRC 最大：\", k[s][which.max(vrc[s])], \" 群；ω 最小：\", k[s][which.min(omega[s])], \" 群\"))",
      'con <- file("群數核對_R結果_' + f.s + '.txt", "wb"); writeLines(enc2utf8(out), con, useBytes = TRUE); close(con)',
      'cat(out, sep = "\\n")'
    ]);
  }

  const ready = () => P.S.seg && P.S.seg.runs && P.S.seg.n >= MIN_N;
  function line(kind) { const f = names(); return kind === "do" ? 'do "' + folder() + "/" + f["do"] + '"' : 'source("' + folder() + "/" + f.R + '", encoding = "UTF-8")'; }
  function note(cls, t) { $("cc-msg").innerHTML = t ? '<div class="notice ' + cls + '">' + P.esc(t) + "</div>" : ""; }

  function render() {
    box.hidden = !P.S.seg; if (!P.S.seg) return;
    const ok = ready(), d = folder() || "（資料夾路徑）";
    $("cc-stata").disabled = $("cc-r").disabled = !ok;
    if (!ok) { note("warn", "有效樣本少於 " + MIN_N + " 人，不適合用這個方法核對群數。"); return; }
    $("cc-code-stata").textContent = stata(d); $("cc-code-r").textContent = rcode(d);
    const nm = window.MRStore && window.MRStore.folder, last = folder().split("/").pop();
    if (folder() && nm && last !== nm) note("warn", "路徑的最後一層是「" + last + "」，和目前設定的資料夾「" + nm + "」不同，請確認路徑是否正確。");
    else note("", "");
    $("cc-line").hidden = true;
  }

  async function put(name, text, type) {
    const blob = new Blob([text], { type });
    if (window.MRStore && window.MRStore.folder) return window.MRStore.save(name, blob, "cluster-check");
    const a = document.createElement("a"), u = URL.createObjectURL(blob);
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
  async function go(kind) {
    if (!ready()) return;
    const d = folder();
    if (!d) { note("warn", "請先貼上資料夾的完整路徑。"); $("cc-path").focus(); return; }
    if (/["`$]/.test(d) || !/^([A-Za-z]:\/|\/|~)/.test(d)) { note("warn", "路徑要從磁碟機開始，例如 G:\\我的雲端硬碟\\研究，而且不能有引號、` 或 $。"); $("cc-path").focus(); return; }
    render();
    const f = names(), t = line(kind);
    P.copyText(t, "已複製指令，請貼到 " + (kind === "do" ? "Stata 的 Command 視窗" : "R 的 Console"));
    $("cc-line").hidden = false; $("cc-line").textContent = t;
    await put(f.csv, csv(), "text/csv;charset=utf-8");
    await put(f[kind], kind === "do" ? stata(d) : rcode(d), "text/plain;charset=utf-8");
    if (!(window.MRStore && window.MRStore.folder)) note("warn", "還沒有設定資料夾，兩個檔案已下載到瀏覽器的下載位置。請把「" + f.csv + "」和「" + f[kind] + "」移到上面路徑的資料夾，再執行指令。");
  }

  try { $("cc-path").value = localStorage.getItem(KEY) || ""; } catch (e) {}
  $("cc-path").addEventListener("input", () => { try { localStorage.setItem(KEY, $("cc-path").value.trim()); } catch (e) {} render(); });
  $("cc-stata").addEventListener("click", () => go("do"));
  $("cc-r").addEventListener("click", () => go("R"));
  window.ClusterCheck = { render };
  render();
})();
