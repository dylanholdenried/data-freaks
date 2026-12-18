"use client";

import { useRouter } from "next/navigation";
import { StoreFilter, type StoreOption } from "@/components/ui/StoreFilter";

/** Store picker for the backtest page: each choice reloads with ?store=. */
export default function BacktestStoreFilter({
  stores,
  value,
}: {
  stores: StoreOption[];
  value: string;
}) {
  const router = useRouter();
  return (
    <StoreFilter
      stores={stores}
      value={value}
      allLabel="All stores"
      onChange={(id) => router.push(`?store=${encodeURIComponent(id)}`)}
    />
  );
}
