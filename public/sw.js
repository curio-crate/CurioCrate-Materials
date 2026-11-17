// Curiocrate Studio service worker (scope /admin/): shows browser push notifications and opens the right page when
// one is clicked. It caches nothing.
self.addEventListener("push", (event) => {
  let data = { title: "Curiocrate Studio", body: "", link: "/admin/activity", tag: undefined };
  try {
    data = { ...data, ...event.data.json() };
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      tag: data.tag,
      icon: "/brand/cclogosmall.png",
      badge: "/brand/cclogosmall.png",
      data: { link: typeof data.link === "string" && data.link.startsWith("/admin") ? data.link : "/admin/activity" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = event.notification.data?.link || "/admin/activity";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => {
      for (const t of tabs) {
        if (new URL(t.url).pathname.startsWith("/admin")) {
          t.navigate(link);
          return t.focus();
        }
      }
      return self.clients.openWindow(link);
    }),
  );
});
