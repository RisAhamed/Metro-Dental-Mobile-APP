import { InvoiceDocument } from './InvoiceDocument'
import SectionPagination from './SectionPagination'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { Badge, Empty, Retry, dateIST } from './kit'
import DocumentActions from './DocumentActions'
import { InvoiceForm } from './TreatmentPlanWorkspace'
import { useClinic } from './ClinicContext'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')

export default function PatientInvoices({ patientId, patient }) {
  const { canClinical, isSuperAdmin, user } = useAuth()
  const [params] = useSearchParams()
  const invoiceId = params.get('invoice')
  const [page, setPage] = useState(1)
  const state = useApi('/api/clinic/patients/' + encodeURIComponent(patientId) + '/sections/invoices',
    invoiceId ? { invoice: invoiceId } : { page })
  const records = state.data?.records || []
  const [selected, setSelected] = useState(null)
  const [correction, setCorrection] = useState(null)
  if (params.get('create') === '1' && canClinical) return <PatientInvoiceComposer patientId={patientId} />
  return <>
    <div className="mb-4 flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">Invoices</h2>
      {canClinical && <Link className="btn-primary btn-sm" to={`/clinic/patients/${patientId}?tab=invoices&create=1`}>New invoice</Link>}</div>
    {invoiceId && <Link className="mb-3 inline-block text-blue-700" to={`/clinic/patients/${patientId}?tab=invoices`}>Show all invoices</Link>}
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading invoices..." /> : !records.length ? <Empty text="No matching invoices recorded." /> :
      <div className="space-y-3">{records.map((r) => <article key={r.invoice_id} className="card p-4">
        <div className="flex justify-between"><strong>{r.invoice_number}</strong><Badge>{r.payment_status}</Badge></div>
        <p className="text-sm text-gray-500">{dateIST(r.invoice_date)} · {r.clinic_id}</p>
        <ul className="my-2">{(r.procedures || []).map((p, i) => <li key={i} className="text-sm">{p.procedureName} × {p.qty}</li>)}</ul>
        <p>Total {money(r.grand_total)} · Paid {money(r.amount_paid)}</p>
        <Link className="mt-2 inline-block text-sm text-blue-700" to={`/clinic/invoices/${r.invoice_id}`}>Open invoice details</Link>
        <DocumentActions filename={r.invoice_number} label="Invoice PDF">
          <InvoiceDocument invoice={{ ...r, patient_id: r.patient_id || patientId }} patient={patient} clinicName={r.clinic_id} />
        </DocumentActions>
        {canClinical && (isSuperAdmin || user?.clinicIds.includes(r.clinic_id)) && <div className="mt-2 flex flex-wrap gap-2">
          <button className="btn-outline btn-sm" onClick={() => setSelected(r)}>Record payment</button>
          {Number(r.amount_paid) > 0 && <button className="btn-outline btn-sm" onClick={() => setCorrection(r)}>Correct paid amount</button>}
        </div>}
      </article>)}</div>}
    {!invoiceId && !state.loading && !state.error && <SectionPagination page={page} hasMore={state.data?.hasMore} onPage={setPage} label="Invoice pages" />}
    {selected && <PaymentForm invoice={selected} onClose={() => setSelected(null)} onSaved={() => { setSelected(null); state.reload() }} />}
    {correction && <CorrectionForm invoice={correction} onClose={() => setCorrection(null)} onSaved={() => { setCorrection(null); state.reload() }} />}
  </>
}

export function CorrectionForm({ invoice, onClose, onSaved }) {
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async (event) => {
    event.preventDefault(); setBusy(true)
    try {
      await api.post('/api/clinic/operations/invoices/' + encodeURIComponent(invoice.invoice_id) + '/payment-correction',
        { amountPaid: amount, expectedPaid: invoice.amount_paid, reason })
      toast.success('Payment corrected'); onSaved()
    } catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title={'Correct payment · ' + invoice.invoice_number} onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <p className="text-sm">Currently paid {money(invoice.amount_paid)}. The difference will be recorded as a negative payment.</p>
    <label className="block text-sm">Corrected paid amount<input className="input" type="number" min="0" max={Math.max(0, Number(invoice.amount_paid) - 0.01)} step=".01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
    <label className="block text-sm">Reason<textarea className="input" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
    <button className="btn-primary" disabled={busy || !reason.trim() || amount === ''}>Save correction</button>
  </form></Modal>
}

function PatientInvoiceComposer({ patientId }) {
  const navigate = useNavigate()
  const { clinics, clinicName } = useClinic()
  const plans = useApi('/api/clinic/patients/' + encodeURIComponent(patientId) + '/sections/treatment-plans')
  const [expanded, setExpanded] = useState('')
  const [selectedPlan, setSelectedPlan] = useState(null)
  const back = `/clinic/patients/${patientId}?tab=invoices`
  const rows = (plans.data?.records || []).filter((plan) => plan.procedures?.length)
  return <section className="space-y-4">
    <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">New invoice</h2><Link className="btn-outline btn-sm" to={back}>Back to invoices</Link></div>
    <p className="text-sm text-gray-600">Select a treatment plan, then choose the procedures to invoice.</p>
    {plans.error ? <Retry message={plans.error} onRetry={plans.reload} /> : plans.loading ? <Spinner label="Loading treatment plans..." /> :
      !rows.length ? <Empty text="No treatment plans with procedures found for this patient." /> : rows.map((plan) => {
        const available = plan.procedures.filter((_, i) => !(plan.linked_invoices || []).some((invoice) => invoice.indices.includes(i)))
        const canBill = clinics.some((clinic) => clinic.clinicId === plan.clinic_id)
        return <article className="card space-y-3 p-4" key={plan.plan_id}>
          <button className="w-full text-left" aria-expanded={expanded === plan.plan_id} onClick={() => setExpanded(expanded === plan.plan_id ? '' : plan.plan_id)}>
            <strong>{plan.title || 'Treatment plan'}</strong><span className="block text-sm text-gray-600">{plan.plan_id} · {clinicName(plan.clinic_id)} · {money(plan.grand_total)}</span>
          </button>
          {expanded === plan.plan_id && <>
            <ul className="space-y-1 text-sm">{plan.procedures.map((line, i) => <li key={i}>{line.procedureName} · {money(line.total)} {!(available.includes(line)) && <span className="text-gray-500">· Invoiced</span>}</li>)}</ul>
            {canBill ? <button className="btn-primary btn-sm" disabled={!available.length} onClick={() => setSelectedPlan(plan)}>Select procedures</button> : <p className="text-sm text-gray-500">This clinic is outside your assigned clinics.</p>}
          </>}
        </article>
      })}
    {selectedPlan && <InvoiceForm plan={selectedPlan} onClose={() => setSelectedPlan(null)} onSaved={(id) => navigate('/clinic/invoices/' + encodeURIComponent(id))} />}
  </section>
}

export function PaymentForm({ invoice, onClose, onSaved }) {
  const due = Math.max(0, Math.round((Number(invoice.grand_total) - Number(invoice.amount_paid)) * 100) / 100)
  const [amount, setAmount] = useState(due)
  const [allowCredit, setAllowCredit] = useState(false)
  const credit = Math.max(0, Math.round((Number(amount) - due) * 100) / 100)
  const [mode, setMode] = useState('CASH')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/invoices/' + invoice.invoice_id + '/payment', { amount, mode, notes, allowCredit }); toast.success('Payment recorded'); onSaved() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title={'Payment · ' + invoice.invoice_number} onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <p>Outstanding {money(due)}</p>
    <label className="block text-sm">Amount<input className="input" type="number" min=".01" max="99999999.99" step=".01" required value={amount} onChange={(e) => { setAmount(e.target.value); setAllowCredit(false) }} /></label>
    {credit > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allowCredit} onChange={(e) => setAllowCredit(e.target.checked)} required /> Save {money(credit)} as patient credit</label>}
    <label className="block text-sm">Mode<select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>{['CASH', 'GPAY', 'PAYTM', 'DEBIT_CARD', 'CREDIT_CARD', 'OTHER'].map((m) => <option key={m}>{m}</option>)}</select></label>
    <label className="block text-sm">Notes<input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
    <button className="btn-primary" disabled={busy}>Save payment</button>
  </form></Modal>
}
