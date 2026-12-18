export function purchaseActionLines(order, action) {
  if (!order || order.status === 'CANCELLED') return []
  return (order.line_items || []).map((line) => {
    const returned = (order.returns || []).filter((entry) => entry.itemId === line.itemId)
      .reduce((sum, entry) => sum + Number(entry.quantity || 0), 0)
    const delivered = Number(line.quantityDelivered || 0)
    const available = action === 'receive' ? Number(line.quantityOrdered || 0) - delivered : delivered - returned
    return { ...line, returned, available }
  }).filter((line) => line.available > 0)
}
