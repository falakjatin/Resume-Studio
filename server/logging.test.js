// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import { logError, redactSensitive } from './logging.js'

const SECRET = 'super-secret-client-value'
const saved = process.env.GOOGLE_CLIENT_SECRET

afterEach(() => {
  if (saved === undefined) delete process.env.GOOGLE_CLIENT_SECRET
  else process.env.GOOGLE_CLIENT_SECRET = saved
  vi.restoreAllMocks()
})

describe('redactSensitive', () => {
  it('redacts configured secrets, bearer tokens, and token parameters', () => {
    process.env.GOOGLE_CLIENT_SECRET = SECRET
    const text = redactSensitive(
      `Authorization: Bearer ya29.secret-token client_secret=${SECRET}&access_token=abc123&refresh_token=xyz`,
    )

    expect(text).not.toContain('ya29.secret-token')
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain('abc123')
    expect(text).not.toContain('xyz')
    expect(text).toContain('[REDACTED]')
  })
})

describe('logError', () => {
  it('logs a sanitized summary without the error object or stack', () => {
    process.env.GOOGLE_CLIENT_SECRET = SECRET
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const err = new Error(`Token request failed with access_token=abc123 ${SECRET}`)
    err.status = 500

    logError('Drive failure', err)

    expect(spy).toHaveBeenCalledTimes(1)
    const output = String(spy.mock.calls[0][0])
    expect(output).toContain('Drive failure')
    expect(output).toContain('status=500')
    expect(output).not.toContain(SECRET)
    expect(output).not.toContain('abc123')
    expect(output).not.toContain('at ')
  })
})
