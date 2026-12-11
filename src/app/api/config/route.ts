import { NextRequest, NextResponse } from "next/server";
import { createConfigItem, listConfigItems } from "@/lib/queries";
import { ConfigCategory } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const category = req.nextUrl.searchParams.get("category") as ConfigCategory | null;
    const includeInactive = req.nextUrl.searchParams.get("includeInactive") === "true";
    const items = await listConfigItems(category || undefined, includeInactive);
    return NextResponse.json({ items });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load config items" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { category, name } = body as {
      category: ConfigCategory;
      name: string;
    };
    if (!category || !name) {
      return NextResponse.json({ error: "category and name are required" }, { status: 400 });
    }
    const item = await createConfigItem(category, name);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create config item";
    const status = msg.includes("Duplicate") ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
