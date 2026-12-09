import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Le site est publié sur GitHub Pages à l'adresse https://celia121206.github.io/web-doc-soutenance-t1/
  base: '/web-doc-soutenance-t1/',
})
