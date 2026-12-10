import React from "react";
import { EmsurgApp } from "@/components/EmsurgApp";
import { listConfigItems, listInvoices } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [invoices, configItems] = await Promise.all([
    listInvoices(),
    listConfigItems(undefined, true),
  ]);

  return <EmsurgApp initialInvoices={invoices} initialConfigItems={configItems} />;
}
