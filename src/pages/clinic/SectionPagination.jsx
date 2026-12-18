export default function SectionPagination({ page, hasMore, onPage, label = 'Patient records pages' }) {
  if (page === 1 && !hasMore) return null
  return <nav aria-label={label} className="my-4 flex items-center justify-between gap-3">
    <button type="button" className="btn-outline btn-sm" disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button>
    <span className="text-sm text-gray-600">Page {page}</span>
    <button type="button" className="btn-outline btn-sm" disabled={!hasMore} onClick={() => onPage(page + 1)}>Next</button>
  </nav>
}
