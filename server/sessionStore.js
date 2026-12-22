import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'

import { pdfPath } from './store.js'

const LOCAL_OWNER = 'local'
const ID_RE = /^[a-f0-9-]{36}$/i

const sessions = new Map()

function normalizeOwner(owner) {
  return typeof owner === 'string' && owner.trim() ? owner : LOCAL_OWNER
}

function bucket(owner, create = true) {
  const key = normalizeOwner(owner)
  let resumes = sessions.get(key)
  if (!resumes && create) {
    resumes = new Map()
    sessions.set(key, resumes)
  }
  return resumes
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function publicSummary(resume) {
  return {
    id: resume.id,
    title: resume.title,
    createdAt: resume.createdAt,
    updatedAt: resume.updatedAt,
    compiledAt: resume.compiledAt ?? null,
    lastCompileOk: resume.lastCompileOk ?? null,
  }
}

function publicResume(resume) {
  const { owner: _owner, ...rest } = clone(resume)
  return {
    ...rest,
    pdfUrl: resume.compiledAt ? `/api/resumes/${resume.id}/pdf` : null,
  }
}

export function listResumes(owner) {
  const resumes = bucket(owner, false)
  if (!resumes) return []
  return [...resumes.values()]
    .map(publicSummary)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}

export function getResume(id, owner) {
  if (!ID_RE.test(id)) return null
  const resume = bucket(owner, false)?.get(id)
  return resume ? publicResume(resume) : null
}

export function createResume({ title, content, owner }) {
  const now = new Date().toISOString()
  const resume = {
    id: randomUUID(),
    owner: normalizeOwner(owner),
    title: title?.trim().slice(0, 120) || 'Untitled Resume',
    content: content ?? '',
    createdAt: now,
    updatedAt: now,
    compiledAt: null,
    lastCompileOk: null,
  }
  bucket(owner).set(resume.id, resume)
  return publicResume(resume)
}

export function updateResume(id, patch, owner) {
  if (!ID_RE.test(id)) return null
  const resume = bucket(owner, false)?.get(id)
  if (!resume) return null

  if (typeof patch.title === 'string') {
    resume.title = patch.title.trim().slice(0, 120) || 'Untitled Resume'
  }
  if (typeof patch.content === 'string') {
    resume.content = patch.content
  }
  resume.updatedAt = new Date().toISOString()
  return publicResume(resume)
}

export function markCompiled(id, ok, owner) {
  if (!ID_RE.test(id)) return null
  const resume = bucket(owner, false)?.get(id)
  if (!resume) return null
  resume.lastCompileOk = ok
  if (ok) resume.compiledAt = new Date().toISOString()
  return publicResume(resume)
}

export async function deleteResume(id, owner) {
  if (!ID_RE.test(id)) return false
  const resumes = bucket(owner, false)
  if (!resumes || !resumes.delete(id)) return false
  await fs.rm(pdfPath(id), { force: true }).catch(() => {})
  return true
}

export function duplicateResume(id, owner) {
  const resume = getResume(id, owner)
  if (!resume) return null
  return createResume({
    owner: normalizeOwner(owner),
    title: `${resume.title} (copy)`.slice(0, 120),
    content: resume.content,
  })
}

export async function importResume(record, owner) {
  if (!record || typeof record.id !== 'string' || !ID_RE.test(record.id)) {
    return null
  }

  const now = new Date().toISOString()
  const resume = {
    id: record.id,
    owner: normalizeOwner(owner),
    title:
      typeof record.title === 'string' && record.title.trim()
        ? record.title.trim().slice(0, 120)
        : 'Untitled Resume',
    content: typeof record.content === 'string' ? record.content : '',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : now,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : now,
    compiledAt: typeof record.compiledAt === 'string' ? record.compiledAt : null,
    lastCompileOk:
      typeof record.lastCompileOk === 'boolean' ? record.lastCompileOk : null,
  }
  bucket(owner).set(resume.id, resume)
  return publicResume(resume)
}

export async function claimLocalSession(owner) {
  const target = normalizeOwner(owner)
  if (target === LOCAL_OWNER) return 0

  const local = sessions.get(LOCAL_OWNER)
  if (!local) return 0

  const resumes = bucket(target)
  let moved = 0
  for (const [id, resume] of local) {
    resumes.set(id, { ...clone(resume), owner: target })
    moved += 1
  }
  sessions.delete(LOCAL_OWNER)
  return moved
}

export async function clearSession(owner) {
  const key = normalizeOwner(owner)
  const resumes = sessions.get(key)
  if (!resumes) return 0

  const ids = [...resumes.keys()]
  sessions.delete(key)
  await Promise.all(
    ids.map((id) => fs.rm(pdfPath(id), { force: true }).catch(() => {})),
  )
  return ids.length
}

export function resetSessions() {
  sessions.clear()
}
