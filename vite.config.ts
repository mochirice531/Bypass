import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base 用相對路徑，方便放到任何靜態網站空間
export default defineConfig({ base: './', plugins: [react()], worker: { format: 'es' } });
