import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/national-park';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/spline-sans-mono';
import './i18n';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  });
}
