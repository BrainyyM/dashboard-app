import { defineConfig, loadEnv } from 'vite'
import { createContactHandler } from './server/contact.js'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  // Unprefixed SMTP variables are read only here, in Node, never exposed to React.
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  const installContactEndpoint = (server) => {
    const contact = createContactHandler({ env })
    server.middlewares.use((req, res, next) => {
      if (req.url?.split('?')[0] === '/api/contact') {
        void contact(req, res)
      } else {
        next()
      }
    })
  }

  return {
    plugins: [react(), tailwindcss(), {
      name: 'contact-api',
      configureServer: installContactEndpoint,
      configurePreviewServer: installContactEndpoint,
    }],
  }
})
