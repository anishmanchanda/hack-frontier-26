import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
// Relative base, so the built folder works on GitHub Pages under any path.
export default defineConfig({ base: './', plugins: [react()], worker: { format: 'es' }, test: { include: ['tests/*.test.{ts,tsx}'] } })
