import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { persist } from './db';
import { init } from './store';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

init().then(persist).catch((e) => {
  console.error(e);
  document.body.textContent = 'Could not open local storage. Private browsing can block it.';
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.error));
}
