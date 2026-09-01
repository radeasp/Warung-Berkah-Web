import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    open: false,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
        configure: (proxy, _options) => {
          proxy.on('error', (err, req, res) => {
            if (err.code === 'ECONNREFUSED') {
              if (res.writeHead && !res.headersSent) {
                res.writeHead(503, {
                  'Content-Type': 'application/json',
                  'Retry-After': '1'
                });
                res.end(JSON.stringify({ error: 'Server backend sedang memulai (booting), silakan tunggu...' }));
              }
              return;
            }
            console.error(`[Vite Proxy Error on ${req.url}]:`, err.message || err);
          });
        }
      }
    }
  },
  preview: {
    host: '0.0.0.0',
    port: 3000
  }
});
