import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { handler as uploadPhoto } from './netlify/functions/upload-photo.js'

const localUploadProxy = {
  name: 'local-upload-proxy',
  configureServer(server) {
    server.middlewares.use('/.netlify/functions/upload-photo', (request, response, next) => {
      if (request.method !== 'POST') {
        next()
        return
      }

      let body = ''
      request.setEncoding('utf8')
      request.on('data', chunk => { body += chunk })
      request.on('end', async () => {
        try {
          const result = await uploadPhoto({
            httpMethod: request.method,
            body,
          })
          response.statusCode = result.statusCode
          for (const [name, value] of Object.entries(result.headers || {})) {
            response.setHeader(name, value)
          }
          response.end(result.body)
        } catch (error) {
          response.statusCode = 500
          response.setHeader('Content-Type', 'application/json')
          response.end(JSON.stringify({ success: false, error: error.message }))
        }
      })
    })
  },
}

export default defineConfig({
  plugins: [react(), localUploadProxy],
  server: {
    allowedHosts: ['.trycloudflare.com'],
  },
})
