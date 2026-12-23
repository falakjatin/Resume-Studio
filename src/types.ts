export interface DriveStatus {
  available: boolean
  connected: boolean
  folderName: string | null
}

export interface ResumeSummary {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  compiledAt: string | null
  lastCompileOk: boolean | null
}

export interface Resume extends ResumeSummary {
  content: string
  pdfUrl: string | null
}

export interface Template {
  id: string
  name: string
  description: string
  content: string
}

export interface CompileSaved {
  ok: true
  engine: string
  compiledAt: string
  pdfUrl: string
}
