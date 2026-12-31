self.addEventListener('push', (event) => {
  const { title, text, path } = event.data.json();
  const options = { body: text, tag: path, renotify: true, data: { path }, icon: '/icon.png', badge: '/badge.png' };
  event.waitUntil(self.registration.showNotification(title, options));
});

async function open(path) {
  const { href } = new URL(path, self.location.origin);
  const windows = await self.clients.matchAll({ type: 'window' });
  const there = windows.find((each) => each.url === href);
  return there ? await there.focus() : await self.clients.openWindow(href);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(open(event.notification.data.path));
});
