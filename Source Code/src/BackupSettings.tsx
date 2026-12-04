import { useRef, useState } from "react";
import { encodeBackup, readBackup, type Library } from "./backup";

type Props = {
  library: Library;
  onRestore: (backup: Library) => void;
};

export default function BackupSettings({ library, onRestore }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [pendingBackup, setPendingBackup] = useState<Library | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);

  function exportBackup() {
    const blob = new Blob([encodeBackup(library)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `justnotes-backup-${date}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFeedback(null);
  }

  async function selectBackup(file?: File) {
    if (!file) return;

    setIsReading(true);
    setPendingBackup(null);
    setFeedback(null);
    try {
      setPendingBackup(readBackup(await file.text()));
    } catch (error) {
      const text = error instanceof Error ? error.message : "Could not read the backup file.";
      setFeedback({ text, error: true });
    } finally {
      setIsReading(false);
    }
  }

  function restoreBackup() {
    if (!pendingBackup) return;

    try {
      onRestore(pendingBackup);
      setPendingBackup(null);
      setFeedback({ text: "Backup restored.", error: false });
    } catch {
      setFeedback({
        text: "Could not save the restored backup locally. Your current notes and folders are unchanged.",
        error: true,
      });
    }
  }

  return (
    <section className="settings-group" aria-labelledby="backup-heading">
      <h2 id="backup-heading">Backups</h2>
      <div className="settings-row">
        <div className="settings-row-text">
          <strong>Export backup</strong>
          <span>Save all notes and folders, including notes in Trash.</span>
        </div>
        <button type="button" className="settings-action-button" onClick={exportBackup}>
          Export backup
        </button>
      </div>
      <div className="settings-row">
        <div className="settings-row-text">
          <strong>Restore from a backup</strong>
          <span>Choose a JustNotes backup file to review before restoring it.</span>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="JustNotes backup file"
          hidden
          onChange={(event) => {
            const input = event.currentTarget;
            void selectBackup(input.files?.[0]);
            input.value = "";
          }}
        />
        <button
          type="button"
          className="settings-action-button"
          disabled={isReading}
          onClick={() => fileInput.current?.click()}
        >
          {isReading ? "Reading…" : "Choose backup"}
        </button>
      </div>
      {pendingBackup && (
        <div className="settings-row backup-confirm">
          <div className="settings-row-text">
            <strong>Replace current notes and folders?</strong>
            <span>
              {pendingBackup.notes.length} notes and {pendingBackup.folders.length} folders in this
              backup. Export your current library first if you want to keep a copy.
            </span>
          </div>
          <div className="backup-actions">
            <button type="button" className="settings-action-button" onClick={() => {
              setPendingBackup(null);
              setFeedback(null);
            }}>
              Cancel
            </button>
            <button type="button" className="settings-action-button" onClick={restoreBackup}>
              Replace and restore
            </button>
          </div>
        </div>
      )}
      {feedback && (
        <p className="backup-feedback" role={feedback.error ? "alert" : "status"}>
          {feedback.text}
        </p>
      )}
    </section>
  );
}
