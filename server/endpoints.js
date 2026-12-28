export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
export const DRIVE_API_URL = 'https://www.googleapis.com/drive/v3'
export const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3'
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

export const API_PREFIX = '/api'

export const API_ENDPOINTS = {
  auth: `${API_PREFIX}/auth`,
  googleCallback: `${API_PREFIX}/auth/google/callback`,
  health: `${API_PREFIX}/health`,
  drive: `${API_PREFIX}/drive`,
  driveStatus: `${API_PREFIX}/drive/status`,
  driveConnect: `${API_PREFIX}/drive/connect`,
  driveDisconnect: `${API_PREFIX}/drive/disconnect`,
  templates: `${API_PREFIX}/templates`,
  resumes: `${API_PREFIX}/resumes`,
  resumeById: `${API_PREFIX}/resumes/:id`,
  resumeDuplicate: `${API_PREFIX}/resumes/:id/duplicate`,
  resumeCompile: `${API_PREFIX}/resumes/:id/compile`,
  resumePdf: `${API_PREFIX}/resumes/:id/pdf`,
}

export function resumePdfEndpoint(id) {
  return `${API_PREFIX}/resumes/${encodeURIComponent(id)}/pdf`
}
