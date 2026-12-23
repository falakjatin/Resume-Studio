import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import { dataDir } from './paths.js'
import {
  LOCAL_OWNER,
  applyResumePatch,
  canAccess,
  createResumeRecord,
  duplicateResumeInput,
  importResumeRecord,
  isValidResumeId,
  normalizeOwner,
  ownerOf,
  publicResume,
  resumeSummary,
  sortResumeSummaries,
} from './resumeUtils.js'

function resumesDir() {
  return path.join(dataDir(), 'resumes')
}

function pdfsDir() {
  return path.join(dataDir(), 'pdfs')
}

export async function initStore() {
  await fs.mkdir(resumesDir(), { recursive: true })
  await fs.mkdir(pdfsDir(), { recursive: true })
}

function resumePath(id) {
  return path.join(resumesDir(), `${id}.json`)
}

export function pdfPath(id) {
  return path.join(pdfsDir(), `${id}.pdf`)
}

async function readResume(id) {
  if (!isValidResumeId(id)) return null
  try {
    const raw = await fs.readFile(resumePath(id), 'utf8')
    return JSON.parse(raw)
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

async function writeResume(resume) {
  const target = resumePath(resume.id)
  const tmp = `${target}.${randomUUID()}.tmp`
  await fs.writeFile(tmp, JSON.stringify(resume, null, 2), 'utf8')
  await fs.rename(tmp, target)
}

export async function listResumes(owner = LOCAL_OWNER) {
  const files = await fs.readdir(resumesDir())
  const ids = files
    .filter((file) => file.endsWith('.json') && !file.endsWith('.tmp'))
    .map((file) => file.slice(0, -'.json'.length))
  const loaded = await Promise.all(ids.map((id) => readResume(id)))
  const resumes = []
  for (const resume of loaded) {
    if (resume && canAccess(resume, owner)) resumes.push(resumeSummary(resume))
  }
  return sortResumeSummaries(resumes)
}

export async function getResume(id, owner = LOCAL_OWNER) {
  const resume = await readResume(id)
  if (!resume || !canAccess(resume, owner)) return null
  return publicResume(resume)
}

export async function createResume({ title, content, owner = LOCAL_OWNER }) {
  const resume = createResumeRecord({ title, content, owner })
  await writeResume(resume)
  return getResume(resume.id, resume.owner)
}

export async function updateResume(id, patch, owner = LOCAL_OWNER) {
  const resume = await readResume(id)
  if (!resume || !canAccess(resume, owner)) return null
  applyResumePatch(resume, patch)
  await writeResume(resume)
  return getResume(id, owner)
}

export async function markCompiled(id, ok, owner = LOCAL_OWNER) {
  const resume = await readResume(id)
  if (!resume || !canAccess(resume, owner)) return null
  resume.lastCompileOk = ok
  if (ok) resume.compiledAt = new Date().toISOString()
  await writeResume(resume)
  return getResume(id, owner)
}

export async function deleteResume(id, owner = LOCAL_OWNER) {
  const resume = await readResume(id)
  if (!resume || !canAccess(resume, owner)) return false
  await fs.rm(resumePath(id), { force: true })
  await fs.rm(pdfPath(id), { force: true })
  return true
}

export async function duplicateResume(id, owner = LOCAL_OWNER) {
  const resume = await readResume(id)
  if (!resume || !canAccess(resume, owner)) return null
  return createResume(duplicateResumeInput(resume, ownerOf(resume)))
}

export async function importResume(record, owner = LOCAL_OWNER) {
  const resume = importResumeRecord(record, owner)
  if (!resume) return null
  await writeResume(resume)
  return resume
}

export async function claimLegacyResumes(owner) {
  const target = normalizeOwner(owner)
  if (target === LOCAL_OWNER) return 0

  const files = await fs.readdir(resumesDir())
  let claimed = 0
  for (const file of files) {
    if (!file.endsWith('.json') || file.endsWith('.tmp')) continue
    const id = file.slice(0, -'.json'.length)
    const resume = await readResume(id)
    if (!resume || ownerOf(resume) !== LOCAL_OWNER) continue
    resume.owner = target
    await writeResume(resume)
    claimed++
  }
  return claimed
}
