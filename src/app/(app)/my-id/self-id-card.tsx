"use client";

import { useState } from "react";
import { Card, CardHeader } from "@/components/ui";
import { SelfPanel } from "@/components/setup/panels";

export function SelfIdCard() {
  const [done, setDone] = useState(false);
  return (
    <Card>
      <CardHeader title="Verify with Self" sub="Re-verify, or switch documents. Takes about a minute." />
      <SelfPanel done={done} onDone={() => setDone(true)} />
    </Card>
  );
}
