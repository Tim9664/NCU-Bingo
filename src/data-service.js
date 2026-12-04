/* Data adapter boundary. Replace MockBinGoRepository with FirebaseBinGoRepository later. */
(function () {
  const STORAGE_KEY = "ncubingo.demo.v1";
  const wait = (ms = 160) => new Promise(resolve => setTimeout(resolve, ms));
  function readStore() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch { return {}; }
  }
  function writeStore(value) { localStorage.setItem(STORAGE_KEY, JSON.stringify(value)); }
  class MockBinGoRepository {
    async listActiveBins() {
      await wait(420);
      const store = readStore();
      const removed = new Set(store.approvedRemovals || []);
      const additions = store.approvedBins || [];
      return [...window.BinGoSeed, ...additions].filter(bin => bin.status === "active" && !removed.has(bin.id)).map(bin => ({ ...bin }));
    }
    async createContribution(data, user) {
      await wait(380);
      if (!user?.uid) throw new Error("請先使用 Google 帳號登入後再送出回報。");
      const store = readStore();
      const record = { ...data, id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, moderationStatus: "pending", submittedByUid: user.uid, submittedAt: new Date().toISOString(), reviewedAt: null, reviewNote: null };
      store.contributions = [...(store.contributions || []), record];
      writeStore(store);
      return record;
    }
    async listPendingForDemoReview() { const store = readStore(); return store.contributions || []; }
    async clearDemoData() { localStorage.removeItem(STORAGE_KEY); }
  }
  window.BinGoRepository = new MockBinGoRepository();
})();
