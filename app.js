/* =========================================================
   وِرْد — منطق تطبيق متابعة مراجعة القرآن الكريم
   تخزين محلي بالكامل عبر localStorage (لا يحتاج خادم)
   ========================================================= */

const STORAGE_KEY = "wird_quran_tracker_v1";

/* ---------------------------------------------------------
   الحالة والتخزين
   --------------------------------------------------------- */
function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return { review: [], recite: [] };
    const parsed = JSON.parse(raw);
    return {
      review: Array.isArray(parsed.review) ? parsed.review : [],
      recite: Array.isArray(parsed.recite) ? parsed.recite : [],
    };
  }catch(e){
    console.error("تعذر قراءة البيانات المحفوظة", e);
    return { review: [], recite: [] };
  }
}

function saveState(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

let state = loadState();
let editing = { review: null, recite: null }; // يحمل id العنصر الجاري تعديله

/* ---------------------------------------------------------
   أدوات مساعدة عامة
   --------------------------------------------------------- */
function uid(){
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function todayISO(){
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off*60000).toISOString().slice(0,10);
}

function surahByN(n){
  return SURAHS.find(s => s.n === Number(n));
}

function formatDateAr(iso){
  if(!iso) return "—";
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("ar-EG", { year:"numeric", month:"long", day:"numeric" });
}

function showToast(msg){
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(()=> t.classList.remove("show"), 2200);
}

/**
 * يحلل نص الآيات الضعيفة، يدعم أرقامًا مفردة ومجالات مثل "20-22"
 * يعيد مصفوفة كائنات {ayah, status:'pending'}
 */
function parseWeakInput(text, maxAyah){
  if(!text || !text.trim()) return [];
  const parts = text.split(",").map(p => p.trim()).filter(Boolean);
  const set = new Set();
  parts.forEach(p => {
    const rangeMatch = p.match(/^(\d+)\s*-\s*(\d+)$/);
    if(rangeMatch){
      let a = parseInt(rangeMatch[1], 10), b = parseInt(rangeMatch[2], 10);
      if(a > b) [a,b] = [b,a];
      for(let i=a; i<=b; i++){ if(!maxAyah || i<=maxAyah) set.add(i); }
    } else {
      const num = parseInt(p, 10);
      if(!isNaN(num) && (!maxAyah || num<=maxAyah)) set.add(num);
    }
  });
  return Array.from(set).sort((a,b)=>a-b).map(ayah => ({ ayah, status: "pending" }));
}

/* ---------------------------------------------------------
   تعبئة قوائم السور
   --------------------------------------------------------- */
function populateSurahSelects(){
  document.querySelectorAll('select[name="surah"]').forEach(sel => {
    sel.innerHTML = SURAHS.map(s => `<option value="${s.n}">${s.n}. ${s.name} (${s.ayat} آية)</option>`).join("");
  });
}

function wireSurahMaxSync(formEl){
  const surahSel = formEl.querySelector('select[name="surah"]');
  const fromInp = formEl.querySelector('input[name="from"]');
  const toInp = formEl.querySelector('input[name="to"]');
  function sync(){
    const s = surahByN(surahSel.value);
    if(s){
      fromInp.max = s.ayat; toInp.max = s.ayat;
    }
  }
  surahSel.addEventListener("change", sync);
  sync();
}

/* ---------------------------------------------------------
   التنقل بين التبويبات
   --------------------------------------------------------- */
function switchTab(tab){
  document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === "tab-" + tab));
  document.getElementById("mainNav").parentElement.classList.remove("open");
  if(tab === "dashboard") renderDashboard();
  if(tab === "review-log") renderReviewTable();
  if(tab === "recite-log") renderReciteTable();
  if(tab === "weak") renderWeakList();
  if(tab === "stats") renderStats();
}

document.getElementById("mainNav").addEventListener("click", e => {
  const btn = e.target.closest(".nav-item");
  if(!btn) return;
  switchTab(btn.dataset.tab);
});

document.getElementById("menuToggle")?.addEventListener("click", () => {
  document.querySelector(".sidebar").classList.toggle("open");
});

/* ---------------------------------------------------------
   لوحة المتابعة
   --------------------------------------------------------- */
function renderDashboard(){
  const totalReview = state.review.length;
  const totalRecite = state.recite.length;
  const allWeak = collectWeak();
  const pendingWeak = allWeak.filter(w => w.status === "pending").length;
  const ayatReviewed = state.review.reduce((s,r)=> s + (r.to - r.from + 1), 0);

  document.getElementById("dashboardStats").innerHTML = `
    <div class="stat-card"><span class="num">${totalReview}</span><span class="lbl">جلسة مراجعة</span></div>
    <div class="stat-card"><span class="num">${totalRecite}</span><span class="lbl">حصة سرد</span></div>
    <div class="stat-card"><span class="num">${ayatReviewed}</span><span class="lbl">آية تمت مراجعتها</span></div>
    <div class="stat-card"><span class="num">${pendingWeak}</span><span class="lbl">آية بحاجة لتثبيت</span></div>
  `;

  const recentReview = [...state.review].sort((a,b)=> b.date.localeCompare(a.date)).slice(0,5);
  document.getElementById("recentReview").innerHTML = recentReview.length ? recentReview.map(r => `
    <div class="mini-row">
      <div><span class="who">${surahByN(r.surah)?.name || "?"}</span> · الآيات ${r.from}-${r.to}</div>
      <div class="when">${formatDateAr(r.date)}</div>
    </div>`).join("") : `<div class="empty-state">لا توجد جلسات مراجعة بعد</div>`;

  const recentRecite = [...state.recite].sort((a,b)=> b.date.localeCompare(a.date)).slice(0,5);
  document.getElementById("recentRecite").innerHTML = recentRecite.length ? recentRecite.map(r => `
    <div class="mini-row">
      <div><span class="who">${surahByN(r.surah)?.name || "?"}</span> · الآيات ${r.from}-${r.to}</div>
      <div class="when">${formatDateAr(r.date)}</div>
    </div>`).join("") : `<div class="empty-state">لا توجد حصص سرد بعد</div>`;

  document.getElementById("weakCountBadge").textContent = pendingWeak;
  const topWeak = allWeak.filter(w=>w.status==="pending").slice(0,5);
  document.getElementById("dashboardWeak").innerHTML = topWeak.length ? topWeak.map(w => `
    <div class="mini-row">
      <div><span class="who">${surahByN(w.surah)?.name || "?"}</span> · آية ${w.ayah}</div>
      <div class="when">${formatDateAr(w.date)}</div>
    </div>`).join("") : `<div class="empty-state">لا توجد آيات بحاجة لتثبيت حاليًا، بارك الله فيك</div>`;
}

/* ---------------------------------------------------------
   نموذج جلسة مراجعة
   --------------------------------------------------------- */
const formReview = document.getElementById("formReview");
wireSurahMaxSync(formReview);
formReview.querySelector('input[name="date"]').value = todayISO();

formReview.addEventListener("submit", e => {
  e.preventDefault();
  const fd = new FormData(formReview);
  const from = parseInt(fd.get("from"),10), to = parseInt(fd.get("to"),10);
  const msgEl = document.getElementById("reviewMsg");
  if(from > to){
    msgEl.textContent = "خطأ: رقم الآية الأولى أكبر من الأخيرة"; msgEl.classList.add("err");
    return;
  }
  const surahN = Number(fd.get("surah"));
  const s = surahByN(surahN);
  const weak = parseWeakInput(fd.get("weak"), s?.ayat).map(w => ({...w}));

  const entry = {
    id: editing.review || uid(),
    date: fd.get("date"),
    surah: surahN,
    from, to,
    notes: fd.get("notes") || "",
    weak,
  };

  if(editing.review){
    // احتفظ بحالة الآيات الضعيفة المُثبتة مسبقًا إن كانت الأرقام نفسها
    const old = state.review.find(r => r.id === editing.review);
    if(old){
      entry.weak = entry.weak.map(w => {
        const prior = old.weak.find(o => o.ayah === w.ayah);
        return prior ? {...w, status: prior.status} : w;
      });
    }
    state.review = state.review.map(r => r.id === editing.review ? entry : r);
    editing.review = null;
    msgEl.textContent = "تم تحديث الجلسة بنجاح";
  } else {
    state.review.push(entry);
    msgEl.textContent = "تم حفظ الجلسة بنجاح";
  }
  msgEl.classList.remove("err");
  saveState();
  formReview.reset();
  formReview.querySelector('input[name="date"]').value = todayISO();
  showToast("تم حفظ جلسة المراجعة");
  setTimeout(()=> msgEl.textContent = "", 2500);
});

/* ---------------------------------------------------------
   نموذج حصة سرد
   --------------------------------------------------------- */
const formRecite = document.getElementById("formRecite");
wireSurahMaxSync(formRecite);
formRecite.querySelector('input[name="date"]').value = todayISO();

formRecite.addEventListener("submit", e => {
  e.preventDefault();
  const fd = new FormData(formRecite);
  const from = parseInt(fd.get("from"),10), to = parseInt(fd.get("to"),10);
  const msgEl = document.getElementById("reciteMsg");
  if(from > to){
    msgEl.textContent = "خطأ: رقم الآية الأولى أكبر من الأخيرة"; msgEl.classList.add("err");
    return;
  }
  const surahN = Number(fd.get("surah"));
  const s = surahByN(surahN);
  const weak = parseWeakInput(fd.get("weak"), s?.ayat).map(w => ({...w}));

  const entry = {
    id: editing.recite || uid(),
    date: fd.get("date"),
    surah: surahN,
    from, to,
    notes: fd.get("notes") || "",
    weak,
  };

  if(editing.recite){
    const old = state.recite.find(r => r.id === editing.recite);
    if(old){
      entry.weak = entry.weak.map(w => {
        const prior = old.weak.find(o => o.ayah === w.ayah);
        return prior ? {...w, status: prior.status} : w;
      });
    }
    state.recite = state.recite.map(r => r.id === editing.recite ? entry : r);
    editing.recite = null;
    msgEl.textContent = "تم تحديث الحصة بنجاح";
  } else {
    state.recite.push(entry);
    msgEl.textContent = "تم حفظ الحصة بنجاح";
  }
  msgEl.classList.remove("err");
  saveState();
  formRecite.reset();
  formRecite.querySelector('input[name="date"]').value = todayISO();
  showToast("تم حفظ حصة السرد");
  setTimeout(()=> msgEl.textContent = "", 2500);
});

/* ---------------------------------------------------------
   جداول السجلّات
   --------------------------------------------------------- */
function buildTable(rows, kind){
  if(!rows.length){
    return `<div class="empty-state">لا توجد سجلات بعد. ابدأ بتسجيل ${kind === "review" ? "جلسة مراجعة" : "حصة سرد"} جديدة.</div>`;
  }
  const sorted = [...rows].sort((a,b)=> b.date.localeCompare(a.date));
  return `
  <table>
    <thead><tr>
      <th>التاريخ</th><th>السورة</th><th>الآيات</th><th>ملاحظات</th><th>آيات للتثبيت</th><th></th>
    </tr></thead>
    <tbody>
      ${sorted.map(r => `
        <tr>
          <td>${formatDateAr(r.date)}</td>
          <td>${surahByN(r.surah)?.name || "?"}</td>
          <td>${r.from} — ${r.to}</td>
          <td class="row-notes">${r.notes ? escapeHtml(r.notes) : "—"}</td>
          <td>${r.weak.length ? r.weak.length + " آية" : "—"}</td>
          <td style="white-space:nowrap">
            <button class="icon-btn" data-edit="${r.id}" data-kind="${kind}">تعديل</button>
            <button class="icon-btn danger" data-del="${r.id}" data-kind="${kind}">حذف</button>
          </td>
        </tr>
      `).join("")}
    </tbody>
  </table>`;
}

function escapeHtml(str){
  return str.replace(/[&<>"']/g, m => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
}

function renderReviewTable(filter=""){
  const rows = state.review.filter(r => !filter || (surahByN(r.surah)?.name || "").includes(filter));
  document.getElementById("reviewTableWrap").innerHTML = buildTable(rows, "review");
}
function renderReciteTable(filter=""){
  const rows = state.recite.filter(r => !filter || (surahByN(r.surah)?.name || "").includes(filter));
  document.getElementById("reciteTableWrap").innerHTML = buildTable(rows, "recite");
}

document.getElementById("reviewSearch").addEventListener("input", e => renderReviewTable(e.target.value.trim()));
document.getElementById("reciteSearch").addEventListener("input", e => renderReciteTable(e.target.value.trim()));

document.getElementById("reviewTableWrap").addEventListener("click", e => handleTableAction(e, "review"));
document.getElementById("reciteTableWrap").addEventListener("click", e => handleTableAction(e, "recite"));

function handleTableAction(e, kind){
  const editBtn = e.target.closest("[data-edit]");
  const delBtn = e.target.closest("[data-del]");
  const list = kind === "review" ? state.review : state.recite;
  const form = kind === "review" ? formReview : formRecite;

  if(editBtn){
    const item = list.find(r => r.id === editBtn.dataset.edit);
    if(!item) return;
    form.querySelector('input[name="date"]').value = item.date;
    form.querySelector('select[name="surah"]').value = item.surah;
    form.querySelector('input[name="from"]').value = item.from;
    form.querySelector('input[name="to"]').value = item.to;
    form.querySelector('textarea[name="notes"]').value = item.notes;
    form.querySelector('input[name="weak"]').value = item.weak.map(w=>w.ayah).join(", ");
    editing[kind] = item.id;
    switchTab(kind === "review" ? "review-new" : "recite-new");
    showToast("عدّل البيانات ثم اضغط حفظ لتحديث السجل");
  }
  if(delBtn){
    if(confirm("هل أنت متأكد من حذف هذا السجل؟ لا يمكن التراجع.")){
      if(kind === "review") state.review = state.review.filter(r => r.id !== delBtn.dataset.del);
      else state.recite = state.recite.filter(r => r.id !== delBtn.dataset.del);
      saveState();
      kind === "review" ? renderReviewTable() : renderReciteTable();
      renderDashboard();
      showToast("تم الحذف");
    }
  }
}

/* ---------------------------------------------------------
   الآيات التي تحتاج لإعادة تثبيت
   --------------------------------------------------------- */
function collectWeak(){
  const out = [];
  state.review.forEach(r => r.weak.forEach(w => out.push({
    ...w, surah: r.surah, date: r.date, source: "review", parentId: r.id
  })));
  state.recite.forEach(r => r.weak.forEach(w => out.push({
    ...w, surah: r.surah, date: r.date, source: "recite", parentId: r.id
  })));
  return out.sort((a,b)=> b.date.localeCompare(a.date));
}

let weakFilterState = "pending";
document.getElementById("weakFilter").addEventListener("click", e => {
  const btn = e.target.closest(".seg-btn");
  if(!btn) return;
  document.querySelectorAll("#weakFilter .seg-btn").forEach(b=>b.classList.remove("active"));
  btn.classList.add("active");
  weakFilterState = btn.dataset.f;
  renderWeakList();
});

function renderWeakList(){
  let items = collectWeak();
  if(weakFilterState !== "all") items = items.filter(w => w.status === weakFilterState);
  const wrap = document.getElementById("weakList");
  if(!items.length){
    wrap.innerHTML = `<div class="empty-state">لا توجد آيات في هذا التصنيف حاليًا</div>`;
    return;
  }
  wrap.innerHTML = items.map(w => `
    <div class="weak-item">
      <div class="info">
        <b>${surahByN(w.surah)?.name || "?"}</b> — آية ${w.ayah}
        <span class="src-tag ${w.source === "recite" ? "recite" : ""}">${w.source === "recite" ? "من حصة سرد" : "من مراجعة"}</span>
        <div class="meta">${formatDateAr(w.date)}</div>
      </div>
      <div class="actions">
        ${w.status === "pending"
          ? `<button class="icon-btn" data-resolve="${w.source}:${w.parentId}:${w.ayah}">وضع علامة: تم التثبيت</button>`
          : `<button class="icon-btn" data-reopen="${w.source}:${w.parentId}:${w.ayah}">إعادة فتح</button>`}
      </div>
    </div>
  `).join("");
}

document.getElementById("weakList").addEventListener("click", e => {
  const resolveBtn = e.target.closest("[data-resolve]");
  const reopenBtn = e.target.closest("[data-reopen]");
  const key = resolveBtn?.dataset.resolve || reopenBtn?.dataset.reopen;
  if(!key) return;
  const [source, parentId, ayah] = key.split(":");
  const list = source === "recite" ? state.recite : state.review;
  const parent = list.find(p => p.id === parentId);
  if(!parent) return;
  const w = parent.weak.find(x => String(x.ayah) === ayah);
  if(!w) return;
  w.status = w.status === "pending" ? "resolved" : "pending";
  saveState();
  renderWeakList();
  renderDashboard();
  showToast(w.status === "resolved" ? "أحسنت، تم تثبيت الآية" : "أعيدت الآية إلى قيد المتابعة");
});

/* ---------------------------------------------------------
   الإحصائيات
   --------------------------------------------------------- */
let chartWeeks, chartSurahs, chartTypes;

function isoWeekStart(dateStr){
  const d = new Date(dateStr + "T00:00:00");
  const day = d.getDay(); // 0=Sun
  const diff = d.getDate() - day;
  const start = new Date(d.setDate(diff));
  return start.toISOString().slice(0,10);
}

function renderStats(){
  const all = [...state.review.map(r=>({...r,kind:"review"})), ...state.recite.map(r=>({...r,kind:"recite"}))];
  const ayatReviewed = state.review.reduce((s,r)=> s + (r.to-r.from+1), 0);
  const ayatRecited = state.recite.reduce((s,r)=> s + (r.to-r.from+1), 0);
  const weak = collectWeak();
  const pending = weak.filter(w=>w.status==="pending").length;
  const resolved = weak.filter(w=>w.status==="resolved").length;

  document.getElementById("statsCards").innerHTML = `
    <div class="stat-card"><span class="num">${all.length}</span><span class="lbl">إجمالي الجلسات</span></div>
    <div class="stat-card"><span class="num">${ayatReviewed}</span><span class="lbl">آية مُراجَعة</span></div>
    <div class="stat-card"><span class="num">${ayatRecited}</span><span class="lbl">آية مسرودة</span></div>
    <div class="stat-card"><span class="num">${resolved}/${pending+resolved}</span><span class="lbl">آيات تم تثبيتها</span></div>
  `;

  // آخر 10 أسابيع
  const weekMap = {};
  all.forEach(e => {
    const wk = isoWeekStart(e.date);
    weekMap[wk] = (weekMap[wk]||0) + 1;
  });
  const weekKeys = Object.keys(weekMap).sort().slice(-10);
  const weekLabels = weekKeys.map(k => formatDateAr(k).split(" ").slice(0,2).join(" "));
  const weekVals = weekKeys.map(k => weekMap[k]);

  // الأكثر مراجعة (آيات) حسب السورة
  const surahAyat = {};
  state.review.forEach(r => {
    const name = surahByN(r.surah)?.name || "?";
    surahAyat[name] = (surahAyat[name]||0) + (r.to-r.from+1);
  });
  const topSurahs = Object.entries(surahAyat).sort((a,b)=>b[1]-a[1]).slice(0,8);

  const chartColors = ["#C9A24B","#4E9B7B","#E4C87A","#8FB3A4","#B5502E","#234A3E","#9ED9BF","#E8A98F"];

  if(chartWeeks) chartWeeks.destroy();
  chartWeeks = new Chart(document.getElementById("chartWeeks"), {
    type: "line",
    data: { labels: weekLabels, datasets: [{
      label: "عدد الجلسات", data: weekVals,
      borderColor: "#C9A24B", backgroundColor: "rgba(201,162,75,0.18)",
      tension: .35, fill:true, pointBackgroundColor:"#E4C87A"
    }]},
    options: baseChartOpts(false)
  });

  if(chartSurahs) chartSurahs.destroy();
  chartSurahs = new Chart(document.getElementById("chartSurahs"), {
    type: "bar",
    data: { labels: topSurahs.map(t=>t[0]), datasets: [{
      label: "آيات مراجَعة", data: topSurahs.map(t=>t[1]),
      backgroundColor: chartColors
    }]},
    options: baseChartOpts(false)
  });

  if(chartTypes) chartTypes.destroy();
  chartTypes = new Chart(document.getElementById("chartTypes"), {
    type: "doughnut",
    data: { labels: ["جلسات مراجعة","حصص سرد"], datasets:[{
      data: [state.review.length, state.recite.length],
      backgroundColor: ["#C9A24B","#4E9B7B"], borderColor: "#16332C", borderWidth: 3
    }]},
    options: baseChartOpts(true)
  });

  // مؤشر تغطية القرآن: عدد الآيات الفريدة المراجعة من إجمالي 6236
  let coveredSet = new Set();
  state.review.forEach(r => { for(let i=r.from;i<=r.to;i++) coveredSet.add(r.surah+"-"+i); });
  const pct = Math.min(100, Math.round((coveredSet.size / TOTAL_AYAT) * 1000)/10);
  document.getElementById("coverageBar").style.width = pct + "%";
  document.getElementById("coverageText").textContent =
    `تمت مراجعة ${coveredSet.size} آية فريدة من أصل ${TOTAL_AYAT} (${pct}%)`;
}

function baseChartOpts(isDoughnut){
  return {
    responsive: true,
    plugins: {
      legend: { display: isDoughnut, labels: { color: "#F1E9D8", font: { family: "Tajawal" } } },
      tooltip: { rtl: true, titleFont:{family:"Tajawal"}, bodyFont:{family:"Tajawal"} }
    },
    scales: isDoughnut ? {} : {
      x: { ticks: { color: "#8FB3A4", font:{family:"Tajawal", size:11} }, grid:{ color:"rgba(241,233,216,0.06)"} },
      y: { ticks: { color: "#8FB3A4", font:{family:"Tajawal", size:11} }, grid:{ color:"rgba(241,233,216,0.06)"}, beginAtZero:true }
    }
  };
}

/* ---------------------------------------------------------
   النسخ الاحتياطي
   --------------------------------------------------------- */
document.getElementById("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `wird-backup-${todayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("تم تنزيل النسخة الاحتياطية");
});

document.getElementById("importFile").addEventListener("change", e => {
  const file = e.target.files[0];
  const msgEl = document.getElementById("importMsg");
  if(!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try{
      const data = JSON.parse(reader.result);
      if(!Array.isArray(data.review) || !Array.isArray(data.recite)){
        throw new Error("صيغة الملف غير صحيحة");
      }
      state = { review: data.review, recite: data.recite };
      saveState();
      msgEl.textContent = "تم استيراد البيانات بنجاح";
      msgEl.classList.remove("err");
      renderDashboard();
      showToast("تم استيراد النسخة الاحتياطية");
    }catch(err){
      msgEl.textContent = "تعذر استيراد الملف: تأكد أنه ملف نسخة احتياطية صالح";
      msgEl.classList.add("err");
    }
  };
  reader.readAsText(file);
});

document.getElementById("wipeBtn").addEventListener("click", () => {
  if(confirm("سيتم حذف جميع البيانات نهائيًا من هذا المتصفح. هل تريد المتابعة؟")){
    state = { review: [], recite: [] };
    saveState();
    renderDashboard();
    showToast("تم حذف جميع البيانات");
  }
});

/* ---------------------------------------------------------
   تسجيل Service Worker (يعمل فقط عند تقديم الملفات عبر http/https)
   --------------------------------------------------------- */
if("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")){
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(err => {
      console.warn("تعذر تسجيل Service Worker:", err);
    });
  });
}

/* ---------------------------------------------------------
   التهيئة الأولى
   --------------------------------------------------------- */
populateSurahSelects();
wireSurahMaxSync(formReview);
wireSurahMaxSync(formRecite);
renderDashboard();
