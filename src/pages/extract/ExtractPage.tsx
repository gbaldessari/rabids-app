import { useRef, useState } from "react";
import { FileAudio, FolderOpen, LoaderCircle, Upload } from "lucide-react";
import { commandError, Notice } from "../../commons/command";
import { Message } from "../../commons/components/Message";
import { useFileDrop } from "../../commons/hooks/useFileDrop";
import { useI18n } from "../../commons/i18n";
import { showInFolder } from "../../services/files/files.service";
import { extractAudio, pickVideo } from "../../services/media/media.service";
import { VIDEO_EXT } from "../../services/media/formats";

export function ExtractPage() {
  const { t } = useI18n();
  const [file, setFile] = useState("");
  const [format, setFormat] = useState<"m4a" | "mp3">("m4a");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [saved, setSaved] = useState("");
  const name = file.split(/[/\\]/).pop() ?? file;
  const savedName = saved.split(/[/\\]/).pop() ?? saved;
  const zone = useRef<HTMLElement>(null);

  function take(path: string) {
    setFile(path);
    setSaved("");
    setNotice(null);
  }

  const hot = useFileDrop(zone, VIDEO_EXT, take, () => setNotice({ text: t("wrongFile"), error: true }), !busy);

  async function pick() {
    try {
      const path = await pickVideo();
      if (!path) return;
      take(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function run() {
    setBusy(true);
    setNotice(null);
    setSaved("");
    try {
      const path = await extractAudio(file, format);
      setSaved(path);
      setNotice({ text: t("audioSaved") });
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
    setBusy(false);
  }

  async function show() {
    try {
      await showInFolder(saved);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  return (
    <section ref={zone} className={hot ? "panel drop-hot" : "panel"} aria-label={t("extractTool")}>
      <div className="row">
        <button type="button" onClick={() => void pick()} disabled={busy}>
          <Upload />
          {t("chooseVideo")}
        </button>
        {file && (
          <span className="file-name" title={file}>
            {name}
          </span>
        )}
      </div>
      <div className="segmented" role="radiogroup" aria-label={t("extractTool")}>
        {(["m4a", "mp3"] as const).map((value) => (
          <label key={value} className="segment">
            <input
              type="radio"
              name="extract-format"
              checked={format === value}
              disabled={busy}
              onChange={() => setFormat(value)}
            />
            {value}
          </label>
        ))}
      </div>
      <div className="row">
        <button type="button" className="primary" onClick={() => void run()} disabled={busy || !file}>
          {busy ? <LoaderCircle className="spin" /> : <FileAudio />}
          {busy ? t("extracting") : t("extractTool")}
        </button>
      </div>
      <Message notice={notice} />
      {saved && (
        <div className="row">
          <span className="file-name" title={saved}>
            {savedName}
          </span>
          <button type="button" onClick={() => void show()} disabled={busy}>
            <FolderOpen />
            {t("showFile")}
          </button>
        </div>
      )}
    </section>
  );
}
