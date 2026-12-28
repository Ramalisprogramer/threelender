import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'threelender-mcp-bridge',
        apply: 'serve',
        configureServer(server) {
          type PendingCmd = {id: string; action: string; params: Record<string, unknown>};
          const queue: PendingCmd[] = [];
          const waiters = new Map<
            string,
            {resolve: (val: unknown) => void; timer: ReturnType<typeof setTimeout>}
          >();
          let seq = 1;

          const readJsonBody = (req: NodeJS.ReadableStream): Promise<Record<string, unknown>> =>
            new Promise((resolve, reject) => {
              const chunks: Buffer[] = [];
              req.on('data', (chunk: Buffer) => chunks.push(chunk));
              req.on('end', () => {
                try {
                  const text = Buffer.concat(chunks).toString('utf8');
                  resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
                } catch (err) {
                  reject(err);
                }
              });
              req.on('error', reject);
            });

          server.middlewares.use('/api/mcp/poll', (req, res) => {
            if (req.method !== 'GET') {
              res.statusCode = 405;
              res.end('Method Not Allowed');
              return;
            }
            const commands = queue.splice(0, queue.length);
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({commands}));
          });

          server.middlewares.use('/api/mcp/result', async (req, res) => {
            if (req.method !== 'POST') {
              res.statusCode = 405;
              res.end('Method Not Allowed');
              return;
            }
            try {
              const body = await readJsonBody(req);
              const id = String(body.id || '');
              const waiter = waiters.get(id);
              if (waiter) {
                clearTimeout(waiter.timer);
                waiters.delete(id);
                waiter.resolve(body.result);
              }
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ok: true}));
            } catch {
              res.statusCode = 400;
              res.end(JSON.stringify({ok: false, error: 'Invalid JSON'}));
            }
          });

          server.middlewares.use('/api/mcp/command', async (req, res) => {
            if (req.method !== 'POST') {
              res.statusCode = 405;
              res.end('Method Not Allowed');
              return;
            }
            try {
              const body = await readJsonBody(req);
              const action = typeof body.action === 'string' ? body.action : '';
              if (!action) {
                res.statusCode = 400;
                res.end(JSON.stringify({ok: false, error: 'Missing action'}));
                return;
              }
              const params =
                body.params && typeof body.params === 'object'
                  ? (body.params as Record<string, unknown>)
                  : {};
              const id = `mcp_${seq++}`;
              const result = await new Promise<unknown>((resolve, reject) => {
                const timer = setTimeout(() => {
                  waiters.delete(id);
                  reject(new Error('TIMEOUT'));
                }, 10000);
                waiters.set(id, {resolve, timer});
                queue.push({id, action, params});
              });
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(result));
            } catch (err) {
              const isTimeout = err instanceof Error && err.message === 'TIMEOUT';
              res.statusCode = isTimeout ? 504 : 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(
                JSON.stringify({
                  ok: false,
                  error: isTimeout
                    ? 'Timed out waiting for Threelender browser tab'
                    : 'Invalid command payload',
                })
              );
            }
          });
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
