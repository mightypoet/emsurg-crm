import { NextRequest, NextResponse } from "next/server";
import {
  DistributorDirectoryInput,
  listDistributorDirectory,
  upsertDistributorDirectory,
} from "@/lib/queries";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const items = await listDistributorDirectory();
    return NextResponse.json({ items, entries: items });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load distributor directory" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      items?: DistributorDirectoryInput[];
      entries?: DistributorDirectoryInput[];
      item?: DistributorDirectoryInput;
      entry?: DistributorDirectoryInput;
    };
    const list = Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.entries)
      ? body.entries
      : body.item
      ? [body.item]
      : body.entry
      ? [body.entry]
      : [];
    if (list.length === 0) {
      return NextResponse.json({ error: "No distributor directory entries provided" }, { status: 400 });
    }
    const result = await upsertDistributorDirectory(list);
    const all = await listDistributorDirectory();
    const insertedNames = new Set(list.map((l) => l.party_name.trim().toLowerCase()));
    const matched = all.filter((e) => insertedNames.has(e.party_name.trim().toLowerCase()));
    return NextResponse.json({ ...result, items: matched, entries: matched }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save distributor directory" },
      { status: 500 }
    );
  }
}
