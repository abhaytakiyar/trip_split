import { registerSW } from 'virtual:pwa-register';

let available = false;
let update;
const listeners = new Set();
let updateInterval = null;
let visibilityHandler = null;
let registeredRegistration = null;

export const isUpdateAvailable = () => available;
export function subscribeToUpdates(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function registerUpdates() {
  if (updateInterval) clearInterval(updateInterval);
  if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler);
  updateInterval = null;
  visibilityHandler = null;
  registeredRegistration = null;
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
      registeredRegistration = registration;
      const check = () => registration.update().catch((error) => console.error('Could not check for app updates:', error));
      updateInterval = setInterval(check, 30 * 60 * 1000);
      visibilityHandler = () => {
        if (document.visibilityState === 'visible') check();
      };
      document.addEventListener('visibilitychange', visibilityHandler);
    }
  });
}

export async function applyUpdate() {
  if (!available || !update) throw new Error('No update is ready.');
  await update(true);
}
