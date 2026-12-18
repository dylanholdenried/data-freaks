import type { Metadata } from "next";

// Browser tab title for this page (the root layout adds " · DealerACQ").
export const metadata: Metadata = {
  title: { default: "Profit Center · Compare stores", template: "%s · DealerACQ" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
