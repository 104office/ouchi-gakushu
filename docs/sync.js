// ログインと、進み具合の保存・読み込み
import * as F from "./vendor/firebase.js";
import cfg from "./config.js";
export {F};
export let db = null;
let auth = null;
if (cfg) {
  const app = F.initializeApp(cfg);
  auth = F.getAuth(app);
  db = F.initializeFirestore(app, cfg.emulator ? {} : {localCache: F.persistentLocalCache({tabManager: F.persistentMultipleTabManager()})});
  if (cfg.emulator) {
    F.connectAuthEmulator(auth, "http://127.0.0.1:9099", {disableWarnings: true});
    F.connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
}
const box = document.getElementById("acct");
const line = document.createElement("span"), btn = document.createElement("button");
line.setAttribute("role", "status");
btn.type = "button";
box?.append(line, btn);
export const say = t => { line.textContent = t; };
const inApp = /\bLine\/|Instagram|FBAN|FBAV/i.test(navigator.userAgent);
const reasons = {
  "auth/popup-blocked": "ログイン画面が開けませんでした。もう一度押してください",
  "auth/popup-closed-by-user": "ログインを中止しました",
  "auth/cancelled-popup-request": "ログインを中止しました",
  "auth/unauthorized-domain": "このサイトのアドレスが、Firebaseの承認済みドメインに入っていません",
  "auth/operation-not-allowed": "FirebaseでGoogleログインが有効になっていません",
  "auth/network-request-failed": "通信できませんでした。電波を確認してください"
};
// onUser(user|null) はログイン状態が変わるたびに呼ばれる
export function start(onUser, loginText = "ログインすると、記録が残ります") {
  if (!cfg) { say("記録機能は準備中です（この端末には残ります）"); btn.hidden = true; return; }
  let user = null;
  btn.onclick = async () => {
    if (user) return F.signOut(auth);
    if (inApp) return say("右下や右上のメニューから、SafariかChromeで開き直してください");
    try { await F.signInWithPopup(auth, new F.GoogleAuthProvider()); }
    catch (e) { say(reasons[e.code] || "ログインできませんでした（" + (e.code || "不明") + "）"); }
  };
  F.onAuthStateChanged(auth, u => {
    user = u;
    btn.textContent = u ? "ログアウト" : "Googleでログイン";
    say(u ? "ログイン中" : loginText);
    onUser(u);
  });
}
// 新しい方を選ぶ: 周回数 → 終了済み → 更新時刻
export const newer = (a, b) => {
  if (!a?.u) return b; if (!b?.u) return a;
  const k = s => [s.r || 0, s.done ? 1 : 0, s.u], x = k(a), y = k(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? a : b;
  return a;
};
// 講義ページ用。page = {id, get(), put(lessons)}
export function track(page) {
  let on = false;
  const ref = () => F.doc(db, "progress", page.id);
  const denied = e => say(e?.code === "permission-denied" ? "このアカウントでは記録されません（練習用）" : "記録できませんでした。通信を確認してください");
  const send = (l, s, finished) => {
    if (!on) return;
    say("記録しています");
    F.setDoc(ref(), {lessons: {[l]: s}, at: F.serverTimestamp()}, {merge: true}).then(() => say("記録しました"), denied);
    if (finished) F.addDoc(F.collection(db, "log"), {page: page.id, lesson: l, at: F.serverTimestamp()}).catch(denied);
  };
  addEventListener("progress", e => send(e.detail.l, structuredClone(e.detail.s), e.detail.finished));
  start(async u => {
    on = false;
    if (!u) return;
    try {
      const snap = await F.getDoc(ref()), far = snap.data()?.lessons || {}, near = page.get(), out = {};
      for (const l of new Set([...Object.keys(far), ...Object.keys(near)])) out[l] = newer(far[l], near[l]) || near[l];
      page.put(out);
      on = true;
      say("記録されます");
      for (const l in out) if (out[l].u && out[l] !== far[l]) send(l, structuredClone(out[l]), out[l].done && !far[l]?.done);
    } catch (e) { denied(e); }
  });
}
