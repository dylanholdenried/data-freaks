/** Shown on every page of the demo site so nobody mistakes it for a real store. */
export default function DemoBanner() {
  return (
    <div
      role="note"
      className="sticky top-0 z-50 w-full bg-amber-400 px-4 py-1.5 text-center text-xs font-semibold text-amber-950"
    >
      Demo environment · sample data only · changes are erased every night
    </div>
  );
}
