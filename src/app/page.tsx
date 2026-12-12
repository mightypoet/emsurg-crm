import React from "react";
import { EmsurgApp } from "@/components/EmsurgApp";
import {
  listConfigAliases,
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
    configAliases,
    distributorDirectory,
    partyLedgerEntries,
  ] = await Promise.all([
    listInvoices(),
    listConfigItems(undefined, true),
    listTallyLedgers(),
    listPartyMappings(),
    listConfigAliases(),
    listDistributorDirectory(),
    listPartyLedgerEntries(),
  ]);

  return (
    <EmsurgApp
      initialInvoices={invoices}
      initialConfigItems={configItems}
      initialTallyLedgers={tallyLedgers}
      initialPartyMappings={partyMappings}
      initialConfigAliases={configAliases}
      initialDistributorDirectory={distributorDirectory}
      initialPartyLedgerEntries={partyLedgerEntries}
    />
  );
}
