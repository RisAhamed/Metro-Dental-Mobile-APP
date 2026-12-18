// Insert a lookup into the focused row, leaving other entries intact.
export function applyClinicalOption(values, name, focusedIndex = null) {
  const items = [...(values?.length ? values : [''])]
  const selected = String(name || '').trim()
  if (!selected) return items
  const target = Number.isInteger(focusedIndex) && focusedIndex >= 0 && focusedIndex < items.length
    ? focusedIndex : items.findIndex((item) => !String(item || '').trim())
  if (target >= 0) items[target] = selected
  else items.push(selected)
  if (items.at(-1)?.trim()) items.push('')
  return items
}
