/* Service worker ของ Myport: ใช้สำหรับการแจ้งเตือนเท่านั้น (ไม่แคชไฟล์ แอปจึงอัปเดตตามปกติ) */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "พอร์ตของฉัน", {
    body: d.body || "", icon: "icon-192.png", badge: "icon-192.png", tag: d.tag || "myport", renotify: true,
    data: { url: d.url || "./?from=push" }
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if (c.url.startsWith(self.registration.scope)) { c.focus(); return c.navigate ? c.navigate(url).catch(() => {}) : null; } }
    return self.clients.openWindow(url);
  }));
});
