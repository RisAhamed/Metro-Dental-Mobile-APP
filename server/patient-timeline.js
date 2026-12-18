const hasValue = (v) => v != null && v !== ''
const hasVitals = (v) => v && Object.values(v).some(hasValue)

// Timeline entries retain their source IDs so the UI can open the underlying record.
export function buildPatientTimeline(sources) {
  const entries = []
  const add = (kind, id, date, clinic_id, details = {}) => {
    if (id && date && !Number.isNaN(new Date(date).getTime())) entries.push({ kind, id, date, clinic_id, details })
  }
  for (const a of sources.appointments || []) add('Appointment', a.appointment_id, a.appointment_date, a.clinic_id, {
    doctor: a.doctor_name, category: a.category_name, status: a.status, duration: a.duration_minutes, walkIn: a.is_walk_in, token: a.token_number,
  })
  for (const v of sources.visits || []) {
    const doctors = (v.doctors_involved || []).map((d) => d.doctorName).filter(Boolean)
    add('Visit', v.visit_id, v.visit_date, v.clinic_id, { type: v.visit_type, status: v.status, doctors })
    if (hasVitals(v.vital_signs)) add('Vital signs', v.visit_id, v.visit_date, v.clinic_id, { vitals: v.vital_signs, doctors })
    if ([v.chief_complaint, v.diagnosis, v.treatment_given, v.additional_notes].some(hasValue))
      add('Visit notes', v.visit_id, v.visit_date, v.clinic_id, { complaint: v.chief_complaint, diagnosis: v.diagnosis,
        treatment: v.treatment_given, notes: v.additional_notes, injection: v.injection_given, doctors })
    if (Number(v.treatment_cost) > 0) add('Visit billing', v.visit_id, v.visit_date, v.clinic_id, {
      total: Number(v.treatment_cost), paid: Number(v.amount_paid || 0), status: v.payment_status,
    })
  }
  for (const p of sources.plans || []) {
    add('Treatment plan', p.plan_id, p.created_at, p.clinic_id, { title: p.title, status: p.status,
      count: (p.procedures || []).length, total: Number(p.grand_total || 0) })
    for (const line of p.procedures || []) if (line.status === 'COMPLETED')
      add('Procedure', p.plan_id, line.completedAt || p.updated_at || p.created_at, p.clinic_id, {
        name: line.procedureName, teeth: line.isFullMouth ? 'Full mouth' : (line.toothNumbers || []).join(', '),
        total: line.total, discount: line.discount, doctor: line.completedByName, notes: line.notes, plan: p.title,
      })
  }
  for (const n of sources.notes || []) add('Clinical note', n.note_id, n.date, n.clinic_id, { doctor: n.doctor_name, notes: n.notes,
    complaints: n.chief_complaints, diagnoses: n.diagnoses, observations: n.observations, investigations: n.investigations })
  for (const r of sources.prescriptions || []) add('Prescription', r.prescription_id, r.date, r.clinic_id, { doctor: r.doctor_name })
  for (const i of sources.invoices || []) add('Invoice', i.invoice_id, i.invoice_date, i.clinic_id, {
    number: i.invoice_number, total: i.grand_total, paid: i.amount_paid, status: i.payment_status,
  })
  for (const p of sources.payments || []) add('Payment', p.payment_id, p.date, p.clinic_id, {
    amount: p.amount, mode: p.mode, recordedBy: p.recorded_by_name, notes: p.notes,
  })
  for (const f of sources.files || []) add('File', f.file_id, f.created_at, f.clinic_id, { name: f.file_name, type: f.file_type })
  return entries.sort((a, b) => new Date(b.date) - new Date(a.date))
}
