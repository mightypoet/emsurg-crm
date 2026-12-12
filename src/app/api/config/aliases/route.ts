import { NextRequest, NextResponse } from "next/server";
import { ResolverCategory } from "@/lib/normalize";
import { listConfigAliases, saveConfigAliases } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const aliases = await listConfigAliases();
    return NextResponse.json({ aliases });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load config aliases" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      aliases?: { category: ResolverCategory; raw_name: string; canonical_name: string }[];
      alias?: { category: ResolverCategory; raw_name: string; canonical_name: string };
    };
    const list = Array.isArray(body.aliases)
      ? body.aliases
      : body.alias
      ? [body.alias]
      : [];
    if (list.length === 0) {
      return NextResponse.json({ error: "No config aliases provided" }, { status: 400 });
    }
    const result = await saveConfigAliases(list);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save config aliases" },
      { status: 500 }
    );
  }
}
