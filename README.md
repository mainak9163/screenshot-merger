# Screenshot Notes Merger

Turn long article screenshots into a clean, readable PDF.

## Problem It Solves

When you capture notes from websites, articles, or learning platforms, the screenshots are usually:

- very tall
- inconsistent in height
- surrounded by large white margins
- hard to merge into a readable PDF

If you simply place each screenshot on a PDF page, tall screenshots become tiny and unreadable. If you merge them into one long image, the result is awkward to print, share, or study from.

This app solves that by turning uploaded screenshots into a proper notes-style PDF.

## What The App Does

The app lets you:

- upload multiple screenshots
- reorder them before export
- reverse the current order in one click
- preview the queue
- export the screenshots into a readable PDF

During export, the backend:

- removes excess white margins
- normalizes images for PDF-safe processing
- scales content to fit the printable page width
- splits tall screenshots across multiple A4 pages
- returns a downloadable merged PDF

## Typical Use Cases

- saving article screenshots as revision notes
- converting online course pages into printable study material
- merging documentation screenshots into one readable file
- cleaning up screenshots captured from websites with narrow content columns

## Why This Approach Works Better

Instead of shrinking a full tall screenshot onto a single page, the app keeps the text readable by flowing tall content across multiple PDF pages.

That makes the final file much better for:

- reading
- printing
- sharing
- revising from a laptop, tablet, or phone

## Tech Stack

- Next.js App Router
- React
- Tailwind CSS
- `sharp` for image processing
- `pdf-lib` for PDF generation

## How It Works

### 1. Upload

Users add screenshots from the browser.

### 2. Inspect

The app sends the files to an inspection route to estimate page counts and prepare queue metadata.

### 3. Reorder

Users can move screenshots up, move them down, or reverse the full list.

### 4. Export

The export route rebuilds the images server-side and generates the final PDF.

## API Endpoints

### `POST /api/screenshots/inspect`

Accepts uploaded screenshots and returns:

- image metadata
- estimated PDF page counts
- queue totals

### `POST /api/screenshots/export`

Accepts uploaded screenshots in the chosen order and returns:

- a generated PDF file

## Project Structure

```text
app/
  api/
    screenshots/
      inspect/route.ts
      export/route.ts
  layout.tsx
  page.tsx
  globals.css

lib/
  notes-export.ts
```

## Local Development

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

## Production Build

```bash
npm run build
npm run start
```

## Notes

- The app is designed for screenshot-heavy study workflows.
- Export time depends on image size, image count, and screenshot height.
- Very large batches can take time because each image is processed and paginated before the PDF is returned.

## Current Behavior

The current version focuses on:

- readable PDF output
- clean ordering controls
- server-side image cleanup
- browser download fallback if auto-download does not start

## Possible Next Improvements

- drag-and-drop reordering
- folder upload support
- progress indicator for long exports
- automatic browser chrome/header trimming
- export presets such as compact, standard, and print-friendly

## Summary

Screenshot Notes Merger is built for one very specific workflow:

capture content from the web, clean it up, and turn it into a PDF that is actually pleasant to study from.
