/**
 * PDF-02 — compact vector CML severity matrix for the certified report.
 *
 * Renders the SAME pure geometry engine output as the web heatmap in a
 * space-efficient matrix form sized for PDF Page 1 (executive dashboard):
 * each CML is one color-coded cell of the uniform grid plus a one-line
 * count legend. Large registers (> 100 locations) stay graceful: cells
 * use a frame-aware register-order grid; every supplied CML is rendered.
 * SERVER module — no "use client".
 */
import React from "react";
import { PDF_BODY_FONTS, PDF_BOLD_FONTS } from "@/lib/report/pdf-fonts";
import { Svg, Rect, G, Text, View, StyleSheet } from "@react-pdf/renderer";
import { calcCmlHeatmapGeometry, type CmlHeatmapItem } from "@/lib/analytics/geometry";

const styles = StyleSheet.create({
  container: { marginVertical: 6 },
  header: { fontSize: 10, fontFamily: PDF_BOLD_FONTS, color: "#0f172a", marginBottom: 3 },
  legend: { fontSize: 8, fontFamily: PDF_BODY_FONTS, color: "#333333", marginTop: 2 },
});

export interface PdfHeatmapProps {
  cmls: CmlHeatmapItem[];
  width?: number;
  height?: number;
  title?: string;
}

export function PdfHeatmap({
  cmls,
  width = 300,
  height = 150,
  title = "Register-order CML severity matrix",
}: PdfHeatmapProps) {
  // Coordinates here describe reading order, never surveyed physical positions.
  const columns = Math.max(1, Math.min(cmls.length, Math.ceil(Math.sqrt(cmls.length * width / height))));
  const displayItems = cmls.map((item, index) => ({ ...item, x: index % columns + 1, y: Math.floor(index / columns) + 1 }));
  const geo = calcCmlHeatmapGeometry(displayItems, width, height);
  // The shared geometry centers its grid and gives cells a minimum size.
  // Expand the vector viewBox around that center when a dense grid exceeds the paper frame.
  const rows = Math.ceil(cmls.length / columns);
  const scale = Math.max(1, columns * geo.cellSize / width, rows * geo.cellSize / height);
  const viewWidth = width * scale;
  const viewHeight = height * scale;
  const counts = {
    accept: cmls.filter((c) => c.verdict === "accept").length,
    re_check: cmls.filter((c) => c.verdict === "re_check").length,
    reject: cmls.filter((c) => c.verdict === "reject").length,
  };

  return (
    <View style={styles.container} wrap={false}>
      <Text style={styles.header}>{title}</Text>
      <Svg
        width={width}
        height={height}
        viewBox={`${(width - viewWidth) / 2} ${(height - viewHeight) / 2} ${viewWidth} ${viewHeight}`}
      >
        {/* Cell fills — the severity matrix body */}
        {geo.items.map((item) => (
          <Rect
            key={`cell-${item.cmlId}`}
            x={item.pixelX - geo.cellSize / 2}
            y={item.pixelY - geo.cellSize / 2}
            width={geo.cellSize}
            height={geo.cellSize}
            fill={item.color}
            opacity={0.3}
          />
        ))}
        {/* Node dots — compact identity-free grid for page-1 density */}
        {geo.items.map((item) => (
          <G key={`dot-${item.cmlId}`}>
            <Rect
              x={item.pixelX - geo.cellSize * 0.18}
              y={item.pixelY - geo.cellSize * 0.18}
              width={geo.cellSize * 0.36}
              height={geo.cellSize * 0.36}
              fill={item.color}
            />
          </G>
        ))}
      </Svg>
      <Text style={styles.legend}>
        {`${counts.accept} Accept · ${counts.re_check} Re-check · ${counts.reject} Fail · ${cmls.length} locations`}
      </Text>
    </View>
  );
}
