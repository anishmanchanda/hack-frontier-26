import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
// Relative base, so the built folder works on GitHub Pages under any path.
export default defineConfig({ base: './', resolve: { preserveSymlinks: true }, plugins: [react()], worker: { format: 'es' }, test: { testTimeout: 60000, include: ['tests/*.test.{ts,tsx}'] } })
