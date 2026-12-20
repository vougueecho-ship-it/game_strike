import fs from 'fs'
import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

const apkAndGamesStatic = {
  name: 'apk-and-games-static',
  configureServer(server: any) {
    server.middlewares.use((req: any, res: any, next: any) => {
      const reqPath = decodeURIComponent(req.url?.split('?')[0] || '')
      if (reqPath.endsWith('.apk')) {
        res.setHeader('Content-Type', 'application/vnd.android.package-archive')
        res.setHeader('Content-Disposition', 'attachment')
        return next()
      }
      if (reqPath.startsWith('/games/')) {
        const fileName = path.basename(reqPath)
        const fullPath = path.resolve(__dirname, 'public/games', fileName)
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          const ext = path.extname(fileName).toLowerCase()
          res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream')
          res.setHeader('Cache-Control', 'no-cache')
          fs.createReadStream(fullPath).pipe(res)
          return
        }
      }
      next()
    })
  },
}

const injectAdminSlug = {
  name: 'inject-admin-slug',
  transformIndexHtml(html: string) {
    const slug = process.env.VITE_ADMIN_UI_SLUG || 'gs-secure-desk-7f3a';
    return html.replace(/%VITE_ADMIN_UI_SLUG%/g, slug);
  },
}

export default defineConfig({
  plugins: [apkAndGamesStatic, injectAdminSlug, react()],
})

