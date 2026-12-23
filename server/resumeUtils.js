import { randomUUID } from 'node:crypto'

import { resumePdfEndpoint } from './endpoints.js'

export const LOCAL_OWNER = 'local'

const ID_RE = /^[a-f0-9-]{36}$/i
const TITLE_MAX = 120
const DEFAULT_TITLE = 'Untitled Resume'

export function isValidResumeId(id) {
  return typeof id === 'string' && ID_RE.test(id)
}

export function normalizeOwner(owner) {
  return typeof owner === 'string' && owner.trim() ? owner : LOCAL_OWNER
}

export function ownerOf(resume) {
  return normalizeOwner(resume.owner)
}

export function canAccess(resume, owner) {
  if (owner == null) return true
  return ownerOf(resume) === normalizeOwner(owner)
}

export function resumeSummary(resume) {
  return {
    id: resume.id,
    title: resume.title,
    createdAt: resume.createdAt,
    updatedAt: resume.updatedAt,
    compiledAt: resume.compiledAt ?? null,
    lastCompileOk: resume.lastCompileOk ?? null,
  }
}

export function publicResume(resume) {
  const { owner: _owner, ...rest } = resume
  return {
    ...rest,
    pdfUrl: resume.compiledAt ? resumePdfEndpoint(resume.id) : null,
  }
}

export function sortResumeSummaries(resumes) {
  return resumes.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}

export function createResumeRecord({ title, content, owner }) {
  const now = new Date().toISOString()
  return {
    id: randomUUID(),
    owner: normalizeOwner(owner),
    title: title?.trim().slice(0, TITLE_MAX) || DEFAULT_TITLE,
    content: content ?? '',
    createdAt: now,
    updatedAt: now,
    compiledAt: null,
    lastCompileOk: null,
  }
}

export function applyResumePatch(resume, patch) {
  if (typeof patch.title === 'string') {
    resume.title = patch.title.trim().slice(0, TITLE_MAX) || DEFAULT_TITLE
  }
  if (typeof patch.content === 'string') {
    resume.content = patch.content
  }
  resume.updatedAt = new Date().toISOString()
  return resume
}

export function duplicateResumeInput(resume, owner) {
  return {
    owner: owner ?? ownerOf(resume),
    title: `${resume.title} (copy)`.slice(0, TITLE_MAX),
    content: resume.content,
  }
}

export function importResumeRecord(record, owner) {
  if (!record || !isValidResumeId(record.id)) return null

  const now = new Date().toISOString()
  return {
    id: record.id,
    owner: normalizeOwner(owner),
    title:
      typeof record.title === 'string' && record.title.trim()
        ? record.title.trim().slice(0, TITLE_MAX)
        : DEFAULT_TITLE,
    content: typeof record.content === 'string' ? record.content : '',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : now,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : now,
    compiledAt: typeof record.compiledAt === 'string' ? record.compiledAt : null,
    lastCompileOk:
      typeof record.lastCompileOk === 'boolean' ? record.lastCompileOk : null,
  }
}
