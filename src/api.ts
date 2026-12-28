import type {
  CompileResult,
  DriveStatus,
  Health,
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

async function request<T>(
  url: string,
  options?: RequestInit,
  acceptedErrorStatuses: number[] = [],
): Promise<T> {
  const headers: HeadersInit = {
    ...(options?.body != null ? { 'Content-Type': 'application/json' } : {}),
    ...(options?.headers ?? {}),
  }
  const res = await fetch(url, {
    ...options,
    headers,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok && !acceptedErrorStatuses.includes(res.status)) {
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

  health: () => request<Health>('/api/health'),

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

  compileResume: (id: string) =>
    request<CompileResult>(`/api/resumes/${id}/compile`, { method: 'POST' }, [422, 503]),
}
