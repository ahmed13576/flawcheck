import { Text, View, StyleSheet } from "@react-pdf/renderer";
import type { ReportSignOff } from "@/lib/report/session-snapshot";
import { ENTERED_SIGN_OFF_COPY } from "@/lib/report/content";
import { noPdfHyphenation, wrapPdfText } from "@/lib/report/pdf-text-layout";

const fields = [["name", "Name"], ["certification", "Certification"], ["date", "Date"], ["signature", "Signature"]] as const;
const styles = StyleSheet.create({
  heading: { fontSize: 10, fontWeight: 700, marginTop: 8, marginBottom: 4 },
  note: { fontSize: 8, lineHeight: 1.25 },
  grid: { flexDirection: "row", marginTop: 2 },
  label: { fontSize: 8, color: "#444444" },
  value: { fontSize: 9, lineHeight: 1.25 },
});

/** Preserve delimiters and bound each labeled block, including blank lines.
 * Server-validated fields contain at most 200 characters. At full width a
 * six-line block also has room for ordinary automatic word wrapping. */
function parts(value: string): string[] {
  const lines = value.match(/[^\r\n]*(?:\r\n|[\r\n]|$)/g)?.filter(Boolean) ?? [];
  const result: string[] = [];
  for (let index = 0; index < lines.length; index += 6) result.push(lines.slice(index, index + 6).join(""));
  return result.length ? result : [""];
}

export function PdfSignOff({ signOff }: { signOff: ReportSignOff | null }) {
  const compact = Object.values(signOff ?? {}).every(value => value.length <= 80 && !/[\r\n]/.test(value));
  return (
    <View wrap={!compact}>
      <View wrap={false} minPresenceAhead={40}>
        <Text style={styles.heading}>Inspector sign-off</Text>
        <Text style={styles.note}>{ENTERED_SIGN_OFF_COPY}</Text>
      </View>
      {compact ? (
        <View style={styles.grid}>
          {fields.map(([field, label]) => (
            <View key={field} style={{ width: "25%", paddingRight: 4 }}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.value} hyphenationCallback={noPdfHyphenation}>{wrapPdfText(signOff?.[field] ?? "", 16)}</Text>
            </View>
          ))}
        </View>
      ) : fields.flatMap(([field, label]) => parts(wrapPdfText(signOff?.[field] ?? "", 60)).map((part, index) => (
        <View key={`${field}-${index}`} wrap={false} style={{ marginTop: 4 }}>
          <Text style={styles.label}>{index ? `${label} (continued)` : label}</Text>
          <Text style={styles.value} hyphenationCallback={noPdfHyphenation}>{part}</Text>
        </View>
      )))}
    </View>
  );
}
