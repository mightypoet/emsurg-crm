import { NextRequest, NextResponse } from "next/server";
import { savePartyMapping } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      tally_party_name?: string;
      crm_institute_name?: string | null;
    };
    if (!body.tally_party_name) {
      return NextResponse.json({ error: "tally_party_name is required" }, { status: 400 });
    }
    const mapping = await savePartyMapping(body.tally_party_name, body.crm_institute_name ?? null);
    return NextResponse.json({ mapping });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save party mapping" },
      { status: 500 }
    );
  }
}
