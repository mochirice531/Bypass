import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/noto-sans-tc';
import '@fontsource-variable/noto-sans-jp';
import './styles.css';
import { App } from './App.tsx';

/** 大阪環狀線的試作頁，網址加 ?ring 才載入 */
const Ring = lazy(() => import('./RingLab.tsx')), ring = new URLSearchParams(location.search).has('ring');
createRoot(document.getElementById('root')!).render(<StrictMode>{ring ? <Suspense><Ring /></Suspense> : <App />}</StrictMode>);
