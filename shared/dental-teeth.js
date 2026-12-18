const range = (start, end) => Array.from({ length: Math.abs(end - start) + 1 }, (_, i) => start + i * (end >= start ? 1 : -1))

export const DENTAL_TEETH = {
  adult: [ [...range(18, 11), ...range(21, 28)], [...range(48, 41), ...range(31, 38)] ],
  child: [ [...range(55, 51), ...range(61, 65)], [...range(85, 81), ...range(71, 75)] ],
}

export function isFullMouth(selected, mode) {
  return DENTAL_TEETH[mode].flat().every((tooth) => selected.includes(String(tooth)))
}

export function toggleFullMouth(selected, mode) {
  const teeth = DENTAL_TEETH[mode].flat().map(String)
  return isFullMouth(selected, mode) ? selected.filter((t) => !teeth.includes(t)) : [...new Set([...selected, ...teeth])]
}
