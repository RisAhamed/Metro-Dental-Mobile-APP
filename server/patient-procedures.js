// Completed procedures are individual lines in a treatment plan.
export function completedPatientProcedures(plans) {
  return plans.flatMap((plan) => (plan.procedures || []).filter((line) => line.status === 'COMPLETED').map((line) => ({
    ...line, plan_id: plan.plan_id, plan_title: plan.title, clinic_id: plan.clinic_id, date: line.completedAt || null,
  }))).sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
}
