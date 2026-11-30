# File viewer over endpoint-served files (mail attachments first)

Task: task-1796053034-u6dz3l. Parent: task-1795999744-ppn5w3.

## Context

Mail's attachment chip is a plain `<a target="_blank">` to the attachment
route: a click leaves the app. The user wants PDFs in the side file-preview
pane, images in the standard image viewer, every format the file viewer
already renders (media, code/text, markdown, HTML) to work with no per-format
work, the rest to keep the download — on the in-browser host too.

The file viewer reads a `FileLocation` (`infra/paths/file-systems`): a path in
the computer's disk, the browser's storage or a checkout. A mail attachment is
none of these. Other apps will have the same kind of source (a byte stream one
GET endpoint serves), so the fix is a reusable source, not a mail case.

## End-user experience (the API a caller writes)

```ts
// any plugin with a blob GET endpoint:
const file: FileSource = {
  fs: "asset",
  asset: assetPath(mailAttachment, { threadId, messageId, partId }, {}),
  path: "invoice.pdf",          // its name: what renderers type it by
  trust: "untrusted",           // a stranger's bytes: no script runs
};
<FileView file={file} />        // tabs: PDF / Code / Page / Image / … as for any file
```

## Design

1. **`FileSource` (file-systems core)** = `FileLocation | AssetFile`.
   `AssetFile = { fs: "asset"; asset: AssetPath; path: string; trust: "own" | "untrusted" }`
   — "a file one GET endpoint serves". `FileLocation` (the browsable file
   systems) is unchanged, so Files, folders, moves and drags are untouched.
   The readers widen to `FileSource`: `fileUrl` (→ the asset itself),
   `locationName`, `locationKey` (`assetKey`), `opensNatively` (false),
   `useFileText`, `useFileBytes`, `useFileStat` (`undescribed`).
   `contentTrust(source)`: file-system files are the user's own; an asset says.
2. **`useAssetBytes(asset | null)` (endpoints web)**: an asset's bytes over the
   subtree's transport — a per-transport, refcounted store like
   `useAssetSrc`'s blob store (an asset load, like an element's, not a raw API
   read). `useFileText` on an asset decodes them with the same rules as the
   servers (2 MiB cap, NUL in the first 8 KB = binary).
3. **File viewer** takes `FileSource` everywhere (`FileRendererTarget.file`,
   `FileRendererProps.file`, `FileView`, `FileContent`, `useFileRenderers`).
   Renderers keep reading through the hooks; the image renderer's folder set is
   just the one image for an asset (no folder). The no-preview body offers
   Download for an asset file.
4. **HTML renderer isolation**: today scripts run (opaque origin, CSP limits
   requests to https/data/blob). For `contentTrust === "untrusted"`: no
   `scripts`/`forms` allowance, and a CSP with no network at all
   (`default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:`)
   — no script, no same-origin access, no beacon to the sender.
5. **Mail**:
   - a new parentless pane `mail-attachment` (`file/:threadId/:messageId/:partId`)
     reads `mail.thread`, finds the attachment, renders `FileView` over its
     `AssetFile` (untrusted). Opened beside the thread (`push`).
   - The chip decides by what the attachment is: an image type the route
     serves inline → `AssetThumbnail` chip (the image viewer, the thread's
     images one gallery); a file the viewer has a non-last-resort renderer for
     → a link opening the pane; otherwise the download. The download button
     stays beside each.
   - `MailFileChip` (thread rows) is left as is (a row's chip; out of scope).

## Verification

- `./equin test` on new unit tests (text decode, isolate untrusted CSP).
- Build; on the worktree build with the local/fixture mail provider: open a
  thread with a PDF, image, text and an unknown attachment; screenshot; run
  `register_before_after`.
