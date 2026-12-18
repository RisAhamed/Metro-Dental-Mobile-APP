// Older prescriptions store dosage information in drugs instead of medicines.
export function prescriptionMedicines(medicines, drugs) {
  if (Array.isArray(medicines) && medicines.length) return medicines
  if (!Array.isArray(drugs)) return []
  const split = (value) => {
    const raw = String(value || '').trim()
    const match = /^(\d+(?:\.\d+)?)\s*([a-zA-Zµμ/%]+)?$/.exec(raw)
    return match ? [match[1], match[2] || ''] : [raw, '']
  }
  return drugs.map((d) => {
    const [strength, strengthUnit] = split(d.dosage)
    const [duration, durationUnit] = split(d.duration)
    const frequency = String(d.frequency || '').trim()
    const parts = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(frequency)
    return { drugName: d.drugName || '', strength, strengthUnit, duration, durationUnit,
      morning: parts?.[1] || '', noon: parts?.[2] || '', night: parts?.[3] || '', beforeAfterFood: '', instruction: d.instructions || '',
      ...(!parts && frequency ? { legacyFrequency: frequency } : {}) }
  })
}
