import { registerSW } from 'virtual:pwa-register';

let available = false;
let update;
const listeners = new Set();

export const isUpdateAvailable = () => available;
export function subscribeToUpdates(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function registerUpdates() {
  update = registerSW({
    immediate: true,
    onNeedRefresh() {
      available = true;
      listeners.forEach((listener) => listener());
    },
    onRegisterError(error) {
      console.error('Could not register the app update service:', error);
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => registration.update().catch((error) => console.error('Could not check for app updates:', error));
      setInterval(check, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    }
  });
}

export async function applyUpdate() {
  if (!available || !update) throw new Error('No update is ready.');
  await update(true);
}
