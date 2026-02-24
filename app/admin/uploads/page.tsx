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

export default function UploadsPage() {
  const [uploads, setUploads] = useState<Upload[]>([])
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const fetchUploads = useCallback(async () => {
    const res = await fetch('/api/uploads')
    if (res.ok) {
      const data = await res.json()
      setUploads(data)
    }
  }, [])

  useEffect(() => {
    fetchUploads()
  }, [fetchUploads])

  async function handleFile(file: File) {
    if (!file.name.endsWith('.xlsx') && !file.name.endsWith('.xls')) {
      setMessage({ type: 'error', text: 'Only .xlsx or .xls files are supported.' })
      return
    }

    setUploading(true)
    setMessage(null)

    const fd = new FormData()
    fd.append('file', file)

    try {
      const res = await fetch('/api/uploads', { method: 'POST', body: fd })
      const data = await res.json()

      if (res.status === 409) {
        setMessage({ type: 'warning', text: data.message ?? 'Duplicate file – already imported.' })
      } else if (!res.ok) {
        setMessage({ type: 'error', text: data.error ?? 'Upload failed.' })
      } else {
        const u: Upload = data.upload
        setMessage({
          type: 'success',
          text: `Imported "${u.filename}": ${u.rows_inserted} inserted, ${u.rows_skipped_duplicates} duplicates skipped, ${u.rows_failed} failed.`,
        })
        fetchUploads()
      }
    } catch {
      setMessage({ type: 'error', text: 'Network error – upload failed.' })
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

  const msgColors = {
    success: 'bg-green-50 border-green-300 text-green-800',
    error: 'bg-red-50 border-red-300 text-red-800',
    warning: 'bg-amber-50 border-amber-300 text-amber-800',
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Upload Excel Files</h1>
        <p className="text-slate-500 mt-1">
          Upload Microsoft Forms Excel exports (.xlsx). Duplicate files and rows are automatically
          detected and skipped.
        </p>
      </div>

      {/* Upload drop zone */}
      <div
        className={`border-2 border-dashed rounded-xl p-12 text-center transition-colors cursor-pointer ${
          dragOver
            ? 'border-blue-400 bg-blue-50'
            : 'border-slate-300 bg-white hover:border-blue-300 hover:bg-slate-50'
        }`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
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
            <p className="text-slate-600 font-medium">Processing file...</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="w-14 h-14 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 text-2xl">
              &#8679;
            </div>
            <div>
              <p className="text-slate-700 font-semibold">Drop an Excel file here, or click to browse</p>
              <p className="text-slate-400 text-sm mt-1">Supports .xlsx and .xls files</p>
            </div>
          </div>
        )}
      </div>

      {/* Message */}
      {message && (
        <div className={`border rounded-lg px-4 py-3 text-sm ${msgColors[message.type]}`}>
          {message.text}
        </div>
      )}

      {/* Upload history */}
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
                    <td className="px-6 py-3 text-slate-500">
                      {new Date(u.uploaded_at).toLocaleString()}
                    </td>
                    <td className="px-6 py-3 text-right text-slate-600">{u.rows_total}</td>
                    <td className="px-6 py-3 text-right text-green-600 font-medium">{u.rows_inserted}</td>
                    <td className="px-6 py-3 text-right text-amber-600">{u.rows_skipped_duplicates}</td>
                    <td className="px-6 py-3 text-right text-red-500">{u.rows_failed}</td>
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
