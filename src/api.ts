import type {
  CompileSaved,
  DriveStatus,
  Resume,
  ResumeSummary,
  Template,
} from './types'

export class ApiError extends Error {
  status: number
  data: unknown

  constructor(message: string, status: number, data: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: HeadersInit = {
    ...(options?.body != null ? { 'Content-Type': 'application/json' } : {}),
    ...(options?.headers ?? {}),
  }
  const res = await fetch(url, {
    ...options,
    headers,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`
    throw new ApiError(message, res.status, data)
  }
  return data as T
}

export const api = {
  getDriveStatus: () => request<DriveStatus>('/api/drive/status'),

  disconnectDrive: () =>
    request<{ ok: boolean }>('/api/drive/disconnect', { method: 'POST' }),

  listTemplates: () => request<{ templates: Template[] }>('/api/templates'),

  listResumes: () => request<{ resumes: ResumeSummary[] }>('/api/resumes'),

  getResume: (id: string) => request<{ resume: Resume }>(`/api/resumes/${id}`),

  createResume: (input: { title?: string; templateId?: string; content?: string }) =>
    request<{ resume: Resume }>('/api/resumes', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateResume: (id: string, patch: { title?: string; content?: string }) =>
    request<{ resume: Resume }>(`/api/resumes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  deleteResume: (id: string) =>
    request<{ ok: boolean }>(`/api/resumes/${id}`, { method: 'DELETE' }),

  duplicateResume: (id: string) =>
    request<{ resume: Resume }>(`/api/resumes/${id}/duplicate`, { method: 'POST' }),

  savePdf: (id: string, pdf: Uint8Array) => {
    const body = new ArrayBuffer(pdf.byteLength)
    new Uint8Array(body).set(pdf)
    return request<CompileSaved>(`/api/resumes/${id}/pdf`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
      body,
    })
  },

  markCompileFailed: (id: string) =>
    request<{ ok: boolean }>(`/api/resumes/${id}/compile-failure`, {
      method: 'POST',
    }),
}
