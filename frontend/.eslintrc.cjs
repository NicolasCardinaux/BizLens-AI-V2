module.exports = {
  root: true,
  env: { browser: true, es2020: true },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react-hooks/recommended',
  ],
  ignorePatterns: ['dist', '.eslintrc.cjs', 'tailwind.config.js', 'postcss.config.js'],
  parser: '@typescript-eslint/parser',
  plugins: ['react-refresh'],
  rules: {
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],

    // ── Reglas desactivadas por compatibilidad con el codebase existente ─────
    '@typescript-eslint/no-empty-function': 'off',       // funciones vacías son válidas como placeholders
    '@typescript-eslint/no-explicit-any': 'off',         // 'any' usado intencionalmente en partes del código
    '@typescript-eslint/no-inferrable-types': 'off',     // anotaciones redundantes permitidas para claridad
    '@typescript-eslint/no-unused-vars': 'warn',         // warn en vez de error para variables no usadas
    '@typescript-eslint/ban-ts-comment': 'off',          // @ts-ignore permitido
    '@typescript-eslint/no-non-null-assertion': 'off',   // ! operator permitido
    'no-empty': 'off',                                   // bloques catch vacíos permitidos
    'no-undef': 'off',                                   // TypeScript ya lo verifica
    'react-hooks/exhaustive-deps': 'warn',               // warn en vez de error para deps de hooks
  },
  overrides: [
    {
      // Archivos de config de Node.js — habilitar CommonJS require()
      files: ['*.config.js', '*.config.cjs', 'vite.config.*'],
      env: { node: true },
      rules: {
        'no-undef': 'off',
      },
    },
  ],
}
