import { useState } from 'react'
import toast from 'react-hot-toast'
import api, { errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useAuth } from '../../context/AuthContext'
import { Modal, Spinner } from '../../components/ui'
import { Badge, Empty, Retry, dateIST } from './kit'
import ClinicPrint from './ClinicPrint'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')

export default function PatientInvoices({ patientId }) {
  const state = useApi('/api/clinic/patients/' + encodeURIComponent(patientId) + '/sections/invoices')
  const { canClinical } = useAuth()
  const [selected, setSelected] = useState(null)
  return <>
    <h2 className="mb-4 text-lg font-semibold">Invoices</h2>
    {state.error ? <Retry message={state.error} onRetry={state.reload} /> : state.loading ? <Spinner label="Loading invoices..." /> : !state.data?.records.length ? <Empty text="No invoices recorded." /> :
      <div className="space-y-3">{state.data.records.map((r) => <article key={r.invoice_id} className="card p-4">
        <div className="flex justify-between"><strong>{r.invoice_number}</strong><Badge>{r.payment_status}</Badge></div>
        <p className="text-sm text-gray-500">{dateIST(r.invoice_date)} · {r.clinic_id}</p>
        <ul className="my-2">{(r.procedures || []).map((p, i) => <li key={i} className="text-sm">{p.procedureName} × {p.qty}</li>)}</ul>
        <p>Total {money(r.grand_total)} · Paid {money(r.amount_paid)}</p>
        <ClinicPrint><h1>Metro Dental Clinic</h1><h2>Invoice {r.invoice_number}</h2>
          <p>Patient {patientId} · {dateIST(r.invoice_date)}</p>
          <table><thead><tr><th>Procedure</th><th>Quantity</th><th>Total</th></tr></thead><tbody>
            {(r.procedures || []).map((p,i) => <tr key={i}><td>{p.procedureName}</td><td>{p.qty}</td><td>{money(p.total)}</td></tr>)}
          </tbody></table><p>Total {money(r.grand_total)} · Paid {money(r.amount_paid)} · Due {money(Number(r.grand_total) - Number(r.amount_paid))}</p>
        </ClinicPrint>
        {canClinical && Number(r.grand_total) > Number(r.amount_paid) && <button className="btn-outline btn-sm mt-2" onClick={() => setSelected(r)}>Record payment</button>}
      </article>)}</div>}
    {selected && <PaymentForm invoice={selected} onClose={() => setSelected(null)} onSaved={() => { setSelected(null); state.reload() }} />}
  </>
}

function PaymentForm({ invoice, onClose, onSaved }) {
  const due = Math.round((Number(invoice.grand_total) - Number(invoice.amount_paid)) * 100) / 100
  const [amount, setAmount] = useState(due)
  const [mode, setMode] = useState('CASH')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault(); setBusy(true)
    try { await api.post('/api/clinic/operations/invoices/' + invoice.invoice_id + '/payment', { amount, mode, notes }); toast.success('Payment recorded'); onSaved() }
    catch (error) { toast.error(errorMessage(error)); setBusy(false) }
  }
  return <Modal title={'Payment · ' + invoice.invoice_number} onClose={onClose}><form className="space-y-3" onSubmit={save}>
    <p>Outstanding {money(due)}</p>
    <label className="block text-sm">Amount<input className="input" type="number" min=".01" max={due} step=".01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
    <label className="block text-sm">Mode<select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>{['CASH', 'GPAY', 'PAYTM', 'DEBIT_CARD', 'CREDIT_CARD', 'OTHER'].map((m) => <option key={m}>{m}</option>)}</select></label>
    <label className="block text-sm">Notes<input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
    <button className="btn-primary" disabled={busy}>Save payment</button>
  </form></Modal>
}
