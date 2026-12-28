import express from 'express'
import path from 'node:path'
import { promises as fs } from 'node:fs'

import { pdfPath } from './store.js'
import { ROOT } from './paths.js'
import { LOCAL_OWNER } from './resumeUtils.js'
import { API_ENDPOINTS, API_PREFIX, resumePdfEndpoint } from './endpoints.js'
import { compileLatex, detectEngine } from './latex.js'
import { logError } from './logging.js'
import * as sessionStore from './sessionStore.js'
import { TEMPLATES, getTemplate } from './templates.js'
import * as driveStore from './driveStore.js'
import {
  DRIVE_FOLDER_NAME,
  DriveError,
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
  app.disable('x-powered-by')
  app.use(express.json({ limit: '2mb' }))

  app.get(API_ENDPOINTS.googleCallback, wrap(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (!isDriveConfigured()) {
      return driveErrorRedirect(res, 'Google Drive is not configured.')
    }

    const cookies = parseCookies(req.headers.cookie)
    const driveIntent = cookies[COOKIES.driveIntent] === '1'
    clearCookie(res, req, COOKIES.state, API_ENDPOINTS.auth)
    clearCookie(res, req, COOKIES.driveIntent, API_ENDPOINTS.auth)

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
      logError('Google Drive sign-in failed', err)
      return driveErrorRedirect(
        res,
        'Could not complete Google Drive connection. Please try again.',
      )
    }

    try {
      await saveDriveTokens(LOCAL_OWNER, tokens)
      await driveStore.migrateSessionResumes(LOCAL_OWNER)
    } catch (err) {
      logError('Could not connect Google Drive', err)
      const message =
        err instanceof DriveError
          ? err.message
          : 'Could not connect Google Drive. Please try again.'
      return driveErrorRedirect(res, message)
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

  app.use(API_ENDPOINTS.drive, attachStorage)

  app.get(API_ENDPOINTS.driveStatus, wrap(async (_req, res) => {
    res.json({
      available: isDriveConfigured(),
      connected: res.locals.drive,
      folderName: res.locals.drive ? DRIVE_FOLDER_NAME : null,
    })
  }))

  app.get(API_ENDPOINTS.driveConnect, wrap(async (req, res) => {
    if (!isDriveConfigured()) {
      return res.redirect(302, '/?drive_error=Google+Drive+is+not+configured.')
    }

    const { state, signed } = await createOAuthState()
    const cookieOptions = {
      maxAge: STATE_TTL_MS,
      path: API_ENDPOINTS.auth,
      secure: isSecureRequest(req),
    }
    res.append('Set-Cookie', serializeCookie(COOKIES.state, signed, cookieOptions))
    res.append('Set-Cookie', serializeCookie(COOKIES.driveIntent, '1', cookieOptions))
    res.redirect(302, buildGoogleAuthUrl(req, state))
  }))

  app.post(API_ENDPOINTS.driveDisconnect, wrap(async (req, res) => {
    if (res.locals.drive) {
      await driveStore.copyDriveResumesToSession(res.locals.owner).catch((err) => {
        logError('Could not copy Drive documents into the session', err)
      })
    }
    await revokeDriveTokens(res.locals.owner)
    res.json({ ok: true })
  }))

  app.get(API_ENDPOINTS.health, wrap(async (_req, res) => {
    const engine = await detectEngine(true)
    res.json({
      ok: true,
      engine,
      available: Boolean(engine),
      message: engine
        ? `Compiling with ${engine} on the server`
        : 'No LaTeX engine found. Install Tectonic with "brew install tectonic" (or install TeX Live), then recheck.',
    })
  }))

  app.get(API_ENDPOINTS.templates, (_req, res) => {
    res.json({ templates: TEMPLATES })
  })

  app.use(API_ENDPOINTS.resumes, attachStorage)

  app.get(API_ENDPOINTS.resumes, wrap(async (_req, res) => {
    res.json({ resumes: await res.locals.backend.listResumes(res.locals.owner) })
  }))

  app.post(API_ENDPOINTS.resumes, wrap(async (req, res) => {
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

  app.get(API_ENDPOINTS.resumeById, wrap(async (req, res) => {
    const resume = await res.locals.backend.getResume(req.params.id, res.locals.owner)
    if (!resume) return res.status(404).json({ error: 'Resume not found.' })
    res.json({ resume })
  }))

  app.put(API_ENDPOINTS.resumeById, wrap(async (req, res) => {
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

  app.delete(API_ENDPOINTS.resumeById, wrap(async (req, res) => {
    const removed = await res.locals.backend.deleteResume(req.params.id, res.locals.owner)
    if (!removed) return res.status(404).json({ error: 'Resume not found.' })
    res.json({ ok: true })
  }))

  app.post(API_ENDPOINTS.resumeDuplicate, wrap(async (req, res) => {
    const resume = await res.locals.backend.duplicateResume(req.params.id, res.locals.owner)
    if (!resume) return res.status(404).json({ error: 'Resume not found.' })
    res.status(201).json({ resume })
  }))

  app.post(API_ENDPOINTS.resumeCompile, wrap(async (req, res) => {
    const resume = await res.locals.backend.getResume(req.params.id, res.locals.owner)
    if (!resume) return res.status(404).json({ error: 'Resume not found.' })

    const result = await compileLatex(resume.content, pdfPath(resume.id))

    if (!result.ok) {
      await res.locals.backend.markCompiled(resume.id, false, res.locals.owner)
      return res.status(result.engine ? 422 : 503).json(result)
    }

    if (res.locals.drive) {
      try {
        await driveStore.uploadPdf(res.locals.owner, resume.id, pdfPath(resume.id))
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
      ...result,
      compiledAt: updated.compiledAt,
      pdfUrl: `${resumePdfEndpoint(resume.id)}?v=${encodeURIComponent(updated.compiledAt)}`,
    })
  }))

  app.get(API_ENDPOINTS.resumePdf, wrap(async (req, res) => {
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

    app.use(
      express.static(dist, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
          }
        },
      }),
    )
    app.get('*', (req, res, next) => {
      if (req.path.startsWith(`${API_PREFIX}/`)) return next()
      res.setHeader('Cache-Control', 'no-cache')
      res.sendFile(path.join(dist, 'index.html'))
    })
  }

  app.use((err, _req, res, _next) => {
    const status =
      Number.isInteger(err.status) && err.status >= 400 && err.status < 600
        ? err.status
        : 500
    if (status >= 500) logError('Unhandled request error', err)
    const message =
      status < 500 || err instanceof DriveError
        ? typeof err.message === 'string' && err.message
          ? err.message
          : 'Request failed.'
        : 'Internal server error.'
    res.status(status).json({ error: message })
  })

  return app
}
