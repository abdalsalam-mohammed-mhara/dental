import React from 'react';

/**
 * PaginationControls – reusable, RTL-friendly pagination bar.
 * Accepts the object returned by usePagination.
 */
const PaginationControls = ({
    currentPage,
    pageCount,
    goToNext,
    goToPrev,
    setPage,
    hasNext,
    hasPrev,
    totalItems,
    pageSize,
}) => {
    if (pageCount <= 1) return null; // No pagination needed

    // Show at most 5 page buttons around current
    const maxButtons = 5;
    let startPage = Math.max(1, currentPage - Math.floor(maxButtons / 2));
    let endPage = Math.min(pageCount, startPage + maxButtons - 1);
    if (endPage - startPage + 1 < maxButtons) {
        startPage = Math.max(1, endPage - maxButtons + 1);
    }

    const pages = [];
    for (let i = startPage; i <= endPage; i++) {
        pages.push(i);
    }

    return (
        <div style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '1rem 0',
            flexWrap: 'wrap',
        }}>
            {/* Info */}
            <span style={{ fontSize: '0.85rem', color: '#6c757d', marginLeft: '1rem' }}>
                عرض {((currentPage - 1) * pageSize) + 1} – {Math.min(currentPage * pageSize, totalItems)} من {totalItems}
            </span>

            {/* Previous */}
            <button
                className="btn btn-outline-primary btn-sm"
                onClick={goToPrev}
                disabled={!hasPrev}
                style={{ minWidth: 36 }}
            >
                <i className="fas fa-chevron-right"></i>
            </button>

            {/* Page numbers */}
            {pages.map(p => (
                <button
                    key={p}
                    className={`btn btn-sm ${p === currentPage ? 'btn-primary' : 'btn-outline-secondary'}`}
                    onClick={() => setPage(p)}
                    style={{ minWidth: 36 }}
                >
                    {p}
                </button>
            ))}

            {/* Next */}
            <button
                className="btn btn-outline-primary btn-sm"
                onClick={goToNext}
                disabled={!hasNext}
                style={{ minWidth: 36 }}
            >
                <i className="fas fa-chevron-left"></i>
            </button>
        </div>
    );
};

export default PaginationControls;
