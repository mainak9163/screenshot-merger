"use client";

import { startTransition, useEffect, useRef, useState } from "react";

type ScreenshotAnalysis = {
  id: string;
  name: string;
  size: number;
  originalWidth: number;
  originalHeight: number;
  trimmedWidth: number;
  trimmedHeight: number;
  estimatedPages: number;
};

type InspectionResponse = {
  screenshots: ScreenshotAnalysis[];
  totals: {
    count: number;
    bytes: number;
    estimatedPages: number;
  };
  error?: string;
};

type ScreenshotItem = {
  id: string;
  file: File;
  previewUrl: string;
  analysis?: ScreenshotAnalysis;
};

type DownloadState = {
  fileName: string;
  url: string;
};

function fileFingerprint(file: File) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

async function parseJsonSafely(response: Response) {
  try {
    return (await response.json()) as InspectionResponse;
  } catch {
    return null;
  }
}

export default function Home() {
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlsRef = useRef<string[]>([]);
  const [items, setItems] = useState<ScreenshotItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(
    "Add your screenshots to get started.",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [downloadState, setDownloadState] = useState<DownloadState | null>(null);

  useEffect(() => {
    return () => {
      for (const url of previewUrlsRef.current) {
        URL.revokeObjectURL(url);
      }

      if (downloadState?.url) {
        URL.revokeObjectURL(downloadState.url);
      }
    };
  }, [downloadState]);

  const estimatedPages = items.reduce(
    (sum, item) => sum + (item.analysis?.estimatedPages ?? 0),
    0,
  );

  async function inspectFiles(newItems: ScreenshotItem[]) {
    if (!newItems.length) {
      return;
    }

    setIsInspecting(true);
    setErrorMessage(null);

    try {
      const formData = new FormData();

      for (const item of newItems) {
        formData.append("files", item.file);
        formData.append("ids", item.id);
      }

      const response = await fetch("/api/screenshots/inspect", {
        method: "POST",
        body: formData,
      });
      const payload = await parseJsonSafely(response);

      if (!response.ok || !payload) {
        throw new Error(payload?.error ?? "Could not analyze the screenshots.");
      }

      startTransition(() => {
        setItems((currentItems) =>
          currentItems.map((item) => ({
            ...item,
            analysis: payload.screenshots.find((result) => result.id === item.id),
          })),
        );
        setStatusMessage(
          `${payload.totals.count} screenshots ready.`,
        );
      });
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not analyze the screenshots.",
      );
    } finally {
      setIsInspecting(false);
    }
  }

  async function addFiles(fileList: FileList | File[]) {
    const nextFiles = Array.from(fileList);

    if (!nextFiles.length) {
      return;
    }

    const knownFingerprints = new Set(items.map((item) => fileFingerprint(item.file)));
    const freshItems = nextFiles
      .filter((file) => !knownFingerprints.has(fileFingerprint(file)))
      .map((file, index) => ({
        id: `${fileFingerprint(file)}-${Date.now()}-${index}`,
        file,
        previewUrl: URL.createObjectURL(file),
      }));

    if (!freshItems.length) {
      setStatusMessage("Those screenshots are already added.");
      return;
    }

    previewUrlsRef.current.push(...freshItems.map((item) => item.previewUrl));

    startTransition(() => {
      setItems((currentItems) => [...currentItems, ...freshItems]);
      setStatusMessage(`Added ${freshItems.length} screenshot${freshItems.length > 1 ? "s" : ""}.`);
    });

    await inspectFiles(freshItems);
  }

  function moveItem(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;

    if (nextIndex < 0 || nextIndex >= items.length) {
      return;
    }

    startTransition(() => {
      setItems((currentItems) => {
        const copy = [...currentItems];
        const [moved] = copy.splice(index, 1);
        copy.splice(nextIndex, 0, moved);
        return copy;
      });
    });
  }

  function removeItem(index: number) {
    startTransition(() => {
      setItems((currentItems) => {
        const item = currentItems[index];
        if (item) {
          URL.revokeObjectURL(item.previewUrl);
          previewUrlsRef.current = previewUrlsRef.current.filter(
            (url) => url !== item.previewUrl,
          );
        }
        return currentItems.filter((_, currentIndex) => currentIndex !== index);
      });
    });
  }

  function reverseItems() {
    startTransition(() => {
      setItems((currentItems) => [...currentItems].reverse());
      setStatusMessage("Screenshot order updated.");
    });
  }

  function clearAll() {
    for (const item of items) {
      URL.revokeObjectURL(item.previewUrl);
    }

    if (downloadState?.url) {
      URL.revokeObjectURL(downloadState.url);
    }

    previewUrlsRef.current = [];
    setItems([]);
    setErrorMessage(null);
    setDownloadState(null);
    setStatusMessage("Add your screenshots to get started.");
  }

  async function exportPdf() {
    if (!items.length) {
      setErrorMessage("Add some screenshots before exporting.");
      return;
    }

    setIsExporting(true);
    setErrorMessage(null);
    if (downloadState?.url) {
      URL.revokeObjectURL(downloadState.url);
      setDownloadState(null);
    }
    setStatusMessage("Preparing your PDF...");

    try {
      const formData = new FormData();

      for (const item of items) {
        formData.append("files", item.file);
        formData.append("ids", item.id);
      }

      const response = await fetch("/api/screenshots/export", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const payload = await parseJsonSafely(response);
        throw new Error(payload?.error ?? "Could not export the PDF.");
      }

      setStatusMessage("Finalizing your download...");
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition");
      const fallbackName = "merged-screenshot-notes.pdf";
      const fileNameMatch = disposition?.match(/filename="([^"]+)"/);
      const downloadName = fileNameMatch?.[1] ?? fallbackName;
      const url = URL.createObjectURL(blob);
      setDownloadState({ fileName: downloadName, url });
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = downloadName;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setStatusMessage(
        "Your PDF is ready.",
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not export the PDF.");
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <section className="glass-panel overflow-hidden rounded-[2rem]">
        <div className="grid gap-6 px-6 py-8 lg:grid-cols-[1.15fr_0.85fr] lg:px-10 lg:py-10">
          <div className="space-y-5">
            <div className="space-y-4">
              <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
                Turn screenshots into a clean, readable PDF.
              </h1>
              <p className="max-w-2xl text-base leading-7 text-[var(--muted)] sm:text-lg">
                Upload your screenshots, arrange them in order, and export them as a polished notes PDF.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="rounded-full bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)]"
              >
                Add screenshots
              </button>
              <button
                type="button"
                onClick={exportPdf}
                disabled={!items.length || isExporting}
                className="rounded-full border border-black/10 bg-white/70 px-5 py-3 text-sm font-semibold transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10"
              >
                {isExporting ? "Building PDF..." : "Export notes PDF"}
              </button>
            </div>
            <p className="text-sm text-[var(--muted)]">
              PNG, JPG, and WEBP files are supported.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <div className="rounded-[1.5rem] border border-black/10 bg-white/80 p-5 dark:border-white/10 dark:bg-white/5">
              <p className="text-sm text-[var(--muted)]">Screenshots</p>
              <p className="mt-3 text-3xl font-semibold">{items.length}</p>
            </div>
            <div className="rounded-[1.5rem] border border-black/10 bg-white/80 p-5 dark:border-white/10 dark:bg-white/5">
              <p className="text-sm text-[var(--muted)]">Pages</p>
              <p className="mt-3 text-3xl font-semibold">{estimatedPages || "—"}</p>
            </div>
          </div>
        </div>
      </section>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(event) => {
          void addFiles(event.target.files ?? []);
          event.currentTarget.value = "";
        }}
      />

      <section
        className={`glass-panel rounded-[2rem] border-2 border-dashed px-6 py-8 transition sm:px-8 ${
          isDragging ? "border-[var(--accent)] bg-white/90 dark:bg-white/10" : "border-black/10"
        }`}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          if (event.currentTarget === event.target) {
            setIsDragging(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          void addFiles(event.dataTransfer.files);
        }}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl font-semibold">Screenshots</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">
              Arrange your screenshots in the order you want them to appear.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="rounded-full border border-black/10 bg-white/70 px-4 py-2 text-sm font-medium transition hover:bg-white dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10"
            >
              Add more
            </button>
            <button
              type="button"
              onClick={reverseItems}
              disabled={items.length < 2}
              className="rounded-full border border-black/10 bg-white/70 px-4 py-2 text-sm font-medium transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10"
            >
              Reverse order
            </button>
            <button
              type="button"
              onClick={clearAll}
              disabled={!items.length}
              className="rounded-full border border-black/10 px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:text-red-300 dark:hover:bg-red-500/10"
            >
              Clear all
            </button>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-black/8 bg-white/70 p-4 text-sm text-[var(--muted)] dark:border-white/10 dark:bg-white/5">
          {isInspecting ? "Checking your screenshots..." : statusMessage}
        </div>

        {errorMessage ? (
          <div className="mt-4 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
            {errorMessage}
          </div>
        ) : null}

        {downloadState ? (
          <div className="mt-4 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
            <span className="font-medium">Download ready.</span>{" "}
            <a
              href={downloadState.url}
              download={downloadState.fileName}
              className="underline underline-offset-4"
            >
              Download the PDF here if it did not start automatically.
            </a>
          </div>
        ) : null}

        {!items.length ? (
          <div className="mt-6 rounded-[1.75rem] border border-black/8 bg-white/55 px-6 py-16 text-center dark:border-white/10 dark:bg-white/5">
            <p className="text-lg font-medium">No screenshots added yet.</p>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Drop files here or use the add button to choose screenshots.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid gap-4">
            {items.map((item, index) => (
              <article
                key={item.id}
                className="grid gap-4 rounded-[1.75rem] border border-black/8 bg-white/82 p-4 dark:border-white/10 dark:bg-white/6 lg:grid-cols-[160px_1fr_auto]"
              >
                <div className="overflow-hidden rounded-2xl border border-black/8 bg-zinc-100 dark:border-white/10 dark:bg-slate-900">
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="h-40 w-full object-cover object-top"
                  />
                </div>

                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-black/5 px-3 py-1 text-xs font-medium text-[var(--muted)] dark:bg-white/10">
                      #{index + 1}
                    </span>
                    <h3 className="truncate text-lg font-semibold">{item.file.name}</h3>
                  </div>
                  {item.analysis ? (
                    <div className="flex flex-wrap gap-2 text-sm text-[var(--muted)]">
                      <span className="rounded-full border border-black/8 px-3 py-1 dark:border-white/10">
                        {item.analysis.estimatedPages} page{item.analysis.estimatedPages > 1 ? "s" : ""}
                      </span>
                    </div>
                  ) : (
                    <p className="text-sm text-[var(--muted)]">Preparing preview...</p>
                  )}
                </div>

                <div className="flex items-start gap-2 lg:flex-col">
                  <button
                    type="button"
                    onClick={() => moveItem(index, -1)}
                    disabled={index === 0}
                    className="rounded-full border border-black/10 px-3 py-2 text-sm font-medium transition hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:hover:bg-white/10"
                  >
                    Move up
                  </button>
                  <button
                    type="button"
                    onClick={() => moveItem(index, 1)}
                    disabled={index === items.length - 1}
                    className="rounded-full border border-black/10 px-3 py-2 text-sm font-medium transition hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:hover:bg-white/10"
                  >
                    Move down
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(index)}
                    className="rounded-full border border-red-300 px-3 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 dark:border-red-400/30 dark:text-red-300 dark:hover:bg-red-500/10"
                  >
                    Remove
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
