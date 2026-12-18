import { useParams, Link } from 'react-router-dom'
import { useState } from 'react'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Spinner } from '../../components/ui'
import { Badge, Retry, dateIST } from './kit'
import DocumentActions from './DocumentActions'
import { InvoiceDocument } from './InvoiceDocument'
import { CorrectionForm, PaymentForm } from './PatientInvoices'

const money = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })

export default function InvoiceDetail() {
  const { invoiceId } = useParams()
  const state = useApi('/api/clinic/operations/invoices/' + encodeURIComponent(invoiceId))
  const { canClinical, isSuperAdmin, user } = useAuth()
  const [paying, setPaying] = useState(false)
  const [correcting, setCorrecting] = useState(false)
  if (state.error) return <Retry message={state.error} onRetry={state.reload} />
  if (state.loading || !state.data?.invoice) return <Spinner label="Loading invoice..." />
  const { invoice, patient, clinicName, creatorName, payments = [] } = state.data
  const doc = <InvoiceDocument invoice={invoice} patient={patient} clinicName={clinicName} creatorName={creatorName} />
  return <div className="space-y-4">
    <Link className="text-sm text-blue-700" to={`/clinic/patients/${invoice.patient_id}?tab=invoices`}>← Patient invoices</Link>
    <div className="flex flex-wrap items-center gap-2"><Badge>{invoice.payment_status}</Badge>
      <DocumentActions filename={invoice.invoice_number || invoiceId} label="Invoice PDF">{doc}</DocumentActions>
      {canClinical && (isSuperAdmin || user?.clinicIds.includes(invoice.clinic_id)) &&
        <><button className="btn-primary btn-sm" onClick={() => setPaying(true)}>Record payment</button>
          {Number(invoice.amount_paid) > 0 && <button className="btn-outline btn-sm" onClick={() => setCorrecting(true)}>Correct paid amount</button>}</>}
    </div>
    <div className="card overflow-x-auto p-4 sm:p-8">{doc}</div>
    <section className="card space-y-2 p-4">
      <h2 className="font-semibold">Payment history</h2>
      {payments.length ? payments.map((p) => <div key={p.payment_id} className="border-t py-2 text-sm">
        <strong>{money(p.amount)}</strong> · {dateIST(p.date)} · {p.recorded_by_name || '—'}
        {p.notes && <p>{p.notes}</p>}
      </div>) : <p className="text-sm text-gray-500">No linked payment records available.</p>}
    </section>
    {paying && <PaymentForm invoice={invoice} onClose={() => setPaying(false)} onSaved={() => { setPaying(false); state.reload() }} />}
    {correcting && <CorrectionForm invoice={invoice} onClose={() => setCorrecting(false)} onSaved={() => { setCorrecting(false); state.reload() }} />}
  </div>
}
