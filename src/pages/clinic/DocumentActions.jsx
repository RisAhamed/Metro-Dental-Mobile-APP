import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Capacitor } from '@capacitor/core'
import toast from 'react-hot-toast'
import ClinicPrint from './ClinicPrint'

export default function DocumentActions({ children, filename, label = 'Download PDF' }) {
  const [capture, setCapture] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!capture || !ref.current) return
    let cancelled = false
    const generate = async () => {
      try {
        const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
        const canvas = await html2canvas(ref.current, { scale: 2, backgroundColor: '#ffffff' })
        if (cancelled) return
        const pdf = new jsPDF('p', 'mm', 'a4')
        const width = 190, sliceHeight = Math.floor(canvas.width * 277 / width)
        for (let y = 0, page = 0; y < canvas.height; y += sliceHeight, page++) {
          const slice = document.createElement('canvas')
          slice.width = canvas.width
          slice.height = Math.min(sliceHeight, canvas.height - y)
          slice.getContext('2d').drawImage(canvas, 0, y, slice.width, slice.height, 0, 0, slice.width, slice.height)
          if (page) pdf.addPage()
          pdf.addImage(slice.toDataURL('image/png'), 'PNG', 10, 10, width, slice.height * width / slice.width)
        }
        const name = (filename || 'document').replace(/[^\w-]/g, '_') + '.pdf'
        if (Capacitor.isNativePlatform()) {
          const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
          const file = await Filesystem.writeFile({ path: Date.now() + '-' + name, data: pdf.output('datauristring').split(',')[1], directory: Directory.Cache })
          await Share.share({ title: label, url: file.uri })
        } else pdf.save(name)
      } catch { if (!cancelled) toast.error('Could not create the PDF. Please try again.') }
      finally { if (!cancelled) setCapture(false) }
    }
    generate()
    return () => { cancelled = true }
  }, [capture, filename, label])
  return <>
    <ClinicPrint label="Print">{children}</ClinicPrint>
    <button className="btn-outline btn-sm" disabled={capture} onClick={() => setCapture(true)}>{capture ? 'Preparing PDF...' : label}</button>
    {capture && createPortal(<div aria-hidden="true" style={{ position: 'fixed', left: -10000, top: 0, width: 760, padding: 24, background: 'white' }} ref={ref}>{children}</div>, document.body)}
  </>
}
