import { useState, type ReactNode } from "react";

export interface FolioFigureCaptionProps {
  figureNumber: string;
  title: string;
  sourceNote: string;
  children?: ReactNode;
}

export function FolioFigureCaption({
  figureNumber,
  title,
  sourceNote,
  children,
}: FolioFigureCaptionProps) {
  const [tableOpen, setTableOpen] = useState(false);

  return (
    <div>
      <figcaption className="fig-caption">
        <div className="fig-meta">
          <span className="micro-upper">{`FIG. ${figureNumber}`}</span>
          <span className="fig-text">{title}</span>
          <span className="mono-meta">{sourceNote}</span>
        </div>
        {children ? (
          <button
            type="button"
            className="fig-table-btn"
            aria-expanded={tableOpen}
            onClick={() => setTableOpen((prev) => !prev)}
          >
            {tableOpen ? "Hide data table ↑" : "Show data table ↓"}
          </button>
        ) : null}
      </figcaption>
      {children && tableOpen ? <div className="fig-table-wrap">{children}</div> : null}
    </div>
  );
}
