import ClinicDocumentHeader from './ClinicDocumentHeader'
import { dateIST } from './kit'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })

export function InvoiceDocument({ invoice: i, patient, clinicName, creatorName }) {
  const due = Math.max(0, Number(i.grand_total) - Number(i.amount_paid))
  const cell = { border: '1px solid #94a3b8', padding: 6, textAlign: 'left' }
  return <div style={{ fontFamily: 'Arial, sans-serif', color: '#172554', background: 'white', fontSize: 13 }}>
    <ClinicDocumentHeader />
    <section style={{ margin: '16px 0' }}>
      <h2 style={{ fontSize: 20, fontWeight: 700 }}>Invoice {i.invoice_number}</h2>
      <p>Date: {dateIST(i.invoice_date)} · Status: {i.payment_status}</p>
      <p>Patient: {i.patient_name || patient?.name || '—'} · ID: {i.patient_id}</p>
      <p>Age: {patient?.age ?? '—'} · Gender: {patient?.gender || '—'} · Phone: {patient?.primary_phone || '—'}</p>
      <p>Clinic: {clinicName || i.clinic_id}</p>
      {creatorName && <p>Created by: {creatorName}</p>}
      {Number(i.amount_paid) > Number(i.grand_total) && <p>Patient credit: {money(Number(i.amount_paid) - Number(i.grand_total))}</p>}
    </section>
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>{['Procedure', 'Tooth', 'Qty', 'Unit cost', 'Discount', 'Total'].map((v) => <th key={v} style={{ ...cell, background: '#1f2937', color: 'white' }}>{v}</th>)}</tr></thead>
      <tbody>{(i.procedures || []).map((p, index) => <tr key={index} style={{ breakInside: 'avoid' }}>
        {[p.procedureName, (p.toothNumbers || []).join(', '), p.qty, money(p.unitCost), money(p.discount), money(p.total)]
          .map((v, j) => <td key={j} style={cell}>{v || '—'}</td>)}
      </tr>)}</tbody>
    </table>
    <section style={{ marginTop: 16, textAlign: 'right' }}>
      <p>Subtotal: {money(i.subtotal)}</p><p>Discount: {money(i.total_discount)}</p>
      <p><strong>Total: {money(i.grand_total)}</strong></p><p>Paid: {money(i.amount_paid)}</p><p>Due: {money(due)}</p>
    </section>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', marginTop: 40 }}>
      <span style={{ borderTop: '1px solid #94a3b8', paddingTop: 4 }}>Authorized Signature</span>
      <span style={{ border: '1px dashed #94a3b8', padding: 14 }}>Clinic Stamp</span>
    </div>
    <p style={{ textAlign: 'center', color: '#64748b', marginTop: 20 }}>This is a computer generated invoice · Thank you for visiting {clinicName || 'Metro Dental Clinic'}</p>
  </div>
}
