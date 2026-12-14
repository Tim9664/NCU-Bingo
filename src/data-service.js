import { addDoc, collection, doc, getDocs, query, serverTimestamp, setDoc, where } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { ref as storageRef, uploadBytes } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js";
import { authReady, db, storage } from "./firebase.js?v=3";

const PHOTO_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"]
]);
const MAX_PHOTO_SIZE = 5 * 1024 * 1024;

function asIso(value, dateOnly = false) {
  if (!value) return null;
  const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (!dateOnly) return date.toISOString();
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  return `${parts.find(part => part.type === "year").value}-${parts.find(part => part.type === "month").value}-${parts.find(part => part.type === "day").value}`;
}

function validatePhotoFile(file) {
  if (!file || !PHOTO_TYPES.has(file.type)) {
    throw new Error("請選擇 JPEG、PNG 或 WebP 格式的現場照片。");
  }
  if (file.size <= 0 || file.size > MAX_PHOTO_SIZE) {
    throw new Error("照片需大於 0 且不得超過 5 MB。");
  }
}

function photoUploadError(error) {
  const messages = {
    "storage/bucket-not-found": "Firebase Storage 尚未建立儲存空間。請先在 Firebase Console 啟用 Storage。",
    "storage/project-not-found": "找不到 Firebase Storage 專案，請確認 Firebase 設定與儲存空間。",
    "storage/unauthorized": "照片上傳權限不足，請確認已部署 Storage 安全規則。",
    "storage/unauthenticated": "登入狀態已失效，請重新登入後再上傳。",
    "storage/quota-exceeded": "Firebase Storage 配額已用完，請稍後再試。",
    "storage/retry-limit-exceeded": "照片上傳逾時，請檢查網路後重試。"
  };
  return new Error(messages[error?.code] || "照片上傳失敗，請確認 Firebase Storage 已啟用及安全規則已部署。");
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

  async createContribution(data, user) {
    await authReady;
    if (!user?.uid) throw new Error("請先使用 Google 帳號登入後再送出回報。");

    const contributionRef = doc(collection(db, "contributions"));
    let photoPath = null;
    if (data.reportType === "new_point") {
      validatePhotoFile(data.photoFile);
      const extension = PHOTO_TYPES.get(data.photoFile.type);
      photoPath = `contributions/${user.uid}/${contributionRef.id}.${extension}`;
      try {
        await uploadBytes(storageRef(storage, photoPath), data.photoFile, { contentType: data.photoFile.type });
      } catch (error) {
        throw photoUploadError(error);
      }
    }

    const contribution = {
      reportType: data.reportType,
      targetBinId: data.targetBinId ?? null,
      newPoint: data.newPoint ?? null,
      photoPath,
      note: data.note || null,
      moderationStatus: "pending",
      submittedByUid: user.uid,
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
