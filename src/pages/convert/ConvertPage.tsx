import { useRef, useState } from "react";
import { ArrowRightLeft, FolderOpen, LoaderCircle, Upload } from "lucide-react";
import { commandError, Notice } from "../../commons/command";
import { Message } from "../../commons/components/Message";
import { useFileDrop } from "../../commons/hooks/useFileDrop";
import { useI18n } from "../../commons/i18n";
import { showInFolder } from "../../services/files/files.service";
import { CONVERT_EXT, fileKind, formatsFor, otherFormat } from "../../services/media/formats";
import { convertMedia, pickConvert } from "../../services/media/media.service";

export function ConvertPage() {
  const { t } = useI18n();
  const [file, setFile] = useState("");
  const [format, setFormat] = useState("mp4");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [saved, setSaved] = useState("");
  const name = file.split(/[/\\]/).pop() ?? file;
  const savedName = saved.split(/[/\\]/).pop() ?? saved;
  const kind = fileKind(file);
  const formats = formatsFor(kind ?? "video");
  const zone = useRef<HTMLElement>(null);

  function take(path: string) {
    setFile(path);
    setFormat(otherFormat(path));
    setSaved("");
    setNotice(null);
  }

  const hot = useFileDrop(zone, CONVERT_EXT, take, () => setNotice({ text: t("wrongFile"), error: true }), !busy);

  async function pick() {
    try {
      const path = await pickConvert();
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
      const path = await convertMedia(file, format);
      setSaved(path);
      setNotice({ text: t("converted") });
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
    <section ref={zone} className={hot ? "panel drop-hot" : "panel"} aria-label={t("convertTool")}>
      <div className="row">
        <button type="button" onClick={() => void pick()} disabled={busy}>
          <Upload />
          {t("chooseMedia")}
        </button>
        {file && (
          <span className="file-name" title={file}>
            {name}
          </span>
        )}
      </div>
      {file && (
        <div className="segmented" role="radiogroup" aria-label={t("format")}>
          {formats.map((value) => (
            <label key={value} className="segment">
              <input
                type="radio"
                name="convert-format"
                checked={format === value}
                disabled={busy}
                onChange={() => setFormat(value)}
              />
              {value}
            </label>
          ))}
        </div>
      )}
      <div className="row">
        <button type="button" className="primary" onClick={() => void run()} disabled={busy || !file}>
          {busy ? <LoaderCircle className="spin" /> : <ArrowRightLeft />}
          {busy ? t("converting") : t("convertTool")}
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
