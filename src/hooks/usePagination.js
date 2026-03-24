/**
 * usePagination
 * A reusable hook that slices a local data array into pages.
 * Works with the existing localStorage-first architecture.
 * No Firebase reads are triggered by pagination itself.
 *
 * Usage:
 *   const { page, pageCount, goToNext, goToPrev, setPage, hasNext, hasPrev } = usePagination(allData, 20);
 */
import { useState, useMemo } from 'react';

const usePagination = (data = [], pageSize = 20) => {
  const [currentPage, setCurrentPage] = useState(1);

  const pageCount = useMemo(() => Math.max(1, Math.ceil(data.length / pageSize)), [data.length, pageSize]);

  // Clamp currentPage if data shrinks
  const safePage = Math.min(currentPage, pageCount);

  const page = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return data.slice(start, start + pageSize);
  }, [data, safePage, pageSize]);

  const goToNext = () => setCurrentPage(p => Math.min(p + 1, pageCount));
  const goToPrev = () => setCurrentPage(p => Math.max(p - 1, 1));
  const setPage = (n) => setCurrentPage(Math.max(1, Math.min(n, pageCount)));
  const reset = () => setCurrentPage(1);

  return {
    page,
    pageCount,
    currentPage: safePage,
    pageSize,
    goToNext,
    goToPrev,
    setPage,
    reset,
    hasNext: safePage < pageCount,
    hasPrev: safePage > 1,
    totalItems: data.length,
  };
};

export default usePagination;
