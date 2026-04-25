import { NextResponse } from "next/server";

import { inspectScreenshots, parseUploads } from "@/lib/notes-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const uploads = parseUploads(formData);
    const inspection = await inspectScreenshots(uploads);

    return NextResponse.json(inspection);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not inspect the screenshots.",
      },
      { status: 400 },
    );
  }
}
