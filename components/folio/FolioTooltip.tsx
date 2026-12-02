import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export interface TooltipPayload {
  category: string;
  value: string;
  subtitle?: string;
}

interface TooltipState extends TooltipPayload {
  visible: boolean;
  x: number;
  y: number;
}

interface FolioTooltipContextValue {
  showTooltip: (payload: TooltipPayload, x: number, y: number) => void;
  moveTooltip: (x: number, y: number) => void;
  hideTooltip: () => void;
  announce: (message: string) => void;
}

const FolioTooltipContext = createContext<FolioTooltipContextValue | null>(null);

export function FolioTooltipProvider({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    category: "",
    value: "",
    subtitle: "",
  });
  const [liveMessage, setLiveMessage] = useState("");

  const clampPosition = (rawX: number, rawY: number) => {
    if (typeof window === "undefined") return { x: rawX, y: rawY };
    const maxW = window.innerWidth - 280;
    const maxH = window.innerHeight - 120;
    return {
      x: Math.max(12, Math.min(rawX + 14, maxW)),
      y: Math.max(52, Math.min(rawY + 14, maxH)),
    };
  };

  const showTooltip = useCallback((payload: TooltipPayload, rawX: number, rawY: number) => {
    const pos = clampPosition(rawX, rawY);
    setTip({ visible: true, x: pos.x, y: pos.y, ...payload });
  }, []);

  const moveTooltip = useCallback((rawX: number, rawY: number) => {
    const pos = clampPosition(rawX, rawY);
    setTip((prev) => (prev.visible ? { ...prev, x: pos.x, y: pos.y } : prev));
  }, []);

  const hideTooltip = useCallback(() => {
    setTip((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  }, []);

  const announce = useCallback((message: string) => {
    setLiveMessage(message);
  }, []);

  const actions = useMemo(
    () => ({ showTooltip, moveTooltip, hideTooltip, announce }),
    [showTooltip, moveTooltip, hideTooltip, announce],
  );

  return (
    <FolioTooltipContext.Provider value={actions}>
      {children}
      <div
        id="tt"
        role="tooltip"
        hidden={!tip.visible}
        style={{
          transform: `translate3d(${tip.x}px, ${tip.y}px, 0)`,
          opacity: tip.visible ? 1 : 0,
        }}
      >
        <div className="tt-cat">{tip.category}</div>
        <div className="tt-val num">{tip.value}</div>
        {tip.subtitle ? <div className="tt-sub">{tip.subtitle}</div> : null}
      </div>
      <div id="liveRegion" className="sr-only" aria-live="polite" aria-atomic="true">
        {liveMessage}
      </div>
    </FolioTooltipContext.Provider>
  );
}

export function useFolioTooltip(): FolioTooltipContextValue {
  const ctx = useContext(FolioTooltipContext);
  if (!ctx) {
    return {
      showTooltip: () => {},
      moveTooltip: () => {},
      hideTooltip: () => {},
      announce: () => {},
    };
  }
  return ctx;
}
