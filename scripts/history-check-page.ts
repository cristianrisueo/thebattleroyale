// Browser half of scripts/history-check.ts: bundled with esbuild and run in
// Chromium, so the IndexedDB history is checked against a real IndexedDB.

import { deleteSession, exportHistory, exportSession, importFile, listSessions, loadSession, saveSession, setArchiveState } from "../src/archive/local";
import { validateSession } from "../src/archive/schema";
import { fixtureSessions, labDump } from "./history-check-shared";

type Result = { label: string; ok: boolean; detail?: string };

async function run(): Promise<Result[]> {
  const out: Result[] = [];
  const check = (label: string, ok: boolean, detail?: string) => out.push({ label, ok, detail });
  const { one, two, stopped } = fixtureSessions();

  const a = await saveSession(one);
  const b = await saveSession(two);
  const c = await saveSession(stopped);
  const again = await saveSession(one);
  check("saving the same session twice keeps one entry", again.id === a.id && (await listSessions()).length === 3, `${(await listSessions()).length} entries`);
  check("complete sessions are pending upload", a.archive.status === "pending" && b.archive.status === "pending");
  check("stopped session is flagged incomplete and local only", !c.complete && c.archive.status === "local_only");
  check("archive rejects the stopped session", !validateSession(await loadSession(c.id)).ok);

  for (const [label, s, sum] of [["1 island", one, a], ["2 islands", two, b], ["stopped", stopped, c]] as const) {
    const before = labDump(s);
    const loaded = await loadSession(sum.id);
    check(`IndexedDB load gives identical lab data (${label})`, !!loaded && labDump(loaded) === before);

    // Export, wipe, import: the lab data must come back identical.
    const file = await exportSession(sum.id);
    await deleteSession(sum.id);
    const gone = (await loadSession(sum.id)) === null;
    const res = await importFile(file!.blob);
    const back = res.imported[0] ? await loadSession(res.imported[0].id) : null;
    check(`export, delete, import gives identical lab data (${label})`, gone && res.errors.length === 0 && res.imported[0]?.id === sum.id && !!back && labDump(back) === before, `${file!.filename}, ${Math.round(file!.blob.size / 1024)} KB`);
    check(`imported session keeps complete flag and quality (${label})`, !!back && back.complete === s.complete && JSON.stringify(back.quality) === JSON.stringify(s.quality));
  }

  const up = await setArchiveState(a.id, { status: "uploaded", archiveId: "00000000-0000-0000-0000-000000000000", at: new Date().toISOString() });
  const stillLocal = await setArchiveState(c.id, { status: "uploaded", archiveId: "x", at: new Date().toISOString() });
  check("upload state is recorded; incomplete stays local only", up?.archive.status === "uploaded" && stillLocal?.archive.status === "local_only");
  await saveSession(one);
  check("re-saving keeps the uploaded state", (await listSessions()).find((s) => s.id === a.id)?.archive.status === "uploaded");

  const all = await exportHistory();
  for (const s of await listSessions()) await deleteSession(s.id);
  const res = await importFile(all.blob);
  check("history export then import restores every session", res.imported.length === 3 && res.errors.length === 0 && (await listSessions()).length === 3, `${all.filename}, ${Math.round(all.blob.size / 1024)} KB`);

  const bad = await importFile(new Blob(['{"format":"br-session","schemaVersion":1,"seed":"x"}']));
  const junk = await importFile(new Blob(["not json"]));
  check("malformed files are rejected with a reason", bad.imported.length === 0 && bad.errors.length === 1 && junk.errors[0] === "not a JSON file", `${bad.errors[0]} | ${junk.errors[0]}`);
  return out;
}

(window as unknown as { __historyCheck: Promise<Result[]> }).__historyCheck = run().catch((e) => [{ label: "browser run", ok: false, detail: e instanceof Error ? e.message : String(e) }]);
