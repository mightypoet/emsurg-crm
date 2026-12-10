import { NextRequest, NextResponse } from "next/server";
import {
  executeAnalyticsIntent,
  interpretQuestionWithGemini,
  parseQuestionDeterministically,
} from "@/lib/aiAnalytics";
import { listConfigItems, listInvoices } from "@/lib/queries";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      question?: string;
      history?: { role: string; text: string }[];
    };

    const question = body.question?.trim();
    if (!question) {
      return NextResponse.json({ error: "Please enter a question for EMSURG AI." }, { status: 400 });
    }

    const [invoices, configItems] = await Promise.all([
      listInvoices(),
      listConfigItems(undefined, false),
    ]);

    const geminiIntent = await interpretQuestionWithGemini(
      question,
      body.history ?? [],
      invoices,
      configItems
    );

    const intent = geminiIntent ?? parseQuestionDeterministically(question, invoices, configItems);
    const engine = geminiIntent ? "gemini" : "deterministic";
    const result = executeAnalyticsIntent(invoices, intent, engine);

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to analyze CRM data" },
      { status: 500 }
    );
  }
}
