const SENSITIVE_KEYS = [
  'access_token',
  'refresh_token',
  'id_token',
  'client_secret',
  'token',
  'code',
  'state',
  'secret',
  'password',
]

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function redactSensitive(value) {
  let text = String(value ?? '')
  const secrets = [
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_CLIENT_ID,
    process.env.SESSION_SECRET,
  ].filter((secret) => typeof secret === 'string' && secret.length > 0)

  for (const secret of secrets) {
    text = text.replace(new RegExp(escapeRegex(secret), 'g'), '[REDACTED]')
  }

  text = text.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')

  const keys = SENSITIVE_KEYS.join('|')
  text = text.replace(
    new RegExp(`(["']?(?:${keys})["']?\\s*[:=]\\s*["']?)[^\\s"'&,}]+`, 'gi'),
    '$1[REDACTED]',
  )

  return text
}

export function logError(context, err) {
  if (err && typeof err === 'object') {
    const name = typeof err.name === 'string' && err.name ? err.name : 'Error'
    const status = Number.isInteger(err.status) ? ` status=${err.status}` : ''
    const message = typeof err.message === 'string' && err.message
      ? ` ${redactSensitive(err.message)}`
      : ''
    console.error(`${context}: ${name}${status}${message}`)
    return
  }
  console.error(`${context}: ${redactSensitive(err)}`)
}
