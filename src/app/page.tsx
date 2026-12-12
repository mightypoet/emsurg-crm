import React from "react";
import { EmsurgApp } from "@/components/EmsurgApp";
import {
  listConfigItems,
  listDistributorDirectory,
  listInvoices,
  listPartyLedgerEntries,
  listPartyMappings,
  listTallyLedgers,
} from "@/lib/queries";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function HomePage() {
  const [
    invoices,
    configItems,
    tallyLedgers,
    partyMappings,
    distributorDirectory,
    partyLedgerEntries,
  ] = await Promise.all([
    listInvoices(),
    listConfigItems(undefined, true),
    listTallyLedgers(),
    listPartyMappings(),
    listDistributorDirectory(),
    listPartyLedgerEntries(),
  ]);

  return (
    <EmsurgApp
      initialInvoices={invoices}
      initialConfigItems={configItems}
      initialTallyLedgers={tallyLedgers}
      initialPartyMappings={partyMappings}
      initialDistributorDirectory={distributorDirectory}
      initialPartyLedgerEntries={partyLedgerEntries}
    />
  );
}
