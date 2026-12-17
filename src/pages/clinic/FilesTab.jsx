import { useRef, useState } from 'react'
import { Camera, FileText, Image as ImageIcon, Upload } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Empty, Field, Retry, dateIST } from './kit'

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']
const MAX = 10 * 1024 * 1024
const mb = (n) => `${(Number(n) / 1048576).toFixed(1)} MB`

function UploadModal({ patientId, file, tags, clinicId, onClose, onDone }) {
  const [picked, setPicked] = useState([])
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const upload = async () => {
    setBusy(true)
    try {
      // 1) get a short-lived upload link  2) send the file straight to storage  3) record it
      const { data } = await api.post(`/api/clinic/patients/${encodeURIComponent(patientId)}/files/presign`, { fileType: file.type, fileSize: file.size, fileName: file.name, clinicId })
      let res
      try {
        res = await fetch(data.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })
      } catch {
        throw new Error('Upload was blocked. The storage bucket needs a CORS rule for this website (see README).')
      }
      if (!res.ok) throw new Error(`Upload failed (${res.status}). Please try again.`)
      await api.post(`/api/clinic/patients/${encodeURIComponent(patientId)}/files`, { key: data.key, fileName: file.name, clinicId, tags: picked, notes })
      toast.success('File uploaded')
      onDone()
    } catch (e) {
      toast.error(e.message && !e.response ? e.message : errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <Modal title="Add file" onClose={busy ? () => {} : onClose}>
      <p className="text-sm font-medium">{file.name}</p>
      <p className="mb-4 text-xs text-ink-500">{mb(file.size)}</p>
      {tags.length > 0 && (
        <div className="mb-4">
          <span className="label">Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => {
              const on = picked.includes(t.name)
              return <button key={t.id} type="button" onClick={() => setPicked(on ? picked.filter((x) => x !== t.name) : [...picked, t.name])} className={`rounded-full px-3 py-1.5 text-sm ${on ? 'bg-primary text-white' : 'bg-secondary'}`}>{t.name}</button>
            })}
          </div>
        </div>
      )}
      <Field label="Notes"><textarea className="input" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <button className="btn-primary mt-4 w-full" disabled={busy} onClick={upload}>{busy ? 'Uploading...' : 'Upload'}</button>
    </Modal>
  )
}

export default function FilesTab({ patientId }) {
  const { canClinical } = useAuth()
  const { clinicId } = useClinic()
  const files = useApi(`/api/clinic/patients/${encodeURIComponent(patientId)}/files`)
  const tags = useApi('/api/clinic/lists/file-tags')
  const [chosen, setChosen] = useState(null)
  const [confirm, setConfirm] = useState('')
  const cameraRef = useRef(null)
  const pickRef = useRef(null)

  const onPick = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!ALLOWED.includes(f.type)) return toast.error('Please choose a photo (JPG, PNG, WebP, HEIC) or a PDF')
    if (f.size > MAX) return toast.error('File is too large (max 10 MB)')
    setChosen(f)
  }
  const view = async (id) => {
    try {
      const { data } = await api.get(`/api/clinic/files/${id}/url`)
      window.open(data.url, '_blank', 'noopener')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  const remove = async (id) => {
    try {
      await api.delete(`/api/clinic/files/${id}`)
      setConfirm('')
      files.reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  if (files.loading && !files.data) return <Spinner label="Loading files..." />
  if (files.error && !files.data) return <Retry message={files.error} onRetry={files.reload} />

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <button className="btn-primary" onClick={() => cameraRef.current?.click()}><Camera size={16} /> Take photo</button>
        <button className="btn-outline" onClick={() => pickRef.current?.click()}><Upload size={16} /> Choose file</button>
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
      <input ref={pickRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" className="hidden" onChange={onPick} />

      {files.data.files.length === 0 ? <Empty text="No files or X-rays yet." /> : (
        <ul className="space-y-2">
          {files.data.files.map((f) => (
            <li key={f.file_id} className="card p-3.5">
              <div className="flex items-start gap-3">
                {f.file_type === 'application/pdf' ? <FileText size={22} className="mt-0.5 shrink-0 text-ink-500" /> : <ImageIcon size={22} className="mt-0.5 shrink-0 text-ink-500" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{f.file_name}</p>
                  <p className="text-xs text-ink-500">{dateIST(f.created_at)} · {mb(f.file_size)} · {f.uploaded_by_name}</p>
                  {f.tags?.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{f.tags.map((t) => <span key={t} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs">{t}</span>)}</div>}
                  {f.notes && <p className="mt-1.5 text-sm">{f.notes}</p>}
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <button className="btn-outline btn-sm" onClick={() => view(f.file_id)}>View</button>
                {canClinical && (confirm === f.file_id
                  ? <button className="btn-danger btn-sm" onClick={() => remove(f.file_id)}>Tap again to delete</button>
                  : <button className="btn-ghost btn-sm" onClick={() => setConfirm(f.file_id)}>Delete</button>)}
              </div>
            </li>
          ))}
        </ul>
      )}
      {chosen && <UploadModal patientId={patientId} file={chosen} tags={tags.data?.items || []} clinicId={clinicId} onClose={() => setChosen(null)} onDone={() => { setChosen(null); files.reload() }} />}
    </>
  )
}
