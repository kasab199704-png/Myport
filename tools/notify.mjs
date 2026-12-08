/* ผู้ส่งแจ้งเตือนรายวันของ Myport (รันใน GitHub Actions: .github/workflows/notify.yml)
   อ่านการตั้งค่า notify.json จาก repo ข้อมูลส่วนตัว (MYPORT_DATA_TOKEN) + market.json ของ repo นี้ แล้วส่ง Web Push (VAPID_PRIVATE_KEY)
   ไม่มีความลับในไฟล์นี้ · ส่งวันละไม่เกิน 1 ข้อความ เฉพาะวันที่มีเรื่อง */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const VAPID_PUB = "BO-uiZ6xHuGw0Z_z-03Mp8Ah2gnbRpz2t9RHfOI7eEh8IGnhGm7O7CooKc_UVgd3UpzEnBFJvs0ZgJaTU340h18";
const ZE = { GREEN: "🟢", RED: "🔴", YELLOW: "🟡", BLUE: "🔵", ORANGE: "🟠", PURPLE: "🟣" };
const fmt = n => Math.round(n).toLocaleString("en-US");
const TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/* วันที่ตามเวลาไทย */
export function bkkDate(ms = Date.now()) { return new Date(ms + 7 * 36e5).toISOString().slice(0, 10); }

/* สร้างข้อความของวันนี้จากการตั้งค่า + ข้อมูลตลาด (ฟังก์ชันล้วน ทดสอบได้) */
export function buildMessage(cfg, mk, today) {
  const p = cfg.prefs || {}, on = k => p[k] !== false, lines = [];
  const [y, m, d] = today.split("-").map(Number);
  const mdate = (mk && mk.updated || "").slice(0, 10), watch = new Set(cfg.watch || []);
  if (on("sig") && mk && mk.board && mdate === today) {
    const ev = (mk.board.events || []).filter(e => e.d === today && e.k !== "news" &&
      ((e.a && watch.has(e.a)) || e.k === "rule" || (e.k === "basket" && cfg.basket)));
    ev.slice(0, 3).forEach(e => lines.push({ pr: 1, t: `${e.t}${e.from && e.to ? ` ${ZE[e.from] || ""}→${ZE[e.to] || ""}` : ""}` }));
    if (ev.length > 3) lines.push({ pr: 1, t: `และอีก ${ev.length - 3} สัญญาณ` });
  }
  const pd = Math.min(28, Math.max(1, +cfg.payday || 25));
  if (on("pay") && d === pd) lines.push({ pr: 2, t: "เงินเดือนเข้าวันนี้ · ออมก่อนใช้ แล้วค่อย DCA" });
  if (on("rev") && d === 1) lines.push({ pr: 3, t: `สรุปเดือน ${TH_MON[(m + 10) % 12]} พร้อมแล้ว · ดู 1 เรื่องที่ควรปรับ` });
  if (on("tax") && m === 12 && [1, 15, 22].includes(d) && cfg.tax && cfg.tax.y === y && cfg.tax.save >= 300)
    lines.push({ pr: 2, t: `ภาษีปี ${y + 543}: ลดหย่อนเพิ่ม ฿${fmt(cfg.tax.step)} แรก ภาษีลด ~฿${fmt(cfg.tax.save)} · บลจ. ปิดรับปลาย ธ.ค.` });
  if (on("cal") && mk && mk.board) {
    const tm = new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10);
    (mk.board.upcoming || []).filter(u => u.d === tm).slice(0, 2).forEach(u => lines.push({ pr: 4, t: `พรุ่งนี้: ${u.t} · ตลาดอาจแกว่งแรง` }));
  }
  if (!lines.length) return null;
  lines.sort((a, b) => a.pr - b.pr);
  const sig = lines.filter(l => l.pr === 1).length;
  const title = sig ? `สัญญาณเปลี่ยน ${sig} เรื่อง` : lines[0].t.split(" · ")[0];
  const body = lines.map(l => l.t).join("\n");
  return { title, body, tag: "myport-" + today, url: "./?from=push" };
}

async function main() {
  const token = process.env.MYPORT_DATA_TOKEN, priv = process.env.VAPID_PRIVATE_KEY, test = process.env.NOTIFY_TEST === "true";
  const owner = (process.env.GITHUB_REPOSITORY || "/").split("/")[0], repo = process.env.MYPORT_DATA_REPO || `${owner}/myport-data`;
  if (!token || !priv) { console.log("ยังไม่ได้ตั้ง secret MYPORT_DATA_TOKEN / VAPID_PRIVATE_KEY · ข้ามการส่ง"); return; }
  const r = await fetch(`https://api.github.com/repos/${repo}/contents/notify.json`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.raw+json" } });
  if (r.status === 404) { console.log("ยังไม่มี notify.json (ยังไม่ได้เปิดการแจ้งเตือนในแอป)"); return; }
  if (!r.ok) throw new Error(`อ่าน notify.json ไม่ได้: HTTP ${r.status} (ตรวจ MYPORT_DATA_TOKEN)`);
  const cfg = await r.json();
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  let mk = null; try { mk = JSON.parse(fs.readFileSync(path.join(root, "market.json"), "utf8")); } catch (_) {}
  const today = bkkDate(), msg = test ? { title: "ทดสอบการแจ้งเตือน", body: "ระบบส่งแจ้งเตือนจาก GitHub ทำงานแล้ว ✓", tag: "myport-test", url: "./" } : buildMessage(cfg, mk, today);
  if (!msg) { console.log(`${today}: ไม่มีเรื่องต้องแจ้ง`); return; }
  const { default: webpush } = await import("web-push");
  webpush.setVapidDetails(`https://${owner}.github.io/Myport/`, VAPID_PUB, priv);
  let sent = 0;
  for (const s of cfg.subs || []) {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(msg), { TTL: 6 * 3600, urgency: "normal" }); sent++; }
    catch (e) { console.log(`ส่งไม่สำเร็จ (${s.ua || "?"}): HTTP ${e.statusCode || "?"}${e.statusCode === 410 || e.statusCode === 404 ? " · เครื่องนี้ยกเลิกการรับแล้ว เปิดใหม่ในแอป" : ""}`); }
  }
  console.log(`${today}: ส่ง "${msg.title}" ถึง ${sent}/${(cfg.subs || []).length} เครื่อง`);
  if ((cfg.subs || []).length && !sent) process.exitCode = 1;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(e => { console.error(e.message); process.exit(1); });
