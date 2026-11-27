import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages servíruje z /<repozitář>/, workflow nastaví BASE_PATH.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
});
