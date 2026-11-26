/** @type {import('next').NextConfig} */
const nextConfig = {
  // Build output folder. Normally ".next". Set NEXT_DIST_DIR to build somewhere else, for example to
  // check a production build without overwriting the files of a `npm run dev` that is already running.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The payroll engine is plain TypeScript source inside the workspace.
  transpilePackages: ['@tristan/payroll-engine'],
  // react-pdf runs on the server only and is left out of the bundle.
  serverExternalPackages: ['@react-pdf/renderer'],
  // Departments and pay grades are edited in Lists & Codes since 26 Nov 2026. Old links and bookmarks still work.
  async redirects() {
    return [
      { source: '/grades', destination: '/lists/pay-grades', permanent: false },
      { source: '/grades/new', destination: '/lists/pay-grades', permanent: false },
      { source: '/grades/:id/edit', destination: '/lists/pay-grades/:id', permanent: false },
      { source: '/departments/new', destination: '/lists/departments', permanent: false },
      { source: '/departments/:id/edit', destination: '/lists/departments/:id', permanent: false },
    ];
  },
  // pdfkit (inside react-pdf) loads its built-in font files (Helvetica.cjs and friends) with a dynamic require, which
  // Next's file tracing cannot see. Without this, Vercel's PDF route fails with "Cannot find module .../Helvetica.cjs".
  // The payslip pages render PDFs too (Save in system and Send email are server actions on them).
  outputFileTracingIncludes: {
    '/api/payslips/[lineId]/pdf': ['../../node_modules/pdfkit/js/**/*'],
    '/payroll/[id]': ['../../node_modules/pdfkit/js/**/*'],
    '/payroll/[id]/[lineId]': ['../../node_modules/pdfkit/js/**/*'],
  },
};
export default nextConfig;
