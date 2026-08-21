import { defineConfig } from 'tsdown'

export default defineConfig([
  // Host entry
  {
    entry: ['src/index.ts'],
    outDir: 'lib',
    format: 'esm',
    dts: true,
    sourcemap: true,
    clean: true,
  },
  // Client entry
  {
    entry: ['src/client/index.ts'],
    outDir: 'lib',
    format: 'esm',
    dts: false,
    sourcemap: true,
    outExtension: () => ({ js: '.js' }),
    platform: 'browser',
    external: [
      'react',
      'react-dom',
      '@deepseek-ai/*',
    ],
  },
])
