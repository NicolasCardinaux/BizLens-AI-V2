/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // Simula un navegador real (DOM APIs disponibles)
    environment: 'jsdom',
    // Importa los matchers de @testing-library/jest-dom globalmente
    setupFiles: ['./src/test/setup.ts'],
    // Permite usar describe/it/expect sin importarlos
    globals: true,
    // Timeout por test
    testTimeout: 10000,
    // Excluir node_modules
    exclude: ['node_modules', 'dist'],
  },
})
