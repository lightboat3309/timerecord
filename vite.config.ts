import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig(({ mode }) => {
  const isSingleFile = mode === 'singlefile'
  return {
    base: './',
    plugins: isSingleFile
      ? [react(), tailwindcss(), viteSingleFile()]
      : [react(), tailwindcss()],
    build: {
      modulePreload: isSingleFile ? false : undefined,
    },
    test: {
      environment: 'node',
    },
  }
})
