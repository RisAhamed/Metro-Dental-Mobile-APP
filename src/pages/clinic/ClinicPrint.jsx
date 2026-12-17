import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

export default function ClinicPrint({ children, label = 'Print / Save PDF' }) {
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    if (!printing) return
    const done = () => setPrinting(false)
    window.addEventListener('afterprint', done)
    const timer = setTimeout(() => window.print(), 50)
    return () => { clearTimeout(timer); window.removeEventListener('afterprint', done) }
  }, [printing])
  return <>
    <button type="button" className="btn-outline btn-sm" onClick={() => setPrinting(true)}>{label}</button>
    {printing && createPortal(<div className="clinic-print-document">{children}</div>, document.body)}
  </>
}
