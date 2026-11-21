import Link from "next/link";

export default function SpikePage() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-8">
      <h1 className="text-2xl font-semibold">Reference experiment unavailable</h1>
      <p>This early streaming experiment no longer generates model responses. Use the inspection workspace for calculations and optional draft explanations.</p>
      <Link href="/" className="underline">Open inspection workspace</Link>
    </main>
  );
}
