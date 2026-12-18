import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { Camera, FileText, Image as ImageIcon, Upload } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { useClinic } from './ClinicContext'
import { Empty, Field, Retry, dateIST } from './kit'
import SectionPagination from './SectionPagination'
import { PATIENT_FILE_TYPES, PATIENT_FILE_MAX_BYTES as MAX, PATIENT_FILE_ACCEPT } from '../../../shared/patient-files'

const mb = (n) => `${(Number(n) / 1048576).toFixed(1)} MB`

export async function openPatientFile(path, params = {}) {
  if (Capacitor.isNativePlatform()) {
    try {
      const { data } = await api.get(path, { params })
      const response = await fetch(data.url)
      if (!response.ok) throw new Error('Could not retrieve the file')
      const blob = await response.blob()
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.onerror = reject
        reader.readAsDataURL(blob)
      })
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
      const name = String(data.fileName || 'patient-file').replace(/[^a-zA-Z0-9._-]/g, '_')
      const file = await Filesystem.writeFile({ path: `${Date.now()}-${name}`, data: base64, directory: Directory.Cache })
      await Share.share({ title: name, url: file.uri })
    } catch (e) { toast.error(e.response ? errorMessage(e) : 'Could not open or share this file') }
    return
  }
  const popup = window.open('about:blank', '_blank')
  if (!popup) { toast.error('Allow pop-ups to open this file'); return }
  popup.opener = null
  try {
    const { data } = await api.get(path, { params })
    popup.location.replace(data.url)
  } catch (e) { popup.close(); toast.error(errorMessage(e)) }
}

export function UploadModal({ patientId, file, clinicId, visitId, onClose, onDone }) {
  const { clinics } = useClinic()
  const [selectedClinic, setSelectedClinic] = useState(clinicId)
  const [selectedVisit, setSelectedVisit] = useState(visitId || '')
  const [visitPage, setVisitPage] = useState(1)
  const [selectedVisitLabel, setSelectedVisitLabel] = useState(visitId || '')
  const tags = useApi('/api/clinic/lists/file-tags', { clinicId: selectedClinic }, { enabled: Boolean(selectedClinic) })
  const visits = useApi('/api/clinic/patients/' + encodeURIComponent(patientId) + '/visit-options',
    { clinicId: selectedClinic, page: visitPage }, { enabled: !visitId && Boolean(selectedClinic) })
  const [picked, setPicked] = useState([])
  const [notes, setNotes] = useState('')
  const [newTag, setNewTag] = useState('')
  const [addingTag, setAddingTag] = useState(false)
  const [busy, setBusy] = useState(false)
  const addTag = async () => {
    if (!newTag.trim()) return
    setAddingTag(true)
    try {
      const { data } = await api.post('/api/clinic/lists/file-tags', { name: newTag.trim(), clinicId: selectedClinic })
      setPicked((old) => [...new Set([...old, data.name])]); setNewTag(''); tags.reload()
    } catch (e) { toast.error(errorMessage(e)) }
    finally { setAddingTag(false) }
  }

  const upload = async () => {
    setBusy(true)
    try {
      // 1) get a short-lived upload link  2) send the file straight to storage  3) record it
      const { data } = await api.post(`/api/clinic/patients/${encodeURIComponent(patientId)}/files/presign`, { fileType: file.type, fileSize: file.size, fileName: file.name, clinicId: selectedClinic })
      let res
      try {
        res = await fetch(data.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })
      } catch {
        throw new Error('Upload was blocked. The storage bucket needs a CORS rule for this website (see README).')
      }
      if (!res.ok) throw new Error(`Upload failed (${res.status}). Please try again.`)
      await api.post(`/api/clinic/patients/${encodeURIComponent(patientId)}/files`, { key: data.key, fileName: file.name, clinicId: selectedClinic, visitId: selectedVisit || undefined, tags: picked, notes })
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
      <Field label="Clinic"><select className="input" disabled={Boolean(visitId)} value={selectedClinic} onChange={(e) => { setSelectedClinic(e.target.value); setSelectedVisit(''); setSelectedVisitLabel(''); setVisitPage(1); setPicked([]) }}>
        {clinics.map((c) => <option key={c.clinicId} value={c.clinicId}>{c.name}</option>)}</select></Field>
      {!visitId && <Field label="Associate with session (optional)"><select className="input" value={selectedVisit} onChange={(e) => { setSelectedVisit(e.target.value); setSelectedVisitLabel(e.target.selectedOptions[0]?.textContent || '') }}>
        <option value="">No session</option>{selectedVisit && !(visits.data?.visits || []).some((v) => v.visit_id === selectedVisit) && <option value={selectedVisit}>{selectedVisitLabel}</option>}{(visits.data?.visits || []).map((v) =>
          <option key={v.visit_id} value={v.visit_id}>{dateIST(v.visit_date)} · {v.visit_id} · {v.status}</option>)}</select></Field>}
      {!visitId && !visits.loading && !visits.error && <SectionPagination page={visitPage} hasMore={visits.data?.hasMore} onPage={setVisitPage} label="Session options pages" />}
      {!visitId && visits.error && <Retry message={visits.error} onRetry={visits.reload} />}
      <div className="my-3">
      {(tags.data?.items || []).length > 0 && (
        <div className="mb-4">
          <span className="label">Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {tags.data.items.map((t) => {
              const on = picked.includes(t.name)
              return <button key={t.id} type="button" aria-pressed={on} disabled={!on && picked.length >= 10} onClick={() => setPicked(on ? picked.filter((x) => x !== t.name) : [...picked, t.name])} className={`rounded-full px-3 py-1.5 text-sm ${on ? 'bg-primary text-white' : 'bg-secondary'}`}>{t.name}</button>
            })}
          </div>
        </div>
      )}
      {tags.error && <Retry message={tags.error} onRetry={tags.reload} />}
      <div className="mt-2 flex gap-2"><input className="input min-w-0" placeholder="New tag name" maxLength={120} value={newTag} onChange={(e) => setNewTag(e.target.value)} />
        <button type="button" className="btn-outline btn-sm" disabled={addingTag || !newTag.trim()} onClick={addTag}>Add tag</button></div></div>
      <Field label="Notes"><textarea className="input" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <button className="btn-primary mt-4 w-full" disabled={busy || !selectedClinic} onClick={upload}>{busy ? 'Uploading...' : 'Upload'}</button>
    </Modal>
  )
}

function FilePreview({ file, onClose }) {
  const path = '/api/clinic/files/' + encodeURIComponent(file.file_id) + '/url'
  const state = useApi(path)
  return <Modal wide title={file.file_name} onClose={onClose}>
    {state.loading ? <Spinner label="Loading file..." /> : state.error ? <Retry message={state.error} onRetry={state.reload} /> : <>
      {file.file_type?.startsWith('image/') && <img src={state.data.url} alt={file.file_name} className="mx-auto max-h-[60dvh] max-w-full object-contain" />}
      {file.file_type === 'application/pdf' && <iframe title={file.file_name} src={state.data.url} className="h-[60dvh] w-full border" />}
      {!file.file_type?.startsWith('image/') && file.file_type !== 'application/pdf' && <p className="text-sm">Download this document to open it.</p>}
      <div className="mt-3 flex flex-wrap gap-2"><button className="btn-outline btn-sm" onClick={() => openPatientFile(path)}>Open separately</button>
        <button className="btn-primary btn-sm" onClick={() => openPatientFile(path, { download: '1' })}>Download</button></div>
    </>}
  </Modal>
}

function FileThumbnail({ file, onOpen }) {
  const element = useRef(null)
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState(false)
  const image = file.file_type?.startsWith('image/')
  const state = useApi('/api/clinic/files/' + encodeURIComponent(file.file_id) + '/url', {}, { enabled: Boolean(image && visible) })
  useEffect(() => {
    if (!image || !element.current) return undefined
    if (!('IntersectionObserver' in window)) { setVisible(true); return undefined }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setVisible(true); observer.disconnect() } })
    observer.observe(element.current)
    return () => observer.disconnect()
  }, [image])
  return <button ref={element} type="button" onClick={onOpen} aria-label={'View ' + file.file_name}
    className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded border bg-secondary text-ink-500">
    {image && state.data?.url && !failed ? <img src={state.data.url} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} /> :
      file.file_type === 'application/pdf' ? <FileText size={28} /> : <ImageIcon size={28} />}
  </button>
}

export default function FilesTab({ patientId }) {
  const { canClinical, role, isSuperAdmin, user } = useAuth()
  const canUpload = canClinical || role === 'RECEPTIONIST'
  const { clinicId } = useClinic()
  const [filterTag, setFilterTag] = useState('')
  const [page, setPage] = useState(1)
  const [legacyPage, setLegacyPage] = useState(1)
  const files = useApi(`/api/clinic/patients/${encodeURIComponent(patientId)}/files`, { page, legacyPage, tag: filterTag || undefined })
  const [chosen, setChosen] = useState(null)
  const [preview, setPreview] = useState(null)
  const [confirm, setConfirm] = useState('')
  const cameraRef = useRef(null)
  const pickRef = useRef(null)

  const onPick = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!PATIENT_FILE_TYPES[f.type]) return toast.error('Unsupported file type. Choose an image, PDF, Word or Excel file.')
    if (!f.size || f.size > MAX) return toast.error('Choose a non-empty file up to 10 MB')
    setChosen(f)
  }
  const view = (id, download = false) => openPatientFile(`/api/clinic/files/${encodeURIComponent(id)}/url`, download ? { download: '1' } : {})
  const remove = async (id) => {
    try {
      await api.delete(`/api/clinic/files/${id}`)
      setConfirm('')
      files.reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  const legacyFiles = files.data?.legacyFiles || []
  const openLegacy = (file, download = false) => openPatientFile('/api/clinic/visits/' + encodeURIComponent(file.visit.visit_id) + '/file-url',
    { key: file.fileId, ...(download ? { download: '1' } : {}) })
  const removeLegacy = async (file) => {
    try {
      await api.delete('/api/clinic/visits/' + encodeURIComponent(file.visit.visit_id) + '/file', { params: { key: file.fileId } })
      setConfirm(''); files.reload()
    } catch (e) { toast.error(errorMessage(e)) }
  }

  if (files.loading && !files.data) return <Spinner label="Loading files..." />
  if (files.error && !files.data) return <Retry message={files.error} onRetry={files.reload} />
  const allTags = files.data?.tags || []
  const visible = files.data?.files || []

  return (
    <>
      {canUpload && <div className="mb-3 grid grid-cols-2 gap-3">
        <button className="btn-primary" onClick={() => cameraRef.current?.click()}><Camera size={16} /> Take photo</button>
        <button className="btn-outline" onClick={() => pickRef.current?.click()}><Upload size={16} /> Choose file</button>
      </div>}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
      <input ref={pickRef} type="file" accept={PATIENT_FILE_ACCEPT} className="hidden" onChange={onPick} />
      {!!allTags.length && <Field label="Filter by tag"><select className="input mb-3" value={filterTag} onChange={(e) => { setFilterTag(e.target.value); setPage(1); setLegacyPage(1) }}>
        <option value="">All files</option>{allTags.map((tag) => <option key={tag}>{tag}</option>)}</select></Field>}

      {files.data.files.length === 0 && !legacyFiles.length ? <Empty text="No matching files or X-rays." /> : (
        <ul className="space-y-2">
          {visible.map((f) => (
            <li key={f.file_id} className="card p-3.5">
              <div className="flex items-start gap-3">
                <FileThumbnail key={f.file_id} file={f} onOpen={() => setPreview(f)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{f.file_name}</p>
                  <p className="text-xs text-ink-500">{dateIST(f.created_at)} · {mb(f.file_size)} · {f.uploaded_by_name}</p>
                  {f.visit_id && <Link className="text-xs text-blue-700" to={'/clinic/visits/' + encodeURIComponent(f.visit_id)}>Session {f.visit_id}</Link>}
                  {f.tags?.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{f.tags.map((t) => <span key={t} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs">{t}</span>)}</div>}
                  {f.notes && <p className="mt-1.5 text-sm">{f.notes}</p>}
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <button className="btn-outline btn-sm" onClick={() => setPreview(f)}>View</button>
                <button className="btn-outline btn-sm" onClick={() => view(f.file_id, true)}>Download</button>
                {canClinical && (isSuperAdmin || user?.clinicIds.includes(f.clinic_id)) && (confirm === f.file_id
                  ? <button className="btn-danger btn-sm" onClick={() => remove(f.file_id)}>Tap again to delete</button>
                  : <button className="btn-ghost btn-sm" onClick={() => setConfirm(f.file_id)}>Delete</button>)}
              </div>
            </li>
          ))}
        </ul>
      )}
      <SectionPagination page={page} hasMore={files.data.hasMore} onPage={setPage} label="Uploaded file pages" />
      {!filterTag && legacyFiles.map((file) => <article className="card mt-2 space-y-2 p-4" key={file.visit.visit_id + ':' + file.fileId}>
        <strong>{file.fileName}</strong><p className="text-xs text-ink-500">Visit {file.visit.visit_id} · {dateIST(file.visit.visit_date)}</p>
        <div className="flex gap-2"><button className="btn-outline btn-sm" onClick={() => openLegacy(file)}>View</button>
          <button className="btn-outline btn-sm" onClick={() => openLegacy(file, true)}>Download</button>
          {canClinical && (isSuperAdmin || user?.clinicIds.includes(file.visit.clinic_id)) && file.visit.status !== 'COMPLETED' && <button className="btn-ghost btn-sm" onClick={() => confirm === file.fileId ? removeLegacy(file) : setConfirm(file.fileId)}>{confirm === file.fileId ? 'Confirm delete' : 'Delete'}</button>}</div>
      </article>)}
      {!filterTag && <SectionPagination page={legacyPage} hasMore={files.data.legacyHasMore} onPage={setLegacyPage} label="Session file pages" />}
      {chosen && <UploadModal patientId={patientId} file={chosen} clinicId={clinicId} onClose={() => setChosen(null)} onDone={() => { setChosen(null); files.reload() }} />}
      {preview && <FilePreview file={preview} onClose={() => setPreview(null)} />}
    </>
  )
}
