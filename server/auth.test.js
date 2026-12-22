// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

vi.mock('./latex.js', () => ({
  detectEngine: vi.fn(),
  compileLatex: vi.fn(),
}))

import { createApp } from './app.js'
import { initStore } from './store.js'
import { resetSessions } from './sessionStore.js'
import {
  buildGoogleAuthUrl,
  createOAuthState,
  isDriveConfigured,
  parseCookies,
  serializeCookie,
  verifyOAuthState,
} from './auth.js'
import { DRIVE_SCOPE } from './drive.js'

const ENV = [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REDIRECT_URI',
]

let app
let dir
let savedEnv

beforeAll(() => {
  app = createApp()
  savedEnv = Object.fromEntries(ENV.map((key) => [key, process.env[key]]))
})

beforeEach(async () => {
  for (const key of ENV) delete process.env[key]

  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'resume-auth-test-'))
  process.env.DATA_DIR = dir
  await initStore()
  resetSessions()
})

afterEach(async () => {
  for (const key of ENV) {
    if (savedEnv[key] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[key]
  }
  delete process.env.DATA_DIR
  await fs.rm(dir, { recursive: true, force: true })
})

function enableDrive() {
  process.env.GOOGLE_CLIENT_ID = 'test-client-id'
  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret'
}

describe('auth helpers', () => {
  it('parses and serializes cookies', () => {
    expect(parseCookies('a=1; b=hello%20world; bad')).toEqual({
      a: '1',
      b: 'hello world',
    })

    const cookie = serializeCookie('name', 'a b', { maxAge: 5_000, path: '/x', secure: true })
    expect(cookie).toContain('name=a%20b')
    expect(cookie).toContain('Path=/x')
    expect(cookie).toContain('Max-Age=5')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Secure')
  })

  it('creates and verifies OAuth state', async () => {
    const { state, signed } = await createOAuthState()
    expect(await verifyOAuthState(state, signed)).toBe(true)
    expect(await verifyOAuthState('different', signed)).toBe(false)
    expect(await verifyOAuthState(state, 'tampered')).toBe(false)
  })

  it('builds a Drive-only authorization URL', () => {
    process.env.GOOGLE_CLIENT_ID = 'test-client-id'
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret'

    const req = {
      get: (name) => (name === 'host' ? 'localhost:3001' : null),
      protocol: 'http',
    }
    const url = new URL(buildGoogleAuthUrl(req, 'state-value'))

    expect(url.origin).toBe('https://accounts.google.com')
    expect(url.searchParams.get('client_id')).toBe('test-client-id')
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3001/api/auth/google/callback',
    )
    expect(url.searchParams.get('scope')).toBe(DRIVE_SCOPE)
    expect(url.searchParams.get('access_type')).toBe('offline')
    expect(url.searchParams.get('prompt')).toBe('consent')
    expect(url.searchParams.get('state')).toBe('state-value')
  })

  it('reports whether Google Drive is configured', () => {
    expect(isDriveConfigured()).toBe(false)
    enableDrive()
    expect(isDriveConfigured()).toBe(true)
  })
})

describe('without login', () => {
  it('serves resumes without a session', async () => {
    const created = await request(app)
      .post('/api/resumes')
      .send({ title: 'Open', templateId: 'blank' })
    expect(created.status).toBe(201)

    const list = await request(app).get('/api/resumes')
    expect(list.status).toBe(200)
    expect(list.body.resumes.map((resume) => resume.id)).toEqual([created.body.resume.id])
  })

  it('has no Google sign-in routes', async () => {
    for (const url of ['/api/auth/google', '/api/auth/session']) {
      const response = await request(app).get(url)
      expect(response.status).toBe(404)
    }
    const logout = await request(app).post('/api/auth/logout')
    expect(logout.status).toBe(404)
  })
})

describe('Drive connection', () => {
  it('reports Drive as unavailable without credentials', async () => {
    const status = await request(app).get('/api/drive/status')

    expect(status.status).toBe(200)
    expect(status.body).toMatchObject({
      available: false,
      connected: false,
      folderName: null,
    })
  })

  it('redirects with an error when Drive is not configured', async () => {
    const response = await request(app).get('/api/drive/connect')

    expect(response.status).toBe(302)
    expect(new URL(response.headers.location, 'http://localhost').searchParams.get('drive_error')).toMatch(
      /not configured/i,
    )
  })

  it('starts Drive authorization when credentials are configured', async () => {
    enableDrive()

    const response = await request(app)
      .get('/api/drive/connect')
      .set('x-forwarded-host', 'resumes.example.com')
      .set('x-forwarded-proto', 'https')

    expect(response.status).toBe(302)
    const location = new URL(response.headers.location)
    expect(location.searchParams.get('scope')).toBe(DRIVE_SCOPE)
    expect(location.searchParams.get('access_type')).toBe('offline')
    expect(location.searchParams.get('redirect_uri')).toBe(
      'https://resumes.example.com/api/auth/google/callback',
    )
    expect(response.headers['set-cookie'].join(';')).toContain('resume_drive_intent=1')
  })
})
