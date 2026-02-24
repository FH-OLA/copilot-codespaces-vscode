'use client'

import { useState, useEffect, useRef, useCallback } from 'react'

interface Upload {
  id: string
  filename: string
  uploaded_at: string
  hash: string
  rows_total: number
  rows_inserted: number
  rows_skipped_duplicates: number
  rows_failed: number
}

interface UploadResult {
  upload: Upload
  summary: {
    rows_total: number
    rows_inserted: number
    rows_skipped_duplicates: number
    rows_failed: number
  }
  row_errors: string[]
}

export default function UploadsPage() {
  const [uploads, setUploads] = useState<Upload[]>([])
  const [uploading, setUploading] = useState(false)
  const [lastResult, setLastResult] = useState<UploadResult | null>(null)
  const [alert, setAlert] = useState<{
    type: 'success' | 'error' | 'warning'
    text: string
  } | null>(null)
  const [errorsExpanded, setErrorsExpanded] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const fetchUploads = useCallback(async () => {
    const res = await fetch('/api/uploads')
    if (res.ok) setUploads(await res.json())
  }, [])

  useEffect(() => {
    fetchUploads()
  }, [fetchUploads])

  async function handleFile(file: File) {
    if (!file.name.endsWith('.xlsx') && !file.name.endsWith('.xls')) {
      setAlert({ type: 'error', text: 'Only .xlsx or .xls files are supported.' })
      return
    }

    setUploading(true)
    setAlert(null)
    setLastResult(null)
    setErrorsExpanded(false)

    const fd = new FormData()
    fd.append('file', file)

    try {
      const res = await fetch('/api/uploads', { method: 'POST', body: fd })
      const data = await res.json()

      if (res.status === 409) {
        setAlert({ type: 'warning', text: data.message ?? 'Duplicate file – already imported.' })
      } else if (!res.ok) {
        setAlert({ type: 'error', text: data.error ?? 'Upload failed.' })
      } else {
        const result = data as UploadResult
        setLastResult(result)
        const { rows_inserted, rows_skipped_duplicates, rows_failed } = result.summary
        setAlert({
          type: rows_failed > 0 ? 'warning' : 'success',
          text: `"${result.upload.filename}" processed: ${rows_inserted} inserted, ${rows_skipped_duplicates} duplicate${rows_skipped_duplicates !== 1 ? 's' : ''} skipped, ${rows_failed} failed.`,
        })
        fetchUploads()
      }
    } catch {
      setAlert({ type: 'error', text: 'Network error – upload failed.' })
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFile(file)
  }

  const alertColors = {
    success: 'bg-green-50 border-green-300 text-green-800',
    error: 'bg-red-50 border-red-300 text-red-800',
    warning: 'bg-amber-50 border-amber-300 text-amber-800',
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Upload Excel Files</h1>
        <p className="text-slate-500 mt-1">
          Upload Microsoft Forms Excel exports (.xlsx / .xls). Duplicate files and rows are
          automatically detected and skipped.
        </p>
      </div>

      {/* Drop zone */}
      <div
        className={`border-2 border-dashed rounded-xl p-12 text-center transition-colors cursor-pointer ${
          dragOver
            ? 'border-blue-400 bg-blue-50'
            : 'border-slate-300 bg-white hover:border-blue-300 hover:bg-slate-50'
        }`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={onFileChange}
        />
        {uploading ? (
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-slate-600 font-medium">Processing file&hellip;</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="w-14 h-14 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 text-3xl select-none">
              &#8679;
            </div>
            <div>
              <p className="text-slate-700 font-semibold">
                Drop an Excel file here, or click to browse
              </p>
              <p className="text-slate-400 text-sm mt-1">Supports .xlsx and .xls files</p>
            </div>
          </div>
        )}
      </div>

      {/* Alert banner */}
      {alert && (
        <div className={`border rounded-lg px-4 py-3 text-sm ${alertColors[alert.type]}`}>
          {alert.text}
        </div>
      )}

      {/* Row-error details panel – collapsible */}
      {lastResult && lastResult.row_errors.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-amber-200 overflow-hidden">
          <button
            onClick={() => setErrorsExpanded((v) => !v)}
            className="w-full flex items-center justify-between px-6 py-4 text-left hover:bg-amber-50 transition-colors"
          >
            <span className="font-semibold text-amber-800">
              {lastResult.row_errors.length} row error
              {lastResult.row_errors.length !== 1 ? 's' : ''} detected
              {lastResult.row_errors.length >= 50 ? ' (first 50 shown)' : ''}
            </span>
            <span className="text-amber-600 text-sm font-medium">
              {errorsExpanded ? '▲ Hide' : '▼ Show'}
            </span>
          </button>

          {errorsExpanded && (
            <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {lastResult.row_errors.map((msg, i) => (
                <li key={i} className="px-6 py-2 text-xs font-mono text-red-700 bg-red-50">
                  {msg}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Upload history table */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800">Upload History</h2>
        </div>
        {uploads.length === 0 ? (
          <div className="px-6 py-12 text-center text-slate-400">No uploads yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 uppercase text-xs tracking-wide">
                <tr>
                  <th className="text-left px-6 py-3">File</th>
                  <th className="text-left px-6 py-3">Uploaded</th>
                  <th className="text-right px-6 py-3">Total</th>
                  <th className="text-right px-6 py-3">Inserted</th>
                  <th className="text-right px-6 py-3">Dupes</th>
                  <th className="text-right px-6 py-3">Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {uploads.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-3 font-medium text-slate-800 max-w-xs truncate">
                      {u.filename}
                    </td>
                    <td className="px-6 py-3 text-slate-500 whitespace-nowrap">
                      {new Date(u.uploaded_at).toLocaleString()}
                    </td>
                    <td className="px-6 py-3 text-right text-slate-600">{u.rows_total}</td>
                    <td className="px-6 py-3 text-right text-green-600 font-medium">
                      {u.rows_inserted}
                    </td>
                    <td className="px-6 py-3 text-right text-amber-600">
                      {u.rows_skipped_duplicates}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <span
                        className={
                          u.rows_failed > 0 ? 'text-red-500 font-medium' : 'text-slate-400'
                        }
                      >
                        {u.rows_failed}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
