import ClinicDocumentHeader from './ClinicDocumentHeader'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Capacitor } from '@capacitor/core'
import toast from 'react-hot-toast'
import ClinicPrint from './ClinicPrint'
import { dateIST } from './kit'

export function PrescriptionDocument({ prescription: rx, patient = {}, clinicName }) {
  const medicines = rx.medicines || []
  return <div style={{ fontFamily: 'Arial, sans-serif', color: '#172554', background: 'white' }}>
    <ClinicDocumentHeader />
    <p style={{ marginTop: 12, fontSize: 13 }}>{rx.clinic_name || clinicName || ''}</p>
    {rx.clinic_address && <p style={{ fontSize: 12 }}>{rx.clinic_address}</p>}
    {(rx.clinic_phone || rx.clinic_email) && <p style={{ fontSize: 12 }}>{[rx.clinic_phone, rx.clinic_email].filter(Boolean).join(' - ')}</p>}
    <section style={{ margin: '16px 0', fontSize: 13 }}>
      <p>Doctor: {rx.doctor_name || '—'} · Date: {dateIST(rx.date)}</p>
      <p>Prescription: {rx.prescription_id || 'Draft'}</p>
      <p>Patient: {rx.patient_name || patient.name || '—'} · ID: {rx.patient_id || patient.patient_id || '—'}</p>
      <p>Age: {rx.patient_age ?? patient.age ?? '—'} · Gender: {rx.patient_gender || patient.gender || '—'} · Phone: {rx.patient_phone || patient.primary_phone || '—'}</p>
    </section>
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, color: '#111827' }}>
      <thead><tr>{['#', 'Medicine', 'Strength', 'Duration', 'M / Noon / Night', 'Food'].map((h) => <th key={h} style={{ border: '1px solid #94a3b8', padding: 6, textAlign: 'left' }}>{h}</th>)}</tr></thead>
      <tbody>{medicines.map((m, i) => <tr key={i}>{[i + 1, m.drugName, [m.strength, m.strengthUnit].filter(Boolean).join(' '),
        [m.duration, m.durationUnit].filter(Boolean).join(' '), [m.morning, m.noon, m.night].some((v) => v != null && v !== '')
          ? [m.morning, m.noon, m.night].map((v) => v === '' || v == null ? '—' : v).join(' / ') : m.legacyFrequency || '—', m.beforeAfterFood].map((v, j) =>
        <td key={j} style={{ border: '1px solid #94a3b8', padding: 6 }}>{v || '—'}</td>)}</tr>)}</tbody>
    </table>
    {(rx.notes || medicines.some((m) => m.instruction)) && <section style={{ marginTop: 16, fontSize: 13 }}><strong>Notes</strong>
      {medicines.filter((m) => m.instruction).map((m, i) => <p key={i}>{m.drugName}: {m.instruction}</p>)}
      {rx.notes && <p style={{ whiteSpace: 'pre-wrap' }}>{rx.notes}</p>}
    </section>}
    <p style={{ marginTop: 36, textAlign: 'right', fontSize: 13 }}>{rx.has_digital_signature && rx.doctor_name && <><strong>{rx.doctor_name}</strong><br /></>}____________________<br />Doctor’s signature</p>
  </div>
}

export function PrescriptionActions({ prescription, patient, clinicName }) {
  const [downloading, setDownloading] = useState(false)
  const [capture, setCapture] = useState(false)
  const documentRef = useRef(null)
  useEffect(() => {
    if (!capture || !documentRef.current) return
    let cancelled = false
    const generate = async () => {
      try {
        const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
        const canvas = await html2canvas(documentRef.current, { scale: 2, backgroundColor: '#ffffff' })
        if (cancelled) return
        const pdf = new jsPDF('p', 'mm', 'a4')
        const width = 190, height = 277, sliceHeight = Math.floor(canvas.width * height / width)
        for (let y = 0, page = 0; y < canvas.height; y += sliceHeight, page++) {
          const slice = document.createElement('canvas')
          slice.width = canvas.width
          slice.height = Math.min(sliceHeight, canvas.height - y)
          slice.getContext('2d').drawImage(canvas, 0, y, slice.width, slice.height, 0, 0, slice.width, slice.height)
          if (page) pdf.addPage()
          pdf.addImage(slice.toDataURL('image/png'), 'PNG', 10, 10, width, slice.height * width / slice.width)
        }
        const filename = (prescription.prescription_id || 'prescription').replace(/[^\w-]/g, '_') + '.pdf'
        if (Capacitor.isNativePlatform()) {
          const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
          const path = Date.now() + '-' + filename
          const file = await Filesystem.writeFile({ path, data: pdf.output('datauristring').split(',')[1], directory: Directory.Cache })
          await Share.share({ title: 'Prescription PDF', url: file.uri })
        } else pdf.save(filename)
      } catch { if (!cancelled) toast.error('Could not create the PDF. Please try again.') }
      finally { if (!cancelled) { setCapture(false); setDownloading(false) } }
    }
    generate()
    return () => { cancelled = true }
  }, [capture, prescription])
  const doc = <PrescriptionDocument prescription={prescription} patient={patient} clinicName={clinicName} />
  return <div className="flex flex-wrap gap-2">
    <ClinicPrint label="Print">{doc}</ClinicPrint>
    <button className="btn-outline btn-sm" disabled={downloading} onClick={() => { setDownloading(true); setCapture(true) }}>{downloading ? 'Preparing PDF...' : 'Download PDF'}</button>
    {capture && createPortal(<div aria-hidden="true" style={{ position: 'fixed', left: -10000, top: 0, width: 760, padding: 24, background: 'white' }} ref={documentRef}>{doc}</div>, document.body)}
  </div>
}
