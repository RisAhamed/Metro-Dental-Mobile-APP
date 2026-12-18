// Defaults match the reference drug catalog's OD, BD and TDS conventions.
export function drugFrequencyDefaults(value) {
  const raw = String(value || '').trim()
  const named = { OD: ['1', '0', '0'], BD: ['1', '0', '1'], TDS: ['1', '1', '1'] }
  const match = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(raw)
  const parts = named[raw.toUpperCase()] || match?.slice(1)
  return parts ? { morning: parts[0], noon: parts[1], night: parts[2] } : raw ? { legacyFrequency: raw } : {}
}

// Selecting a catalog suggestion updates only defaults actually supplied by it.
export function applyDrugSuggestion(medicine, drug) {
  const frequency = drugFrequencyDefaults(drug.default_frequency)
  const hasFrequency = Object.keys(frequency).length > 0
  return {
    ...medicine,
    drugName: drug.name,
    strength: drug.default_strength || medicine.strength || '',
    strengthUnit: drug.default_strength_unit || medicine.strengthUnit || 'mg',
    duration: drug.default_duration || medicine.duration || '',
    durationUnit: drug.default_duration_unit || medicine.durationUnit || 'day',
    ...(hasFrequency ? { morning: '', noon: '', night: '', legacyFrequency: '', ...frequency } : {}),
  }
}
