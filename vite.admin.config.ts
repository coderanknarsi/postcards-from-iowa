import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const POSTCARD_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

/**
 * Serves & copies `public/postcards/*.{jpg,png,webp}` into `dist-admin/postcards/` so the
 * private Operations Console's Level Art Audit tab displays every campaign photo without
 * duplicating image binaries in git.
 */
function copyCampaignPostcardsPlugin(): Plugin {
  const srcDir = path.resolve(__dirname, 'public/postcards');
  const outDir = path.resolve(__dirname, 'dist-admin/postcards');
  return {
    name: 'copy-campaign-postcards',
    configureServer(server) {
      server.middlewares.use('/postcards/', (req, res, next) => {
        const clean = path.basename((req.url ?? '').split('?')[0]);
        const ext = path.extname(clean).toLowerCase();
        if (!clean || !POSTCARD_MIME[ext]) {
          next();
          return;
        }
        const filePath = path.join(srcDir, clean);
        if (!fs.existsSync(filePath)) {
          next();
          return;
        }
        res.setHeader('Content-Type', POSTCARD_MIME[ext]);
        fs.createReadStream(filePath).pipe(res);
      });
    },
    closeBundle() {
      if (!fs.existsSync(srcDir)) return;
      fs.mkdirSync(outDir, { recursive: true });
      for (const file of fs.readdirSync(srcDir)) {
        const ext = path.extname(file).toLowerCase();
        if (!POSTCARD_MIME[ext]) continue;
        fs.copyFileSync(path.join(srcDir, file), path.join(outDir, file));
      }
    },
  };
}

/**
 * Serves & copies `reports/level-audit.json` into `dist-admin/reports/level-audit.json` so the
 * private Operations Console's Level Quality & Health tab displays static `levels:verify` output
 * without rebuilding behavioral analytics charts or bundling report JSON into the player app.
 */
function copyLevelAuditReportPlugin(): Plugin {
  const reportFile = path.resolve(__dirname, 'reports/level-audit.json');
  const outDir = path.resolve(__dirname, 'dist-admin/reports');
  const serveReport = (req: { url?: string }, res: { setHeader: (k: string, v: string) => void; statusCode: number; end: (s?: string) => void }, next: () => void) => {
    const cleanUrl = (req.url ?? '').split('?')[0];
    if (cleanUrl !== '/reports/level-audit.json') {
      next();
      return;
    }
    if (!fs.existsSync(reportFile)) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'level-audit.json not generated yet. Run npm run levels:verify.' }));
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    fs.createReadStream(reportFile).pipe(res as unknown as NodeJS.WritableStream);
  };
  return {
    name: 'copy-level-audit-report',
    configureServer(server) {
      server.middlewares.use(serveReport);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveReport);
    },
    closeBundle() {
      if (!fs.existsSync(reportFile)) return;
      fs.mkdirSync(outDir, { recursive: true });
      fs.copyFileSync(reportFile, path.join(outDir, 'level-audit.json'));
    },
  };
}

/**
 * Maps clean `/partners` URLs to `/partners.html` during `dev:admin` and `preview:admin`, matching `vercel.json`.
 */
function partnersRouteRewritePlugin(): Plugin {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    if (
      req.url === '/partners/contact' ||
      req.url === '/partners/contact/' ||
      req.url?.startsWith('/partners/contact?')
    ) {
      req.url = req.url.replace(/^\/partners\/contact\/?/, '/partners-contact.html');
    } else if (req.url === '/partners' || req.url === '/partners/' || req.url?.startsWith('/partners?')) {
      req.url = req.url.replace(/^\/partners\/?/, '/partners.html');
    } else if (req.url === '/play' || req.url === '/play/' || req.url?.startsWith('/play?')) {
      req.url = req.url.replace(/^\/play\/?/, '/play/index.html');
    }
    next();
  };
  return {
    name: 'partners-route-rewrite',
    configureServer(server) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite);
    },
  };
}

export default defineConfig({
  root: 'admin',
  envDir: '..',
  publicDir: 'public',
  plugins: [react(), copyCampaignPostcardsPlugin(), copyLevelAuditReportPlugin(), partnersRouteRewritePlugin()],
  server: {
    port: 5174,
    strictPort: false,
    fs: {
      allow: ['..'],
    },
  },
  preview: {
    port: 4174,
    strictPort: false,
  },
  build: {
    outDir: '../dist-admin',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: 'admin/index.html',
        partners: 'admin/partners.html',
        partnersContact: 'admin/partners-contact.html',
        ops: 'admin/ops.html',
      },
    },
  },
});
