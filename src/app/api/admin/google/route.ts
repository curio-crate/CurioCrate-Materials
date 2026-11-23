import type { NextRequest } from "next/server";
import { can } from "@/lib/auth/roles";
import { codesExport, partsExport } from "@/lib/exports";
import {
  accessToken,
  attachFiles,
  connectionStatus,
  csvToSheet,
  detachFile,
  disconnect,
  driveConfigured,
  listAttachments,
  pickerConfig,
  requestAccess,
  setFolder,
  startUpload,
} from "@/lib/google/drive";
import { handle, str } from "@/lib/team/route";

// Google Drive for the signed-in Studio account.
// GET ?what=status | token (for the Picker and direct uploads) | files&target=kit:<id>
// POST { what: attach | detach | folder | upload | request | sheet | disconnect, ... }
export async function GET(req: NextRequest) {
  return handle(req, false, async (actor) => {
    const sp = req.nextUrl.searchParams;
    switch (sp.get("what")) {
      case "status":
        return { ok: true, configured: driveConfigured(), picker: !!pickerConfig().apiKey, ...(await connectionStatus(actor.adminId)) };
      case "token": {
        const token = await accessToken(actor.adminId);
        if (!token) return { ok: false, status: 409, error: "Connect Google Drive first (My account → Google Drive)." };
        return { ok: true, token, ...pickerConfig(), ...(await connectionStatus(actor.adminId)) };
      }
      case "files":
        return listAttachments(actor, sp.get("target") ?? "");
      default:
        return { ok: false, error: "Unknown request." };
    }
  });
}

export async function POST(req: NextRequest) {
  return handle(req, true, async (actor, b) => {
    switch (b.what) {
      case "attach":
        return attachFiles(actor, str(b.target, 200), Array.isArray(b.fileIds) ? b.fileIds.map((x) => str(x, 200)) : []);
      case "detach":
        return detachFile(actor, str(b.target, 200), str(b.fileId, 200));
      case "folder":
        return setFolder(actor.adminId, str(b.folderId, 200) || null, str(b.folderName, 200) || null);
      case "upload":
        return startUpload(actor, { name: str(b.name, 300), mimeType: str(b.mimeType, 200), size: Number(b.size) || 0, folderId: str(b.folderId, 200) || null, origin: req.headers.get("origin") ?? req.nextUrl.origin });
      case "request":
        return requestAccess(actor, str(b.fileId, 200));
      case "disconnect":
        return disconnect(actor.adminId);
      case "sheet": {
        const [kind, id] = str(b.source, 120).split(":");
        const e = kind === "parts" && can(actor.role, "kits") ? await partsExport(id) : kind === "codes" && can(actor.role, "codes") ? await codesExport(id) : null;
        if (!e) return { ok: false, status: 404, error: "Nothing to export." };
        return csvToSheet(actor, e.title, e.csv);
      }
      default:
        return { ok: false, error: "Unknown action." };
    }
  });
}
