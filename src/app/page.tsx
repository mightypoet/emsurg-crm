import React from "react";
import { EmsurgApp } from "@/components/EmsurgApp";
import {
  listConfigItems,
  listInvoices,
  listPartyMappings,
  listTallyLedgers,
} from "@/lib/queries";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function HomePage() {
  const [invoices, configItems, tallyLedgers, partyMappings] = await Promise.all([
    listInvoices(),
    listConfigItems(undefined, true),
    listTallyLedgers(),
    listPartyMappings(),
  ]);

  return (
    <EmsurgApp
      initialInvoices={invoices}
      initialConfigItems={configItems}
      initialTallyLedgers={tallyLedgers}
      initialPartyMappings={partyMappings}
    />
  );
}
