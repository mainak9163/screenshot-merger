import { buildNotesPdf, getDownloadName, parseUploads } from "@/lib/notes-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const uploads = parseUploads(formData);
    const pdfBytes = await buildNotesPdf(uploads);
    const downloadName = getDownloadName(uploads.map((upload) => upload.file));

    return new Response(Buffer.from(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${downloadName}"`,
      },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not build the PDF export.",
      },
      { status: 400 },
    );
  }
}
