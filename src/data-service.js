import { addDoc, collection, doc, getDocs, query, serverTimestamp, setDoc, where } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { auth, authReady, db } from "./firebase.js?v=5";

function asIso(value, dateOnly = false) {
  if (!value) return null;
  const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (!dateOnly) return date.toISOString();
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  return `${parts.find(part => part.type === "year").value}-${parts.find(part => part.type === "month").value}-${parts.find(part => part.type === "day").value}`;
}

class FirebaseBinGoRepository {
  async listActiveBins() {
    const activeBins = query(collection(db, "bins"), where("status", "==", "active"));
    const snapshot = await getDocs(activeBins);
    return snapshot.docs.map(document => {
      const data = document.data();
      return {
        ...data,
        id: document.id,
        lastVerifiedAt: asIso(data.lastVerifiedAt, true),
        fullUntil: asIso(data.fullUntil)
      };
    });
  }

  async listUserContributions(user) {
    await authReady;
    const authenticatedUser = auth.currentUser;
    if (!authenticatedUser?.uid || authenticatedUser.uid !== user?.uid) {
      throw new Error("登入狀態已失效，請重新登入後查看回報紀錄。");
    }
    const ownReports = query(collection(db, "contributions"), where("submittedByUid", "==", authenticatedUser.uid));
    const snapshot = await getDocs(ownReports);
    return snapshot.docs.map(document => {
      const data = document.data();
      return { ...data, id: document.id, submittedAt: asIso(data.submittedAt) };
    }).sort((left, right) => (Date.parse(right.submittedAt || "") || 0) - (Date.parse(left.submittedAt || "") || 0));
  }

  async createContribution(data, user) {
    await authReady;
    const authenticatedUser = auth.currentUser;
    if (!authenticatedUser?.uid) throw new Error("登入狀態已失效，請重新使用 Google 帳號登入後再送出回報。");
    if (user?.uid !== authenticatedUser.uid) throw new Error("登入狀態不同步，請重新整理頁面後再送出回報。");
    await authenticatedUser.getIdToken(true);

    const contributionRef = doc(collection(db, "contributions"));

    const contribution = {
      reportType: data.reportType,
      targetBinId: data.targetBinId ?? null,
      newPoint: data.newPoint ?? null,
      photoPath: null,
      note: data.note || null,
      moderationStatus: "pending",
      submittedByUid: authenticatedUser.uid,
      submittedAt: serverTimestamp(),
      reviewedAt: null,
      reviewNote: null
    };

    if (data.reportType === "new_point") {
      await setDoc(contributionRef, contribution);
      return { ...contribution, id: contributionRef.id };
    }
    const reference = await addDoc(collection(db, "contributions"), contribution);
    return { ...contribution, id: reference.id };
  }
}

export const BinGoRepository = new FirebaseBinGoRepository();
