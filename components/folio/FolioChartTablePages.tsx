import { useState, type ReactNode } from "react";

const PAGE_SIZE = 40;

export function FolioChartTablePages({
  count, children,
}: {
  count: number;
  children: (start: number, end: number) => ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const last = Math.max(0, Math.ceil(count / PAGE_SIZE) - 1);
  const page = Math.min(index, last);
  const start = page * PAGE_SIZE;
  return (
    <>
      {last > 0 && (
        <div className="controls-row">
          <button type="button" className="seg-btn" aria-disabled={page === 0} onClick={() => { if (page > 0) setIndex(page - 1); }}>
            Previous data page
          </button>
          <span role="status">Page {page + 1} of {last + 1}</span>
          <button type="button" className="seg-btn" aria-disabled={page === last} onClick={() => { if (page < last) setIndex(page + 1); }}>
            Next data page
          </button>
        </div>
      )}
      {children(start, start + PAGE_SIZE)}
    </>
  );
}
