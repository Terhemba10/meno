"use client";

import { Card, CardHeader } from "@/components/ui";
import { WalletPanel } from "@/components/setup/panels";

export function WalletCard({ address, balance }: { address: string; balance: number }) {
  return (
    <Card>
      <CardHeader title="Add funds" />
      <WalletPanel done onDone={() => {}} address={address} balance={balance} />
    </Card>
  );
}
