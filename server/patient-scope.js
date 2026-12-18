// A patient can attend a clinic other than the one where they registered.
export function patientClinicScope(parameter, alias = 'patients') {
  return `(${alias}.registered_clinic_id = ANY(${parameter}::text[]) OR
    EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id=${alias}.patient_id AND a.clinic_id=ANY(${parameter}::text[])) OR
    EXISTS (SELECT 1 FROM visits v WHERE v.patient_id=${alias}.patient_id AND v.clinic_id=ANY(${parameter}::text[])))`
}
