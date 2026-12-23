import express from 'express'
import path from 'node:path'
import { promises as fs } from 'node:fs'

import { LOCAL_OWNER, pdfPath, ROOT } from './store.js'
import * as sessionStore from './sessionStore.js'
import { TEMPLATES, getTemplate } from './templates.js'
import * as driveStore from './driveStore.js'
import {
  DRIVE_FOLDER_NAME,
  isDriveConnected,
  revokeDriveTokens,
  saveDriveTokens,
} from './drive.js'
import {
  COOKIES,
  STATE_TTL_MS,
  buildGoogleAuthUrl,
  createOAuthState,
  exchangeGoogleCode,
  googleRedirectUri,
  isDriveConfigured,
  isSecureRequest,
  parseCookies,
  serializeCookie,
  verifyOAuthState,
} from './auth.js'

const MAX_CONTENT = 1_000_000
const MAX_PDF = 25 * 1024 * 1024

const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next)

function driveErrorRedirect(res, message) {
  const params = new URLSearchParams({ drive_error: message })
  res.redirect(302, `/?${params.toString()}`)
}

function clearCookie(res, req, name, cookiePath) {
  res.append(
    'Set-Cookie',
    serializeCookie(name, '', {
      maxAge: 0,
      path: cookiePath,
      secure: isSecureRequest(req),
    }),
  )
}

export function createApp() {
  const app = express()
  app.use(express.json({ limit: '2mb' }))

  app.get('/api/auth/google/callback', wrap(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (!isDriveConfigured()) {
      return driveErrorRedirect(res, 'Google Drive is not configured.')
    }

    const cookies = parseCookies(req.headers.cookie)
    const driveIntent = cookies[COOKIES.driveIntent] === '1'
    clearCookie(res, req, COOKIES.state, '/api/auth')
    clearCookie(res, req, COOKIES.driveIntent, '/api/auth')

    if (!driveIntent) {
      return res.redirect(302, '/')
    }

    const { code, state, error } = req.query
    if (error) {
      return driveErrorRedirect(res, 'Google Drive connection was cancelled.')
    }
    if (typeof code !== 'string' || typeof state !== 'string') {
      return driveErrorRedirect(res, 'Google did not return a Drive connection code.')
    }
    if (!(await verifyOAuthState(state, cookies[COOKIES.state]))) {
      return driveErrorRedirect(res, 'Your Drive connection session expired. Please try again.')
    }

    let tokens
    try {
      tokens = await exchangeGoogleCode(code, googleRedirectUri(req))
    } catch (err) {
      console.error('Google Drive sign-in failed:', err)
      return driveErrorRedirect(
        res,
        'Could not complete Google Drive connection. Please try again.',
      )
    }

    try {
      await saveDriveTokens(LOCAL_OWNER, tokens)
      await driveStore.migrateSessionResumes(LOCAL_OWNER)
    } catch (err) {
      console.error('Could not connect Google Drive:', err)
      return driveErrorRedirect(res, err.message || 'Could not connect Google Drive.')
    }

    res.redirect(302, '/?drive=connected')
  }))

  const attachStorage = wrap(async (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    const drive = isDriveConfigured() && (await isDriveConnected(LOCAL_OWNER))
    res.locals.owner = LOCAL_OWNER
    res.locals.drive = drive
    res.locals.backend = drive ? driveStore : sessionStore
    next()
  })

  app.use('/api/drive', attachStorage)

  app.get('/api/drive/status', wrap(async (_req, res) => {
    res.json({
      available: isDriveConfigured(),
      connected: res.locals.drive,
      folderName: res.locals.drive ? DRIVE_FOLDER_NAME : null,
    })
  }))

  app.get('/api/drive/connect', wrap(async (req, res) => {
    if (!isDriveConfigured()) {
      return res.redirect(302, '/?drive_error=Google+Drive+is+not+configured.')
    }

    const { state, signed } = await createOAuthState()
    const cookieOptions = {
      maxAge: STATE_TTL_MS,
      path: '/api/auth',
      secure: isSecureRequest(req),
    }
    res.append('Set-Cookie', serializeCookie(COOKIES.state, signed, cookieOptions))
    res.append('Set-Cookie', serializeCookie(COOKIES.driveIntent, '1', cookieOptions))
    res.redirect(302, buildGoogleAuthUrl(req, state))
  }))

  app.post('/api/drive/disconnect', wrap(async (req, res) => {
    if (res.locals.drive) {
      await driveStore.copyDriveResumesToSession(res.locals.owner).catch((err) => {
        console.error('Could not copy Drive documents into the session:', err)
      })
    }
    await revokeDriveTokens(res.locals.owner)
    res.json({ ok: true })
  }))

  app.get('/api/templates', (_req, res) => {
    res.json({ templates: TEMPLATES })
  })

  app.use('/api/resumes', attachStorage)

  app.get('/api/resumes', wrap(async (_req, res) => {
    res.json({ resumes: await res.locals.backend.listResumes(res.locals.owner) })
  }))

  app.post('/api/resumes', wrap(async (req, res) => {
    const { title, templateId, content } = req.body ?? {}
    const template = getTemplate(templateId) ?? getTemplate('classic')

    const body = typeof content === 'string' ? content : template.content
    if (body.length > MAX_CONTENT) {
      return res.status(413).json({ error: 'Document is too large.' })
    }

    const resume = await res.locals.backend.createResume({
      owner: res.locals.owner,
      title: typeof title === 'string' ? title : template.name,
      content: body,
    })
    res.status(201).json({ resume })
  }))

  app.get('/api/resumes/:id', wrap(async (req, res) => {
    const resume = await res.locals.backend.getResume(req.params.id, res.locals.owner)
    if (!resume) return res.status(404).json({ error: 'Resume not found.' })
    res.json({ resume })
  }))

  app.put('/api/resumes/:id', wrap(async (req, res) => {
    const { title, content } = req.body ?? {}
    if (typeof content === 'string' && content.length > MAX_CONTENT) {
      return res.status(413).json({ error: 'Document is too large.' })
    }
    const resume = await res.locals.backend.updateResume(
      req.params.id,
      { title, content },
      res.locals.owner,
    )
    if (!resume) return res.status(404).json({ error: 'Resume not found.' })
    res.json({ resume })
  }))

  app.delete('/api/resumes/:id', wrap(async (req, res) => {
    const removed = await res.locals.backend.deleteResume(req.params.id, res.locals.owner)
    if (!removed) return res.status(404).json({ error: 'Resume not found.' })
    res.json({ ok: true })
  }))

  app.post('/api/resumes/:id/duplicate', wrap(async (req, res) => {
    const resume = await res.locals.backend.duplicateResume(req.params.id, res.locals.owner)
    if (!resume) return res.status(404).json({ error: 'Resume not found.' })
    res.status(201).json({ resume })
  }))

  app.put(
    '/api/resumes/:id/pdf',
    express.raw({ type: 'application/pdf', limit: MAX_PDF }),
    wrap(async (req, res) => {
      const resume = await res.locals.backend.getResume(req.params.id, res.locals.owner)
      if (!resume) return res.status(404).json({ error: 'Resume not found.' })

      const pdf = req.body
      if (
        !Buffer.isBuffer(pdf) ||
        pdf.length < 5 ||
        pdf.subarray(0, 5).toString('latin1') !== '%PDF-'
      ) {
        return res.status(400).json({ error: 'Expected a PDF document.' })
      }

      const localPdf = pdfPath(resume.id)
      await fs.mkdir(path.dirname(localPdf), { recursive: true })
      await fs.writeFile(localPdf, pdf)

      if (res.locals.drive) {
        try {
          await driveStore.uploadPdf(res.locals.owner, resume.id, localPdf)
        } catch (err) {
          await res.locals.backend.markCompiled(resume.id, false, res.locals.owner)
          throw err
        }
      }

      const updated = await res.locals.backend.markCompiled(
        resume.id,
        true,
        res.locals.owner,
      )
      res.json({
        ok: true,
        engine: 'busytex',
        compiledAt: updated.compiledAt,
        pdfUrl: `/api/resumes/${resume.id}/pdf?v=${encodeURIComponent(updated.compiledAt)}`,
      })
    }),
  )

  app.post('/api/resumes/:id/compile-failure', wrap(async (req, res) => {
    const updated = await res.locals.backend.markCompiled(
      req.params.id,
      false,
      res.locals.owner,
    )
    if (!updated) return res.status(404).json({ error: 'Resume not found.' })
    res.json({ ok: true })
  }))

  app.get('/api/resumes/:id/pdf', wrap(async (req, res) => {
    const resume = await res.locals.backend.getResume(req.params.id, res.locals.owner)
    if (!resume) return res.status(404).json({ error: 'Resume not found.' })

    const localPdf = pdfPath(resume.id)
    if (res.locals.drive) {
      try {
        await fs.access(localPdf)
      } catch {
        const buffer = await driveStore.downloadPdf(res.locals.owner, resume.id)
        if (!buffer) return res.status(404).json({ error: 'No compiled PDF yet.' })
        await fs.mkdir(path.dirname(localPdf), { recursive: true })
        await fs.writeFile(localPdf, buffer)
      }
    } else {
      try {
        await fs.access(localPdf)
      } catch {
        return res.status(404).json({ error: 'No compiled PDF yet.' })
      }
    }

    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/pdf')
    res.sendFile(localPdf)
  }))

  if (process.env.NODE_ENV === 'production') {
    const dist = path.join(ROOT, 'dist')
    app.use(express.static(dist))
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next()
      res.sendFile(path.join(dist, 'index.html'))
    })
  }

  app.use((err, _req, res, _next) => {
    const status =
      Number.isInteger(err.status) && err.status >= 400 && err.status < 600
        ? err.status
        : 500
    if (status >= 500) console.error(err)
    res.status(status).json({ error: err.message || 'Internal server error.' })
  })

  return app
}
