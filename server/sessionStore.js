import { promises as fs } from 'node:fs'

import { pdfPath } from './store.js'
import {
  LOCAL_OWNER,
  applyResumePatch,
  createResumeRecord,
  duplicateResumeInput,
  importResumeRecord,
  isValidResumeId,
  normalizeOwner,
  publicResume,
  resumeSummary,
  sortResumeSummaries,
} from './resumeUtils.js'

const sessions = new Map()

function bucket(owner, create = true) {
  const key = normalizeOwner(owner)
  let resumes = sessions.get(key)
  if (!resumes && create) {
    resumes = new Map()
    sessions.set(key, resumes)
  }
  return resumes
}

export function listResumes(owner) {
  const resumes = bucket(owner, false)
  if (!resumes) return []
  return sortResumeSummaries([...resumes.values()].map(resumeSummary))
}

export function getResume(id, owner) {
  if (!isValidResumeId(id)) return null
  const resume = bucket(owner, false)?.get(id)
  return resume ? publicResume(resume) : null
}

export function createResume({ title, content, owner }) {
  const resume = createResumeRecord({ title, content, owner })
  bucket(owner).set(resume.id, resume)
  return publicResume(resume)
}

export function updateResume(id, patch, owner) {
  if (!isValidResumeId(id)) return null
  const resume = bucket(owner, false)?.get(id)
  if (!resume) return null
  applyResumePatch(resume, patch)
  return publicResume(resume)
}

export function markCompiled(id, ok, owner) {
  if (!isValidResumeId(id)) return null
  const resume = bucket(owner, false)?.get(id)
  if (!resume) return null
  resume.lastCompileOk = ok
  if (ok) resume.compiledAt = new Date().toISOString()
  return publicResume(resume)
}

export async function deleteResume(id, owner) {
  if (!isValidResumeId(id)) return false
  const resumes = bucket(owner, false)
  if (!resumes || !resumes.delete(id)) return false
  await fs.rm(pdfPath(id), { force: true }).catch(() => {})
  return true
}

export function duplicateResume(id, owner) {
  const resume = getResume(id, owner)
  if (!resume) return null
  return createResume(duplicateResumeInput(resume, owner))
}

export async function importResume(record, owner) {
  const resume = importResumeRecord(record, owner)
  if (!resume) return null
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
    resumes.set(id, { ...resume, owner: target })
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
