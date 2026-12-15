import { observeAuth, signInWithGoogle, signOutFromApp } from "./firebase.js?v=5";
import { BinGoRepository } from "./data-service.js?v=6";

(function () {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const labels = {
    waste: { general: "一般垃圾", recycling: "資源回收", food_waste_liquid: "廚餘／飲料液體" },
    capacity: { small_bin: "小型垃圾桶", large_container: "大型收集容器", unknown: "容量未確認" },
    access: { none: "校外訪客可進入", badge_required: "需門禁／學生證", unknown: "門禁未確認" },
    inout: { indoor: "室內", outdoor: "室外", unknown: "未確認" },
    accuracy: { exact: "精確位置", approximate: "約略位置" }
  };
  const weekdayKeys = { Mon: "mon", Tue: "tue", Wed: "wed", Thu: "thu", Fri: "fri", Sat: "sat", Sun: "sun" };
  const pointAchievements = [
    { threshold: 1, name: "校園探險家", description: "首次分享你找到的校園垃圾桶", icon: "⌖" },
    { threshold: 3, name: "綠點新芽", description: "協助大家找到 3 個新點位", icon: "✿" },
    { threshold: 5, name: "環保偵察員", description: "協助大家找到 5 個新點位", icon: "✳" },
    { threshold: 10, name: "綠色守護者", description: "累積上架 10 個新點位", icon: "✦" },
    { threshold: 15, name: "永續推手", description: "讓更多人容易找到 15 個垃圾桶", icon: "♧" },
    { threshold: 25, name: "校園地圖達人", description: "協助補上 25 個校園點位", icon: "◆" },
    { threshold: 50, name: "中大綠色大使", description: "累積上架 50 個新點位", icon: "♻" },
    { threshold: 100, name: "百點守護者", description: "為校園地圖貢獻 100 個新點位", icon: "★" }
  ];
  const state = { bins: [], binsLoaded: false, binsLoadError: false, filtered: [], selectedId: null, userLocation: null, currentUser: null, accountReports: [], assistantStarted: false, assistantBusy: false, assistantRequestId: 0, map: null, markerLayer: null, userMarker: null, markers: new Map(), modal: null, toastTimer: null, pickingNewPoint: false, newPointCoords: null, pendingAuthAction: null, authSource: null };

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const wasteLabel = list => (list || []).map(key => labels.waste[key] || key).join("、") || "未確認";
  const binById = id => state.bins.find(bin => bin.id === id);
  function showToast(message) {
    const toast = $("#toast"); toast.textContent = message; toast.classList.add("is-visible");
    clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2900);
  }
  function openModal(modal) {
    $$(".modal").forEach(item => { item.hidden = item !== modal; });
    $("#modal-backdrop").hidden = false; document.body.style.overflow = "hidden"; state.modal = modal;
    setTimeout(() => $(".close-modal", modal)?.focus(), 0);
  }
  function closeModal() {
    if (!state.modal) return;
    state.modal.hidden = true; $("#modal-backdrop").hidden = true; document.body.style.overflow = ""; state.modal = null;
  }
  function setError(node, message) { node.textContent = message; node.hidden = !message; }
  function updateAccountButton(user) {
    const label = $("#account-button-label");
    label.textContent = user ? "我的帳號" : "登入";
    $("#account-button").dataset.authenticated = user ? "true" : "false";
    $("#account-button").setAttribute("aria-label", user ? "開啟我的回報歷史與成就" : "登入以查看回報歷史與成就");
  }
  function formatReportDate(value) {
    if (!value) return "時間未提供";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "時間未提供";
    return new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  }
  function reportStatus(report) {
    if (report.moderationStatus === "approved") return { key: "approved", label: "已上架" };
    if (report.moderationStatus === "rejected") return { key: "rejected", label: "未採納" };
    return { key: "pending", label: "審核中" };
  }
  function reportTitle(report) {
    if (report.reportType === "new_point") return report.newPoint?.name || "新增點位";
    const bin = binById(report.targetBinId);
    const type = report.reportType === "full" ? "垃圾桶已滿" : report.reportType === "removed" ? "點位已撤除" : "點位狀況回報";
    return bin?.name ? `${type} · ${bin.name}` : type;
  }
  function renderAccount(reports) {
    state.accountReports = reports;
    const approvedPoints = reports.filter(report => report.reportType === "new_point" && report.moderationStatus === "approved").length;
    const unlockedAchievements = pointAchievements.filter(achievement => approvedPoints >= achievement.threshold).length;
    const pendingReports = reports.filter(report => report.moderationStatus === "pending").length;
    const pendingPoints = reports.filter(report => report.reportType === "new_point" && report.moderationStatus === "pending").length;
    $("#account-approved-count").textContent = String(approvedPoints);
    $("#account-pending-count").textContent = String(pendingReports);
    $("#account-history-count").textContent = String(reports.length);
    $("#achievement-summary-count").textContent = `${approvedPoints} 個已上架新點位 · 已解鎖 ${unlockedAchievements}/${pointAchievements.length} 個成就`;
    $("#achievement-review-hint").textContent = pendingPoints ? `${pendingPoints} 個新點位仍在審核中，通過後會計入成就。` : "成就依審核通過並上架的新點位計算。";

    const history = $("#account-history-list");
    if (!reports.length) {
      history.innerHTML = `<div class="account-empty"><span class="account-empty-icon">＋</span><b>還沒有回報紀錄</b><p>新增一個校園垃圾桶點位，開始累積你的環保成就。</p><button class="button button-outline" id="account-empty-report">回報新點位</button></div>`;
    } else {
      history.innerHTML = reports.map(report => {
        const status = reportStatus(report);
        const typeLabel = report.reportType === "new_point" ? "新增點位" : report.reportType === "full" ? "垃圾桶已滿" : report.reportType === "removed" ? "點位已撤除" : "點位狀況";
        const note = report.reviewNote || report.note;
        return `<article class="history-item"><div class="history-item-top"><span class="history-type">${escapeHtml(typeLabel)}</span><span class="history-status ${status.key}">${status.label}</span></div><h3>${escapeHtml(reportTitle(report))}</h3><div class="history-meta">${escapeHtml(formatReportDate(report.submittedAt))}</div>${note ? `<p class="history-note">${escapeHtml(note)}</p>` : ""}</article>`;
      }).join("");
    }

    $("#achievement-list").innerHTML = pointAchievements.map(achievement => {
      const unlocked = approvedPoints >= achievement.threshold;
      const progress = unlocked ? "已解鎖" : `${approvedPoints} / ${achievement.threshold} 個點位`;
      return `<article class="achievement-card${unlocked ? " is-unlocked" : ""}"><span class="achievement-icon" aria-hidden="true">${achievement.icon}</span><div class="achievement-copy"><div class="achievement-title-row"><b>${achievement.name}</b><span class="achievement-state">${progress}</span></div><p>${achievement.description}</p><div class="achievement-progress"><i style="width:${Math.min(100, Math.round(approvedPoints / achievement.threshold * 100))}%"></i></div></div></article>`;
    }).join("");
    const next = pointAchievements.find(achievement => approvedPoints < achievement.threshold);
    $("#achievement-next-step").textContent = next ? `再上架 ${next.threshold - approvedPoints} 個新點位即可解鎖「${next.name}」。` : "太棒了，你已解鎖目前所有成就。";
    $("#account-empty-report")?.addEventListener("click", () => { closeModal(); openModal($("#contribute-modal")); });
  }
  async function openAccountModal() {
    const user = state.currentUser;
    if (!user) { requestAuth("account"); return; }
    $("#account-user-label").textContent = user.displayName || user.email || "已登入 Google 帳號";
    $("#account-history-list").innerHTML = `<p class="account-loading">正在載入回報紀錄…</p>`;
    setError($("#account-error"), "");
    switchAccountTab("history");
    openModal($("#account-modal"));
    try {
      const reports = await BinGoRepository.listUserContributions(user);
      if (state.currentUser?.uid === user.uid && state.modal === $("#account-modal")) renderAccount(reports);
    } catch (error) {
      console.error("Could not load account contributions.", error);
      setError($("#account-error"), error.code === "permission-denied" ? "目前無法讀取回報紀錄。請確認 Firestore 規則已允許使用者讀取自己的回報。" : error.message || "回報紀錄載入失敗，請稍後再試。");
      $("#account-history-list").innerHTML = `<p class="account-loading">暫時無法載入回報紀錄。</p>`;
    }
  }
  function switchAccountTab(tab) {
    const historySelected = tab === "history";
    $("#account-history-tab").classList.toggle("is-active", historySelected);
    $("#account-history-tab").setAttribute("aria-selected", String(historySelected));
    $("#account-achievements-tab").classList.toggle("is-active", !historySelected);
    $("#account-achievements-tab").setAttribute("aria-selected", String(!historySelected));
    $("#account-history-panel").hidden = !historySelected;
    $("#account-achievements-panel").hidden = historySelected;
  }
  function isFull(bin) { return !!bin.fullUntil && new Date(bin.fullUntil).getTime() > Date.now(); }
  function getTaipeiClock(date = new Date()) {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
    const part = type => parts.find(item => item.type === type)?.value;
    return { day: weekdayKeys[part("weekday")], time: `${part("hour")}:${part("minute")}` };
  }
  function isOpenNow(openingHours) {
    if (openingHours?.state === "always") return true;
    if (!openingHours || openingHours.state !== "known") return false;
    const now = getTaipeiClock(), ranges = openingHours.weekly?.[now.day] || [];
    return ranges.some(range => now.time >= range.start && (now.time < range.end || (range.end === "23:59" && now.time === "23:59")));
  }
  function hoursSummary(openingHours) {
    if (openingHours?.state === "always") return "24 小時全天開放";
    if (!openingHours || openingHours.state !== "known") return "時段未確認";
    const days = [["mon", "一"], ["tue", "二"], ["wed", "三"], ["thu", "四"], ["fri", "五"], ["sat", "六"], ["sun", "日"]];
    const weekly = openingHours.weekly || {};
    const items = days.map(([day, label], index) => {
      const ranges = weekly[day] || [], previousDay = days[(index + days.length - 1) % days.length][0], nextDay = days[(index + 1) % days.length][0];
      const ownRanges = ranges.filter(range => !(range.start === "00:00" && (weekly[previousDay] || []).some(previous => previous.end === "23:59")));
      const formatted = ownRanges.map(range => {
        const nextMorning = (weekly[nextDay] || []).find(next => next.start === "00:00");
        const end = range.end === "23:59" ? (nextMorning ? `隔日 ${nextMorning.end}` : "24:00") : range.end;
        return `${range.start}–${end}`;
      });
      return formatted.length ? `${label} ${formatted.join("、")}` : `${label}休息`;
    });
    return items.length ? items.join("　") : "每週未設定開放時段";
  }
  function taipeiTime(date) {
    return new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(date));
  }
  function distanceMeters(pointA, pointB) {
    const rad = x => x * Math.PI / 180, dLat = rad(pointB.latitude - pointA.latitude), dLng = rad(pointB.longitude - pointA.longitude);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(pointA.latitude)) * Math.cos(rad(pointB.latitude)) * Math.sin(dLng / 2) ** 2;
    return Math.round(6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  }
  function distanceText(bin) {
    if (!state.userLocation) return "";
    const value = distanceMeters(state.userLocation, bin);
    return value < 1000 ? `約 ${value} 公尺` : `約 ${(value / 1000).toFixed(1)} 公里`;
  }
  function assistantIntent(question) {
    const text = question.toLocaleLowerCase("zh-Hant");
    const waste = [];
    if (/回收|寶特瓶|紙類|塑膠|鋁罐/.test(text)) waste.push("recycling");
    if (/廚餘|剩菜|廚餘桶|飲料液體|倒飲料|液體/.test(text)) waste.push("food_waste_liquid");
    if (/一般垃圾|普通垃圾|垃圾袋/.test(text)) waste.push("general");
    const wantsOpen = /目前開放|現在開|現在有開|開放中|營業中|還有開|此刻/.test(text);
    const wantsAlways = /24\s*小時|二十四小時|全天開放|全天都開放/.test(text);
    const visitorOnly = /校外|訪客|不用門禁|不需要門禁|免門禁|不需門禁|可自由進入|一般人可進/.test(text);
    const wantsAccess = /需門禁|要門禁|需要學生證|刷卡/.test(text);
    const outdoor = /室外|戶外/.test(text), indoor = /室內/.test(text);
    const nearby = /附近|最近|離我近|距離近/.test(text);
    const cleaned = text
      .replace(/目前開放|現在開|現在有開|開放中|營業中|還有開|此刻|24\s*小時|二十四小時|全天開放|全天都開放|不用門禁|不需要門禁|不需門禁|免門禁|校外|訪客|可自由進入|一般人可進|需門禁|要門禁|需要學生證|刷卡|室外|戶外|室內|附近|最近|離我近|距離近/g, " ")
      .replace(/一般垃圾|普通垃圾|垃圾袋|垃圾桶|回收桶|回收|資源|寶特瓶|紙類|塑膠|鋁罐|廚餘|剩菜|飲料液體|倒飲料|液體/g, " ")
      .replace(/請問|可以|幫我|幫忙|找一下|推薦|找|哪裡|在哪裡|在哪|我要|我想|有沒有|有嗎|能不能|給我|的|嗎|呢|要|想/g, " ")
      .replace(/[，。！？、,.!?\s]/g, "").trim();
    const locationGrams = new Set();
    for (const match of cleaned.matchAll(/[\p{Script=Han}]{2,}|[a-z0-9]{2,}/gu)) {
      const token = match[0];
      if (/^[\p{Script=Han}]+$/u.test(token)) {
        for (let size = 2; size <= Math.min(5, token.length); size++) {
          for (let index = 0; index <= token.length - size; index++) locationGrams.add(token.slice(index, index + size));
        }
      } else locationGrams.add(token);
    }
    return { waste, wantsOpen, wantsAlways, visitorOnly, wantsAccess, outdoor, indoor, nearby, locationGrams };
  }
  function getAssistantMatches(question) {
    const intent = assistantIntent(question);
    const candidates = state.bins.filter(bin => {
      if (intent.waste.length && !intent.waste.some(type => (bin.acceptedWasteTypes || []).includes(type))) return false;
      if (intent.wantsOpen && !isOpenNow(bin.openingHours)) return false;
      if (intent.wantsAlways && bin.openingHours?.state !== "always") return false;
      if (intent.visitorOnly && bin.accessRequirement !== "none") return false;
      if (intent.wantsAccess && bin.accessRequirement !== "badge_required") return false;
      if (intent.outdoor && bin.indoorOutdoor !== "outdoor") return false;
      if (intent.indoor && bin.indoorOutdoor !== "indoor") return false;
      return true;
    }).map(bin => {
      const searchText = `${bin.name || ""} ${bin.locationDescription || ""}`.toLocaleLowerCase("zh-Hant");
      const locationScore = [...intent.locationGrams].reduce((score, gram) => score + (searchText.includes(gram) ? gram.length : 0), 0);
      return { bin, locationScore };
    });
    if (intent.locationGrams.size) {
      const locationMatches = candidates.filter(item => item.locationScore > 0);
      if (locationMatches.length) {
        locationMatches.sort((a, b) => b.locationScore - a.locationScore);
        return { intent, bins: locationMatches.map(item => item.bin), locationMiss: false };
      }
      if (!intent.waste.length && !intent.wantsOpen && !intent.wantsAlways && !intent.visitorOnly && !intent.wantsAccess && !intent.outdoor && !intent.indoor) {
        return { intent, bins: [], locationMiss: true };
      }
    }
    if (intent.nearby && state.userLocation) candidates.sort((a, b) => distanceMeters(state.userLocation, a.bin) - distanceMeters(state.userLocation, b.bin));
    else if (intent.nearby) candidates.sort((a, b) => (a.bin.positionAccuracy === "exact" ? 0 : 1) - (b.bin.positionAccuracy === "exact" ? 0 : 1));
    return { intent, bins: candidates.map(item => item.bin), locationMiss: false };
  }
  function assistantPointMeta(bin) {
    const open = bin.openingHours?.state === "always" ? "24 小時全天開放" : isOpenNow(bin.openingHours) ? "目前開放" : bin.openingHours?.state === "known" ? "目前非開放時段" : "時段未確認";
    const tags = [...(bin.acceptedWasteTypes || []).map(type => labels.waste[type]).filter(Boolean), labels.access[bin.accessRequirement] || "門禁未確認", open, labels.accuracy[bin.positionAccuracy] || "位置未確認"];
    if (state.userLocation) tags.unshift(distanceText(bin));
    return tags;
  }
  function appendAssistantMessage(role, text, bins = []) {
    const messages = $("#assistant-messages"), item = document.createElement("div"), bubble = document.createElement("div");
    item.className = `assistant-message ${role}`; bubble.className = "assistant-bubble"; bubble.textContent = text; item.append(bubble);
    if (role === "assistant") bins.slice(0, 3).forEach(bin => {
      const card = document.createElement("article"), top = document.createElement("div"), pin = document.createElement("span"), copy = document.createElement("div"), name = document.createElement("b"), description = document.createElement("p"), meta = document.createElement("div"), open = document.createElement("button");
      card.className = "assistant-point"; top.className = "assistant-point-top"; pin.className = "assistant-point-pin"; pin.textContent = bin.positionAccuracy === "approximate" ? "⌖" : "⌾";
      copy.className = "assistant-point-copy"; name.textContent = bin.name || "校園垃圾桶"; description.textContent = bin.locationDescription || "位置描述尚未提供。";
      copy.append(name, description); top.append(pin, copy); card.append(top); meta.className = "assistant-point-meta";
      assistantPointMeta(bin).forEach(value => { const tag = document.createElement("span"); tag.textContent = value; meta.append(tag); });
      open.className = "assistant-point-open"; open.type = "button"; open.dataset.binId = bin.id; open.textContent = "查看點位資訊";
      card.append(meta, open); item.append(card);
    });
    messages.append(item); messages.scrollTop = messages.scrollHeight;
  }
  function setAssistantBusy(busy) {
    state.assistantBusy = busy; $("#assistant-submit")?.toggleAttribute("disabled", busy);
    $$("#assistant-suggestions button").forEach(button => button.disabled = busy);
    const typing = $("#assistant-typing");
    if (busy && !typing) {
      const item = document.createElement("div"); item.id = "assistant-typing"; item.className = "assistant-message";
      item.innerHTML = '<span class="assistant-typing" aria-label="助理正在整理點位"><i></i><i></i><i></i></span>';
      $("#assistant-messages").append(item); $("#assistant-messages").scrollTop = $("#assistant-messages").scrollHeight;
    } else if (!busy) typing?.remove();
  }
  function answerAssistant(question) {
    if (!state.binsLoaded) return { text: "我還在載入校園點位資料，請稍等一下再問。", bins: [] };
    if (state.binsLoadError) return { text: "目前無法讀取公開點位資料。請先關閉助理，再使用地圖中的重試功能。", bins: [] };
    if (!state.bins.length) return { text: "目前沒有已上架的校園垃圾桶點位。", bins: [] };
    const { intent, bins, locationMiss } = getAssistantMatches(question);
    if (locationMiss) return { text: "目前公開點位裡沒有找到這個地點。你可以改用館舍名稱或附近地標再問一次。", bins: [] };
    if (!bins.length) {
      if (intent.wantsOpen) return { text: "目前資料裡沒有符合條件且標示為「目前開放」的點位。時段未確認的點位不會算入開放結果，你可以放寬條件或直接查看地圖。", bins: [] };
      if (intent.wantsAlways) return { text: "目前公開點位裡沒有符合條件並確認為 24 小時全天開放的垃圾桶。", bins: [] };
      return { text: "目前公開點位裡沒有符合這些條件的垃圾桶。試著移除一個條件，或只搜尋館舍名稱。", bins: [] };
    }
    const lead = intent.nearby && !state.userLocation ? "我找到符合條件的點位。若想按離你最近的順序排列，可以使用地圖上的定位按鈕。" : intent.nearby ? "依你目前授權的位置，以下是距離較近的點位（直線距離估算）。" : "以下是依公開點位資料找到的結果。";
    const more = bins.length > 3 ? `\n另有 ${bins.length - 3} 個符合條件的點位，可再縮小搜尋範圍。` : "";
    return { text: `${lead}${more}`, bins };
  }
  function sendAssistantQuestion(question) {
    const text = question.trim(); if (!text || state.assistantBusy) return;
    const requestId = ++state.assistantRequestId;
    appendAssistantMessage("user", text); $("#assistant-input").value = ""; setAssistantBusy(true);
    const result = answerAssistant(text);
    setTimeout(() => {
      if (requestId !== state.assistantRequestId) return;
      $("#assistant-typing")?.remove(); appendAssistantMessage("assistant", result.text, result.bins); setAssistantBusy(false);
    }, 340);
  }
  function updateAssistantPointCount() {
    $("#assistant-point-count").textContent = state.bins.length ? `依 ${state.bins.length} 個已上架點位回答` : state.binsLoadError ? "點位資料讀取失敗" : state.binsLoaded ? "目前沒有已上架點位" : "點位資料載入中";
  }
  function startAssistant() {
    if (!state.assistantStarted) {
      appendAssistantMessage("assistant", "你好！告訴我你要丟什麼，或說明你希望的條件。我可以依分類、開放狀態、門禁、室內外和館舍位置幫你找點位。");
      state.assistantStarted = true;
    }
    updateAssistantPointCount();
    openModal($("#assistant-modal"));
    setTimeout(() => $("#assistant-input").focus(), 30);
  }
  function getFilters() {
    return {
      open: $("#filter-open-now").checked,
      visitors: $("#filter-visitors").checked,
      waste: $$(".filter-waste:checked").map(input => input.value),
      capacity: $$(".filter-capacity:checked").map(input => input.value),
      query: $("#search-input").value.trim().toLocaleLowerCase("zh-Hant")
    };
  }
  function applyFilters() {
    const filters = getFilters();
    state.filtered = state.bins.filter(bin => {
      if (filters.open && !isOpenNow(bin.openingHours)) return false;
      if (filters.visitors && bin.accessRequirement !== "none") return false;
      if (filters.waste.length && !filters.waste.some(waste => (bin.acceptedWasteTypes || []).includes(waste))) return false;
      if (filters.capacity.length && !filters.capacity.includes(bin.capacityClass)) return false;
      if (filters.query && !`${bin.name} ${bin.locationDescription}`.toLocaleLowerCase("zh-Hant").includes(filters.query)) return false;
      return true;
    });
    if (state.userLocation) state.filtered.sort((a, b) => distanceMeters(state.userLocation, a) - distanceMeters(state.userLocation, b));
    renderFilters(); renderList(); renderMapMarkers();
  }
  function renderFilters() {
    const f = getFilters(), chips = [];
    if (f.open) chips.push("目前開放"); if (f.visitors) chips.push("訪客可進入");
    f.waste.forEach(value => chips.push(labels.waste[value])); f.capacity.forEach(value => chips.push(labels.capacity[value]));
    $("#filter-count").textContent = String(chips.length);
    $("#active-chips").innerHTML = chips.map(chip => `<span class="filter-chip">${escapeHtml(chip)}</span>`).join("");
    $("#result-count").textContent = `${state.filtered.length} 個點位`;
    $("#map-result-count").textContent = `${state.filtered.length} 個點位`;
    $("#sort-label").textContent = state.userLocation ? "直線距離估算" : "校園全部";
    $("#sort-label").disabled = false;
  }
  function markerSymbol() { return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9h10l-1 12H8L7 9Zm-1-3h12M10 6l1-2h2l1 2M10 12v5m4-5v5"/></svg>`; }
  function mapPopupContent(bin) {
    const openNow = isOpenNow(bin.openingHours), knownHours = bin.openingHours?.state === "known";
    const currentStatus = openNow ? "目前開放" : knownHours ? "目前非開放時段" : "時段未確認";
    const statusClass = openNow ? "is-open" : knownHours ? "is-closed" : "is-unknown";
    const hours = bin.openingHours?.state === "always" ? "24 小時全天開放" : knownHours ? hoursSummary(bin.openingHours) : "時段未確認";
    return `<div class="bin-map-popup"><div class="map-popup-topline"><span class="map-popup-status ${statusClass}">${currentStatus}</span><span class="map-popup-accuracy">${escapeHtml(labels.accuracy[bin.positionAccuracy] || "位置未確認")}</span></div><strong class="map-popup-title">${escapeHtml(bin.name)}</strong><p class="map-popup-location">${escapeHtml(bin.locationDescription || "位置描述未提供")}</p><div class="map-popup-facts"><div class="map-popup-fact"><span>可收受</span><b>${escapeHtml(wasteLabel(bin.acceptedWasteTypes))}</b></div><div class="map-popup-fact"><span>環境</span><b>${escapeHtml(labels.inout[bin.indoorOutdoor] || "未確認")} · ${escapeHtml(labels.access[bin.accessRequirement] || "門禁未確認")}</b></div><div class="map-popup-fact"><span>開放時段</span><b class="map-popup-hours">${escapeHtml(hours)}</b></div></div><button type="button" class="map-popup-detail" data-bin-id="${escapeHtml(bin.id)}" aria-label="查看 ${escapeHtml(bin.name)} 完整資訊">查看完整資訊 <span aria-hidden="true">→</span></button></div>`;
  }
  function renderList() {
    const list = $("#bin-list");
    if (!state.filtered.length) {
      if (!state.bins.length) {
        list.innerHTML = `<div class="list-empty"><strong>目前沒有已確認的點位</strong></div>`;
        return;
      }
      list.innerHTML = `<div class="list-empty"><strong>目前條件沒有符合的點位</strong><p>試著調整篩選或清除搜尋條件，查看校園其他點位。</p><button class="button button-outline" id="empty-clear">清除篩選</button></div>`;
      $("#empty-clear").addEventListener("click", clearFilters); return;
    }
    list.innerHTML = state.filtered.map(bin => {
      const approximate = bin.positionAccuracy === "approximate", active = state.selectedId === bin.id, tags = [
        `<span class="mini-tag ${approximate ? "accuracy-approx" : "accuracy-exact"}">${labels.accuracy[bin.positionAccuracy] || "未確認"}</span>`,
        `<span class="mini-tag">${escapeHtml(labels.capacity[bin.capacityClass] || "容量未確認")}</span>`,
        isFull(bin) ? `<span class="mini-tag is-full">近期滿溢</span>` : ""
      ].join("");
      return `<article class="bin-card${active ? " is-selected" : ""}" data-bin-id="${escapeHtml(bin.id)}" tabindex="0" role="button" aria-label="查看 ${escapeHtml(bin.name)} 詳情"><div class="bin-card-top"><span class="bin-card-marker${approximate ? " approx" : ""}">${markerSymbol()}</span><div class="bin-card-main"><h3>${escapeHtml(bin.name)}</h3><div class="bin-location">${escapeHtml(bin.locationDescription)}</div></div><svg class="bin-chevron" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></div><div class="bin-card-bottom"><div class="tag-row">${tags}</div><span class="distance">${state.userLocation ? `${escapeHtml(distanceText(bin))}<br><small>直線距離估算</small>` : ""}</span></div></article>`;
    }).join("");
    $$(".bin-card", list).forEach(card => {
      const select = () => selectBin(card.dataset.binId, true);
      card.addEventListener("click", select); card.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(); } });
    });
  }
  function renderMapMarkers() {
    if (state.map && state.markerLayer) {
      state.markerLayer.clearLayers(); state.markers.clear();
      for (const bin of state.filtered) {
        const icon = L.divIcon({ className: "map-marker-shell", html: `<div class="map-marker ${bin.positionAccuracy === "approximate" ? "approx" : ""}">${markerSymbol()}</div>`, iconSize: [33, 41], iconAnchor: [16, 37], popupAnchor: [0, -35] });
        const marker = L.marker([bin.latitude, bin.longitude], { icon, title: `${bin.name}，${labels.accuracy[bin.positionAccuracy]}` }).bindPopup(mapPopupContent(bin), { maxWidth: 310, minWidth: 245, autoPan: true, keepInView: true, className: "bin-info-popup" }).addTo(state.markerLayer);
        marker.on("click", () => selectBin(bin.id, false)); state.markers.set(bin.id, marker);
      }
    } else if ($("#map-fallback")) renderFallbackMarkers();
  }
  function createFallbackMap() {
    const mapNode = $("#map"); mapNode.innerHTML = `<div id="map-fallback" class="map-fallback" role="application" aria-label="中央大學校園示意圖"><div class="fallback-campus-label label-main">中央大學</div><span class="fallback-building" style="left:22%;top:23%">文學院</span><span class="fallback-building" style="left:53%;top:24%">總圖書館</span><span class="fallback-building" style="left:72%;top:49%">工程五館</span><span class="fallback-building" style="left:43%;top:69%">松苑餐廳</span><span class="fallback-building" style="left:23%;top:77%">活動中心</span><span class="fallback-building" style="left:76%;top:76%">依仁堂</span><div class="fallback-path path-a"></div><div class="fallback-path path-b"></div><div class="fallback-path path-c"></div><div id="fallback-markers"></div></div>`;
    $("#map-fallback").addEventListener("click", event => {
      if (!state.pickingNewPoint) { if (!event.target.closest(".fallback-info-popup")) $("#fallback-info-popup")?.remove(); return; }
      if (event.target.closest(".fallback-marker,.fallback-info-popup")) return;
      const rect = event.currentTarget.getBoundingClientRect(), x = (event.clientX - rect.left) / rect.width, y = (event.clientY - rect.top) / rect.height;
      const coords = { latitude: 24.9724 - y * .0075, longitude: 121.1898 + x * .0072 }; onMapPointChosen(coords);
    });
    renderFallbackMarkers();
  }
  function renderFallbackMarkers() {
    const layer = $("#fallback-markers"); if (!layer) return; layer.innerHTML = "";
    state.filtered.forEach(bin => {
      const button = document.createElement("button"); button.className = `fallback-marker ${bin.positionAccuracy === "approximate" ? "approx" : ""}`; button.setAttribute("aria-label", `${bin.name}，${labels.accuracy[bin.positionAccuracy]}`);
      button.title = bin.name; button.innerHTML = markerSymbol();
      button.style.left = `${Math.min(92, Math.max(5, (bin.longitude - 121.1898) / .0072 * 100))}%`;
      button.style.top = `${Math.min(91, Math.max(8, (24.9724 - bin.latitude) / .0075 * 100))}%`;
      button.addEventListener("click", event => { event.stopPropagation(); if (state.pickingNewPoint) return; selectBin(bin.id, false); showFallbackPopup(bin, button); }); layer.append(button);
    });
  }
  function showFallbackPopup(bin, markerButton) {
    const layer = $("#fallback-markers"), mapNode = $("#map-fallback"); if (!layer || !mapNode) return;
    $("#fallback-info-popup")?.remove();
    const popup = document.createElement("div"); popup.id = "fallback-info-popup"; popup.className = "fallback-info-popup"; popup.innerHTML = mapPopupContent(bin);
    const mapRect = mapNode.getBoundingClientRect(), markerRect = markerButton.getBoundingClientRect();
    const halfWidth = Math.min(145, (mapRect.width - 24) / 2);
    popup.style.left = `${Math.max(halfWidth + 12, Math.min(mapRect.width - halfWidth - 12, markerRect.left - mapRect.left + markerRect.width / 2))}px`;
    popup.style.top = `${Math.max(20, markerRect.top - mapRect.top)}px`;
    popup.addEventListener("click", event => event.stopPropagation()); layer.append(popup);
  }
  function initializeMap() {
    $("#map").addEventListener("click", event => {
      if (!(event.target instanceof Element)) return;
      const detailButton = event.target.closest(".map-popup-detail"); if (!detailButton) return;
      event.preventDefault(); event.stopPropagation();
      const id = detailButton.dataset.binId; if (!id || !binById(id)) return;
      state.markers.get(id)?.closePopup(); selectBin(id, true);
    }, true);
    if (!window.L) { $("#map-error").hidden = false; createFallbackMap(); return; }
    try {
      state.map = L.map("map", { zoomControl: false, scrollWheelZoom: false }).setView([24.9685, 121.1935], 16);
      L.control.zoom({ position: "bottomright" }).addTo(state.map);
      L.tileLayer("https://tile.openstreetmap.de/{z}/{x}/{y}.png", { maxZoom: 20, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(state.map);
      state.markerLayer = L.layerGroup().addTo(state.map);
      state.map.on("click", event => { if (state.pickingNewPoint) onMapPointChosen(event.latlng); });
      state.map.on("tileerror", () => { $("#map-error").hidden = false; });
      setTimeout(() => state.map.invalidateSize(), 100);
    } catch (error) { console.error("Leaflet initialization failed", error); $("#map-error").hidden = false; createFallbackMap(); }
  }
  function selectBin(id, showDetails) {
    const bin = binById(id); if (!bin) return;
    state.selectedId = id; renderList();
    if (state.map && state.markers.has(id)) { state.map.panTo([bin.latitude, bin.longitude], { animate: true }); if (!showDetails) state.markers.get(id).openPopup(); }
    if (showDetails) openDetails(bin);
  }
  function openDetails(bin) {
    $("#detail-title").textContent = bin.name;
    const hasPhoto = Boolean(bin.photoUrl);
    $("#detail-photo").hidden = !hasPhoto; $("#detail-photo-placeholder").hidden = hasPhoto;
    if (hasPhoto) { $("#detail-photo").src = bin.photoUrl; $("#detail-photo").alt = bin.photoAlt || `${bin.name}位置照片`; }
    else { $("#detail-photo").removeAttribute("src"); }
    const approximate = bin.positionAccuracy === "approximate";
    $("#detail-accuracy").textContent = labels.accuracy[bin.positionAccuracy] || "位置未確認"; $("#detail-accuracy").classList.toggle("approx", approximate);
    $("#detail-description").textContent = bin.locationDescription || "未確認"; $("#approx-notice").hidden = !approximate;
    $("#approx-notice p").textContent = hasPhoto ? "導航只到館舍附近，請搭配現場照片與位置描述確認。" : "導航只到館舍附近，請依位置描述確認實際位置。";
    $("#full-status").hidden = !isFull(bin);
    $("#full-status").textContent = isFull(bin) ? `近期回報滿溢 · 提示至 ${taipeiTime(bin.fullUntil)}` : "";
    const tagEntries = [...(bin.acceptedWasteTypes || []).map(value => labels.waste[value]), labels.capacity[bin.capacityClass] || "容量未確認"];
    $("#detail-tags").innerHTML = tagEntries.map(tag => `<span class="detail-tag">${escapeHtml(tag)}</span>`).join("");
    const fields = [
      ["可收受類別", wasteLabel(bin.acceptedWasteTypes)], ["容器大小", labels.capacity[bin.capacityClass] || "未確認"],
      ["室內／室外", labels.inout[bin.indoorOutdoor] || "未確認"], ["門禁", labels.access[bin.accessRequirement] || "未確認"],
      ["每週開放時段", hoursSummary(bin.openingHours)], ["目前狀態", isOpenNow(bin.openingHours) ? "目前開放" : (bin.openingHours?.state === "known" ? "目前非開放時段" : "時段未確認")]
    ];
    $("#detail-info").innerHTML = fields.map(([label, value]) => `<div class="info-cell"><div class="info-label">${escapeHtml(label)}</div><div class="info-value">${escapeHtml(value)}</div></div>`).join("");
    $("#last-verified").textContent = bin.lastVerifiedAt ? `最後確認：${bin.lastVerifiedAt}　·　特殊日期開放情況可能不同` : "最後確認日期未確認　·　特殊日期開放情況可能不同";
    $("#report-existing").dataset.binId = bin.id; $("#navigate-button").dataset.binId = bin.id;
    openModal($("#detail-modal"));
  }
  function clearFilters() {
    $("#filter-open-now").checked = false; $("#filter-visitors").checked = false; $$(".filter-waste,.filter-capacity").forEach(input => input.checked = false); $("#search-input").value = ""; applyFilters();
  }
  function openReportFor(bin) {
    $("#report-target").textContent = bin ? `回報點位：${bin.name}` : "請先從地圖選取欲回報的點位。";
    $("#report-submit").dataset.binId = bin?.id || ""; $("#report-note").value = ""; setError($("#report-error"), ""); openModal($("#report-modal"));
  }
  function requestAuth(action) {
    state.pendingAuthAction = action;
    state.authSource = action === "status" ? $("#report-modal") : action === "newpoint" ? $("#newpoint-modal") : null;
    $("#auth-title").textContent = action === "account" ? "登入查看你的回報" : "登入後送出回報";
    $("#auth-description").textContent = action === "account" ? "登入後可查看個人回報歷史，並追蹤新點位成就。" : "登入可送出回報，並查看自己的回報紀錄。";
    setError($("#auth-error"), ""); openModal($("#auth-modal"));
  }
  function buildNewPointPayload() {
    const name = $("#new-name").value.trim(), lat = Number($("#new-lat").value), lng = Number($("#new-lng").value), description = $("#new-description").value.trim(), waste = $$(".new-waste:checked").map(input => input.value);
    if (!name) return { error: "請輸入點位名稱。" };
    if (!$("#new-lat").value || !$("#new-lng").value || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return { error: "請輸入有效的地圖座標。" };
    if (!description) return { error: "請填寫位置描述。" };
    if (!waste.length) return { error: "請至少選擇一種可收受類別。" };
    let openingHours = { state: "unknown", weekly: {} };
    if ($("#new-hours").value === "always") {
      openingHours = { state: "always", weekly: {} };
    } else if ($("#new-hours").value === "known") {
      const start = $("#hours-start").value, end = $("#hours-end").value;
      if (!start || !end || start === end) return { error: "請設定不同的開始與結束時間；結束時間較早時會視為隔日結束。" };
      if (start > end) {
        if (start === "23:59") return { error: "跨午夜時段請將開始時間設在 23:59 前。" };
        const toMidnight = () => [{ start, end: "23:59" }];
        const afterMidnight = () => end === "00:00" ? [] : [{ start: "00:00", end }];
        const withBoth = () => [...afterMidnight(), ...toMidnight()];
        openingHours = { state: "known", weekly: { mon: toMidnight(), tue: withBoth(), wed: withBoth(), thu: withBoth(), fri: withBoth(), sat: afterMidnight(), sun: [] } };
      } else {
        const range = () => [{ start, end }]; openingHours = { state: "known", weekly: { mon: range(), tue: range(), wed: range(), thu: range(), fri: range(), sat: [], sun: [] } };
      }
    }
    return { payload: { reportType: "new_point", targetBinId: null, note: null, newPoint: { name, latitude: lat, longitude: lng, positionAccuracy: $("#new-accuracy").value, locationDescription: description, indoorOutdoor: $("#new-inout").value, accessRequirement: $("#new-access").value, acceptedWasteTypes: waste, capacityClass: $("#new-capacity").value, openingHours } } };
  }
  async function submitStatusReport() {
    const button = $("#report-submit"), binId = button.dataset.binId, type = $("input[name='report-type']:checked").value;
    if (!binById(binId)) { setError($("#report-error"), "找不到要回報的點位，請關閉後重新選擇。"); return; }
    if (!state.currentUser) { requestAuth("status"); return; }
    button.disabled = true; button.innerHTML = "送出中…"; setError($("#report-error"), "");
    try {
      await BinGoRepository.createContribution({ reportType: type, targetBinId: binId, newPoint: null, photoPath: null, note: $("#report-note").value.trim() || null }, state.currentUser);
      closeModal(); openModal($("#success-modal"));
    } catch (error) {
      console.error("Status report submission failed.", error);
      const message = error.code === "permission-denied" ? "Firebase 拒絕這筆回報。請重新登入 Google 後再試；若仍失敗，請聯絡維護者檢查資料庫規則。" : error.message || "回報未能送出，請稍後重試。";
      setError($("#report-error"), message);
    }
    finally { button.disabled = false; button.innerHTML = `<svg viewBox="0 0 24 24"><path d="M22 2 15 22l-4-9-9-4 20-7ZM22 2 11 13"/></svg><span>登入並送出回報</span>`; }
  }
  async function submitNewPoint() {
    const button = $("#newpoint-submit"), form = buildNewPointPayload();
    if (form.error) { setError($("#newpoint-error"), form.error); return; }
    if (!state.currentUser) { requestAuth("newpoint"); return; }
    button.disabled = true; button.textContent = "送出中…"; setError($("#newpoint-error"), "");
    try {
      await BinGoRepository.createContribution(form.payload, state.currentUser);
      closeModal(); openModal($("#success-modal"));
    } catch (error) {
      console.error("New point submission failed.", error);
      const message = error.code === "permission-denied" ? "Firebase 拒絕新增點位。請重新登入 Google 後再試；若仍失敗，請聯絡維護者檢查資料庫規則。" : error.message || "回報未能送出，請稍後重試。";
      setError($("#newpoint-error"), message);
    }
    finally { button.disabled = false; button.innerHTML = `<svg viewBox="0 0 24 24"><path d="M22 2 15 22l-4-9-9-4 20-7ZM22 2 11 13"/></svg>登入並送出回報`; }
  }
  function clearNewPointForm() {
    ["#new-name", "#new-lat", "#new-lng", "#new-description"].forEach(selector => $(selector).value = "");
    $("#new-accuracy").value = "exact"; $("#new-capacity").value = "small_bin"; $("#new-access").value = "none"; $("#new-inout").value = "unknown"; $("#new-hours").value = "unknown"; $("#new-hours-fields").hidden = true;
    $$(".new-waste").forEach(input => input.checked = false); setError($("#newpoint-error"), "");
  }
  function onMapPointChosen(coords) {
    state.pickingNewPoint = false; $("#cancel-pick").hidden = true;
    $("#new-lat").value = Number(coords.lat ?? coords.latitude).toFixed(6); $("#new-lng").value = Number(coords.lng ?? coords.longitude).toFixed(6);
    if (state.map) state.map.getContainer().classList.remove("is-picking");
    openModal($("#newpoint-modal")); showToast("已帶入選取座標，請完成點位資訊。");
  }
  function beginMapPick() {
    closeModal(); state.pickingNewPoint = true; $("#cancel-pick").hidden = false; $("#app-shell")?.classList.add("mobile-map");
    $("#tab-map").classList.add("is-active"); $("#tab-map").setAttribute("aria-selected", "true"); $("#tab-list").classList.remove("is-active"); $("#tab-list").setAttribute("aria-selected", "false");
    state.map?.getContainer().classList.add("is-picking"); showToast("請在地圖上點選新點位位置。");
  }
  function renderLocationFailure(message) { showToast(message); $("#locate-button").disabled = false; }
  function useMyLocation() {
    if (!navigator.geolocation) { renderLocationFailure("此瀏覽器不支援定位，仍可瀏覽校園全部點位。"); return; }
    const button = $("#locate-button"); button.disabled = true; showToast("正在取得您的位置…");
    navigator.geolocation.getCurrentPosition(position => {
      state.userLocation = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      if (state.map) {
        state.map.setView([state.userLocation.latitude, state.userLocation.longitude], 17);
        if (state.userMarker) state.map.removeLayer(state.userMarker);
        state.userMarker = L.marker([state.userLocation.latitude, state.userLocation.longitude], { icon: L.divIcon({ className: "user-location-shell", html: '<span class="user-location-dot"></span>', iconSize: [16, 16] }), interactive: false }).addTo(state.map);
      }
      applyFilters(); button.disabled = false; showToast("已依直線距離重新排序。您的位置只留在此瀏覽器。");
    }, error => {
      const msg = error.code === 1 ? "您未授權定位，仍可瀏覽全校點位。" : "暫時無法取得位置，仍可瀏覽全校點位。";
      renderLocationFailure(msg);
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  }
  function registerEvents() {
    $("#filter-open").addEventListener("click", () => openModal($("#filter-modal")));
    $("#map-filter").addEventListener("click", () => openModal($("#filter-modal")));
    $("#filter-apply").addEventListener("click", () => { applyFilters(); closeModal(); });
    $("#filter-clear").addEventListener("click", () => { clearFilters(); closeModal(); });
    $("#search-input").addEventListener("input", applyFilters);
    $("#locate-button").addEventListener("click", useMyLocation);
    $("#map-reset").addEventListener("click", () => { if (state.map) state.map.setView([24.9685, 121.1935], 16); else renderFallbackMarkers(); });
    $("#tab-map").addEventListener("click", () => { $("#app-shell").classList.add("mobile-map"); $("#tab-map").classList.add("is-active"); $("#tab-list").classList.remove("is-active"); $("#tab-map").setAttribute("aria-selected", "true"); $("#tab-list").setAttribute("aria-selected", "false"); setTimeout(() => state.map?.invalidateSize(), 80); });
    $("#tab-list").addEventListener("click", () => { $("#app-shell").classList.remove("mobile-map"); $("#tab-list").classList.add("is-active"); $("#tab-map").classList.remove("is-active"); $("#tab-list").setAttribute("aria-selected", "true"); $("#tab-map").setAttribute("aria-selected", "false"); });
    $("#map-show-list").addEventListener("click", () => $("#tab-list").click());
    $("#header-report").addEventListener("click", () => openModal($("#contribute-modal")));
    $("#assistant-launcher").addEventListener("click", startAssistant);
    $("#assistant-form").addEventListener("submit", event => { event.preventDefault(); sendAssistantQuestion($("#assistant-input").value); });
    $("#assistant-suggestions").addEventListener("click", event => {
      const button = event.target.closest("[data-question]"); if (button) sendAssistantQuestion(button.dataset.question || "");
    });
    $("#assistant-reset").addEventListener("click", () => {
      state.assistantRequestId++; setAssistantBusy(false); state.assistantStarted = false; $("#assistant-messages").innerHTML = ""; startAssistant();
    });
    $("#assistant-messages").addEventListener("click", event => {
      const button = event.target.closest(".assistant-point-open"); if (!button) return;
      const bin = binById(button.dataset.binId); if (bin) { closeModal(); selectBin(bin.id, true); }
    });
    $("#account-button").addEventListener("click", () => state.currentUser ? openAccountModal() : requestAuth("account"));
    $("#account-history-tab").addEventListener("click", () => switchAccountTab("history"));
    $("#account-achievements-tab").addEventListener("click", () => switchAccountTab("achievements"));
    $("#account-signout").addEventListener("click", async () => {
      const button = $("#account-signout"); button.disabled = true; button.textContent = "登出中…";
      try { await signOutFromApp(); closeModal(); state.accountReports = []; showToast("已安全登出。"); }
      catch (error) { console.error("Sign out failed.", error); setError($("#account-error"), "登出失敗，請稍後再試。"); }
      finally { button.disabled = false; button.textContent = "登出"; }
    });
    $("#start-newpoint").addEventListener("click", () => { clearNewPointForm(); openModal($("#newpoint-modal")); });
    $("#report-existing").addEventListener("click", () => openReportFor(binById($("#report-existing").dataset.binId)));
    $("#report-submit").addEventListener("click", submitStatusReport);
    $("#newpoint-submit").addEventListener("click", submitNewPoint);
    $("#google-signin").addEventListener("click", async () => {
      const button = $("#google-signin"); button.disabled = true; button.innerHTML = "正在連結 Google 帳號…"; setError($("#auth-error"), "");
      try {
        state.currentUser = await signInWithGoogle();
        const action = state.pendingAuthAction; state.pendingAuthAction = null; state.authSource = null;
        closeModal();
        if (action === "status") { openModal($("#report-modal")); await submitStatusReport(); }
        else if (action === "newpoint") { openModal($("#newpoint-modal")); await submitNewPoint(); }
        else if (action === "account") await openAccountModal();
      } catch (error) {
        if (error.code === "auth/popup-closed-by-user" || error.code === "auth/cancelled-popup-request") {
          const source = state.authSource; state.pendingAuthAction = null; state.authSource = null; closeModal(); if (source) openModal(source); showToast("已取消登入。");
        } else {
          const messages = {
            "auth/unauthorized-domain": "此網站尚未加入 Firebase 授權網域。",
            "auth/popup-blocked": "瀏覽器封鎖了登入視窗，請允許此網站開啟彈出視窗。",
            "auth/network-request-failed": "網路連線失敗，請檢查連線後重試。"
          };
          setError($("#auth-error"), messages[error.code] || "Google 登入失敗，請稍後重試。");
        }
      } finally {
        button.disabled = false; button.innerHTML = `<span class="google-letter">G</span>以 Google 帳號繼續`;
      }
    });
    $$("#auth-modal .close-modal").forEach(button => button.addEventListener("click", event => {
      event.stopImmediatePropagation();
      const source = state.authSource; state.pendingAuthAction = null; state.authSource = null; closeModal(); if (source) openModal(source);
    }));
    $("#new-hours").addEventListener("change", () => { $("#new-hours-fields").hidden = $("#new-hours").value !== "known"; });
    $("#pick-on-map").addEventListener("click", beginMapPick);
    $("#cancel-pick").addEventListener("click", () => { state.pickingNewPoint = false; $("#cancel-pick").hidden = true; state.map?.getContainer().classList.remove("is-picking"); openModal($("#newpoint-modal")); });
    $("#navigate-button").addEventListener("click", () => {
      const bin = binById($("#navigate-button").dataset.binId); if (!bin) return;
      const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${bin.latitude},${bin.longitude}`)}&travelmode=walking`;
      window.open(url, "_blank", "noopener,noreferrer");
    });
    $("#modal-backdrop").addEventListener("click", () => {
      if (state.modal === $("#auth-modal") && state.authSource) $("#auth-modal .close-modal").click(); else closeModal();
    });
    $$(".close-modal").forEach(button => button.addEventListener("click", closeModal));
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") { if (state.modal === $("#auth-modal") && state.authSource) $("#auth-modal .close-modal").click(); else if (state.modal) closeModal(); else if (state.pickingNewPoint) $("#cancel-pick").click(); }
      if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) { event.preventDefault(); $("#search-input").focus(); }
    });
  }
  async function loadBins() {
    $("#result-count").textContent = "載入中…";
    try { state.bins = await BinGoRepository.listActiveBins(); state.binsLoaded = true; state.binsLoadError = false; updateAssistantPointCount(); applyFilters(); }
    catch (error) {
      console.error(error); state.binsLoaded = true; state.binsLoadError = true; updateAssistantPointCount(); $("#result-count").textContent = "資料載入失敗";
      $("#bin-list").innerHTML = `<div class="list-error">點位資料暫時無法載入。請稍後<a href="#" id="retry-load">重試</a>。</div>`;
      $("#retry-load").addEventListener("click", async event => { event.preventDefault(); await loadBins(); });
    }
  }
  async function initialize() {
    registerEvents();
    observeAuth(user => {
      state.currentUser = user;
      updateAccountButton(user);
      if (!user && state.modal === $("#account-modal")) closeModal();
    });
    initializeMap(); await loadBins();
  }
  initialize();
})();
