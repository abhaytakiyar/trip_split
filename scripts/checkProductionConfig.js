import { loadEnv } from 'vite';

const required = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID'
];
const env = loadEnv('production', process.cwd(), 'VITE_FIREBASE_');
const missing = required.filter((key) => !env[key]?.trim());

if (missing.length) {
  console.error(`Cannot deploy without Firebase configuration: ${missing.join(', ')}`);
  console.error('Configure the production environment before running npm run deploy.');
  process.exitCode = 1;
}
