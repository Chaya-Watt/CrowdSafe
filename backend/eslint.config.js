// ESLint flat config (ESLint 9+)
// - กฎพื้นฐานของ JS + กฎของ TypeScript ที่ใช้ข้อมูล type (type-checked)
// - eslint-config-prettier ปิดกฎเรื่อง format ทั้งหมด ให้ Prettier จัดการแทน (ไม่ตีกัน)
import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig(
  globalIgnores(['dist', 'src/generated', 'eslint.config.js']),

  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        // ให้ ESLint อ่าน tsconfig เพื่อรู้ type (จำเป็นกับกฎ type-checked)
        // ไฟล์นอก src/ (ไม่อยู่ใน tsconfig) ให้ใช้ tsconfig ค่าเริ่มต้นแทน
        projectService: { allowDefaultProject: ['prisma.config.ts', 'vitest.config.ts'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // ลืม await / ไม่ได้จัดการ Promise → error หลุดเงียบๆ (เจอบ่อยกับ Prisma)
      '@typescript-eslint/no-floating-promises': 'error',
      // ส่ง async function ไปในที่ที่ไม่ได้รอ Promise
      '@typescript-eslint/no-misused-promises': 'error',
      // ตัวแปรที่ไม่ได้ใช้: ยกเว้นชื่อขึ้นต้นด้วย _ (เช่น _req, _next)
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // บังคับ import type แยก (เข้ากับ verbatimModuleSyntax)
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },

  prettier,
)
