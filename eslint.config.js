import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      // MV3 扩展产物（D-77，gitignored）：build:extension 输出，eslint 不得扫描
      '**/dist-extension/**',
      '**/coverage/**',
      '**/node_modules/**',
      // Playwright 产物（gitignored）：失败的 e2e 会留下 trace 资源，eslint 不得扫描
      '**/playwright-report/**',
      '**/test-results/**',
      'pnpm-lock.yaml',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [...tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['**/*.config.{js,ts}', '**/eslint.config.js'],
    rules: {
      '@typescript-eslint/no-unsafe-call': 'off',
    },
  },
);
