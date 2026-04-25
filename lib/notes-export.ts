import { PDFDocument } from "pdf-lib";
import sharp from "sharp";

const A4_WIDTH_PX = 2480;
const A4_HEIGHT_PX = 3508;
const PAGE_MARGIN_PX = 140;
const IMAGE_SPACING_PX = 24;
const CONTENT_WIDTH_PX = A4_WIDTH_PX - PAGE_MARGIN_PX * 2;
const CONTENT_HEIGHT_PX = A4_HEIGHT_PX - PAGE_MARGIN_PX * 2;
const PX_TO_PT = 72 / 300;
const MAX_FILE_COUNT = 80;
const MAX_TOTAL_BYTES = 250 * 1024 * 1024;
const TRIM_THRESHOLD = 10;

const SUPPORTED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

export type ScreenshotSummary = {
  id: string;
  name: string;
  size: number;
  originalWidth: number;
  originalHeight: number;
  trimmedWidth: number;
  trimmedHeight: number;
  estimatedPages: number;
};

type PreparedScreenshot = ScreenshotSummary & {
  trimmedBuffer: Buffer;
};

type UploadedFile = {
  id: string;
  file: File;
};

function pxToPt(value: number) {
  return value * PX_TO_PT;
}

function sanitizeName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "notes";
}

function ensureSupportedImage(file: File) {
  if (!SUPPORTED_IMAGE_TYPES.has(file.type)) {
    throw new Error(`Unsupported image type for "${file.name}". Use PNG, JPG, or WEBP.`);
  }
}

async function prepareScreenshot(upload: UploadedFile): Promise<PreparedScreenshot> {
  ensureSupportedImage(upload.file);

  const sourceBuffer = Buffer.from(await upload.file.arrayBuffer());
  const normalizedBuffer = await sharp(sourceBuffer, { limitInputPixels: false })
    .rotate()
    .flatten({ background: "#ffffff" })
    .toBuffer();

  const originalMetadata = await sharp(normalizedBuffer).metadata();
  const originalWidth = originalMetadata.width ?? 0;
  const originalHeight = originalMetadata.height ?? 0;

  if (!originalWidth || !originalHeight) {
    throw new Error(`Could not read image dimensions for "${upload.file.name}".`);
  }

  const trimmedBuffer = await sharp(normalizedBuffer)
    .trim({ background: "#ffffff", threshold: TRIM_THRESHOLD })
    .toBuffer();
  const trimmedMetadata = await sharp(trimmedBuffer).metadata();

  const trimmedWidth = trimmedMetadata.width ?? originalWidth;
  const trimmedHeight = trimmedMetadata.height ?? originalHeight;
  const scaledHeight = Math.max(
    1,
    Math.round((CONTENT_WIDTH_PX / trimmedWidth) * trimmedHeight),
  );

  return {
    id: upload.id,
    name: upload.file.name,
    size: upload.file.size,
    originalWidth,
    originalHeight,
    trimmedWidth,
    trimmedHeight,
    estimatedPages: Math.max(1, Math.ceil(scaledHeight / CONTENT_HEIGHT_PX)),
    trimmedBuffer,
  };
}

export function getDownloadName(files: File[]) {
  if (files.length === 1) {
    return `${sanitizeName(files[0].name.replace(/\.[^.]+$/, ""))}.pdf`;
  }

  return "merged-screenshot-notes.pdf";
}

export async function inspectScreenshots(files: UploadedFile[]) {
  validateUploads(files);
  const screenshots = await Promise.all(files.map(prepareScreenshot));

  return {
    screenshots: screenshots.map(({ trimmedBuffer: _trimmedBuffer, ...summary }) => summary),
    totals: {
      count: screenshots.length,
      bytes: screenshots.reduce((sum, screenshot) => sum + screenshot.size, 0),
      estimatedPages: screenshots.reduce(
        (sum, screenshot) => sum + screenshot.estimatedPages,
        0,
      ),
    },
  };
}

export async function buildNotesPdf(files: UploadedFile[]) {
  validateUploads(files);
  const screenshots = await Promise.all(files.map(prepareScreenshot));
  const pdfDoc = await PDFDocument.create();

  let page = pdfDoc.addPage([pxToPt(A4_WIDTH_PX), pxToPt(A4_HEIGHT_PX)]);
  let yOffsetPx = PAGE_MARGIN_PX;

  for (const screenshot of screenshots) {
    const resizedBuffer = await sharp(screenshot.trimmedBuffer)
      .resize({ width: CONTENT_WIDTH_PX })
      .jpeg({ quality: 92, mozjpeg: true })
      .toBuffer();
    const resizedMetadata = await sharp(resizedBuffer).metadata();
    const resizedHeight = resizedMetadata.height ?? 0;

    if (!resizedHeight) {
      throw new Error(`Could not resize "${screenshot.name}" for PDF export.`);
    }

    let top = 0;

    while (top < resizedHeight) {
      let remainingHeight = PAGE_MARGIN_PX + CONTENT_HEIGHT_PX - yOffsetPx;

      if (remainingHeight <= 0) {
        page = pdfDoc.addPage([pxToPt(A4_WIDTH_PX), pxToPt(A4_HEIGHT_PX)]);
        yOffsetPx = PAGE_MARGIN_PX;
        remainingHeight = CONTENT_HEIGHT_PX;
      }

      const chunkHeight = Math.min(remainingHeight, resizedHeight - top);
      const chunkBuffer = await sharp(resizedBuffer)
        .extract({
          left: 0,
          top,
          width: CONTENT_WIDTH_PX,
          height: chunkHeight,
        })
        .jpeg({ quality: 92, mozjpeg: true })
        .toBuffer();
      const chunkImage = await pdfDoc.embedJpg(chunkBuffer);

      page.drawImage(chunkImage, {
        x: pxToPt(PAGE_MARGIN_PX),
        y: pxToPt(A4_HEIGHT_PX - (yOffsetPx + chunkHeight)),
        width: pxToPt(CONTENT_WIDTH_PX),
        height: pxToPt(chunkHeight),
      });

      yOffsetPx += chunkHeight;
      top += chunkHeight;

      if (top < resizedHeight) {
        page = pdfDoc.addPage([pxToPt(A4_WIDTH_PX), pxToPt(A4_HEIGHT_PX)]);
        yOffsetPx = PAGE_MARGIN_PX;
      }
    }

    if (yOffsetPx > PAGE_MARGIN_PX) {
      yOffsetPx += IMAGE_SPACING_PX;
      if (yOffsetPx > PAGE_MARGIN_PX + CONTENT_HEIGHT_PX) {
        page = pdfDoc.addPage([pxToPt(A4_WIDTH_PX), pxToPt(A4_HEIGHT_PX)]);
        yOffsetPx = PAGE_MARGIN_PX;
      }
    }
  }

  return pdfDoc.save();
}

export function parseUploads(formData: FormData) {
  const files = formData
    .getAll("files")
    .filter((entry): entry is File => typeof entry !== "string" && entry.size > 0);

  return files.map((file, index) => ({
    id: formData.getAll("ids")[index]?.toString() ?? `${index}`,
    file,
  }));
}

function validateUploads(files: UploadedFile[]) {
  if (!files.length) {
    throw new Error("Add at least one screenshot before exporting.");
  }

  if (files.length > MAX_FILE_COUNT) {
    throw new Error(`Too many screenshots. The current limit is ${MAX_FILE_COUNT} files.`);
  }

  const totalBytes = files.reduce((sum, upload) => sum + upload.file.size, 0);

  if (totalBytes > MAX_TOTAL_BYTES) {
    throw new Error("The selected screenshots are too large for one export batch.");
  }
}
