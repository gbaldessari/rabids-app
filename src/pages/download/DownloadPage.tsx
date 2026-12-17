import { useEffect, useRef, useState } from "react";
import { Download, FolderOpen, LoaderCircle } from "lucide-react";
import { commandError, Notice } from "../../commons/command";
import { Message } from "../../commons/components/Message";
import { useI18n } from "../../commons/i18n";
import { AUDIO_QUALITIES, cancelDownload, DOWNLOAD_DIR, DownloadKind, DownloadProgress, downloadMedia, listenDownloadProgress, VIDEO_QUALITIES } from "../../services/download/download.service";
import { disk } from "../../services/store/store";
import { defaultDownloadDir, pickFolder, showInFolder } from "../../services/files/files.service";
import { AUDIO_FORMATS, VIDEO_FORMATS } from "../../services/media/formats";

function progressLabel(progress: DownloadProgress | null, downloading: string, finishing: string, searching: string) {
  if (!progress) return downloading;
  if (progress.note === "finish") return finishing;
  if (progress.note === "search") return searching;
  return [progress.percent + "%", progress.speed, progress.eta, progress.total].filter(Boolean).join(" · ");
}

export function DownloadPage() {
  const { t } = useI18n();
  const [url, setUrl] = useState("");
  const [dir, setDir] = useState(() => disk.getItem(DOWNLOAD_DIR) ?? "");
  const [kind, setKind] = useState<DownloadKind>("video");
  const [quality, setQuality] = useState("best");
  const [container, setContainer] = useState("mp4");
  const qualities = kind === "audio" ? AUDIO_QUALITIES : VIDEO_QUALITIES;
  const containers = kind === "audio" ? AUDIO_FORMATS : VIDEO_FORMATS;
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [saved, setSaved] = useState("");
  const folder = dir.split(/[/\\]/).pop() ?? dir;
  const name = saved.split(/[/\\]/).pop() ?? saved;
  const running = useRef(false);

  useEffect(() => {
    if (disk.getItem(DOWNLOAD_DIR)) return;
    defaultDownloadDir()
      .then((path) => {
        setDir((current) => {
          if (current) return current;
          disk.setItem(DOWNLOAD_DIR, path);
          return path;
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let unlisten = () => {};
    let dead = false;
    listenDownloadProgress(setProgress).then(
      (fn) => {
        if (dead) fn();
        else unlisten = fn;
      },
      () => {},
    );
    return () => {
      dead = true;
      unlisten();
    };
  }, []);

  async function pick() {
    try {
      const path = await pickFolder(dir);
      if (!path) return;
      disk.setItem(DOWNLOAD_DIR, path);
      setDir(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function run() {
    if (running.current || !url.trim() || !dir) return;
    running.current = true;
    setBusy(true);
    setProgress(null);
    setNotice(null);
    setSaved("");
    try {
      const path = await downloadMedia({ url, dir, kind, quality, container });
      setSaved(path);
      setNotice({ text: t("downloaded") });
    } catch (err) {
      const text = commandError(err, t("desktopOnly"));
      setNotice({ text, error: text !== t("downloadCancelled") });
    } finally {
      running.current = false;
      setBusy(false);
      setProgress(null);
    }
  }

  async function show() {
    try {
      await showInFolder(saved);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  return (
    <section className="panel" aria-label={t("downloadTool")}>
      <div className="field">
        <input
          aria-label={t("mediaUrl")}
          placeholder="https://"
          dir="ltr"
          value={url}
          disabled={busy}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !busy && url.trim() && dir) void run();
          }}
        />
      </div>
      <div className="segmented" role="radiogroup" aria-label={t("downloadTool")}>
        {(
          [
            ["video", t("video")],
            ["audio", t("audioOnly")],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="segment">
            <input
              type="radio"
              name="download-kind"
              checked={kind === value}
              disabled={busy}
              onChange={() => {
                setKind(value);
                const next = value === "audio" ? AUDIO_QUALITIES : VIDEO_QUALITIES;
                const boxes = value === "audio" ? AUDIO_FORMATS : VIDEO_FORMATS;
                if (!next.some((item) => item === quality)) setQuality("best");
                if (value === "audio" && !boxes.some((item) => item === container)) setContainer("m4a");
                if (value === "video" && !boxes.some((item) => item === container)) setContainer("mp4");
              }}
            />
            {label}
          </label>
        ))}
      </div>
      <div className="segmented" role="radiogroup" aria-label={t("quality")}>
        {qualities.map((value) => (
          <label key={value} className="segment">
            <input
              type="radio"
              name="download-quality"
              checked={quality === value}
              disabled={busy}
              onChange={() => setQuality(value)}
            />
            {value === "best" ? t("bestQuality") : kind === "audio" ? `${value}k` : `${value}p`}
          </label>
        ))}
      </div>
      <div className="segmented" role="radiogroup" aria-label={t("format")}>
        {containers.map((value) => (
          <label key={value} className="segment">
            <input
              type="radio"
              name="download-format"
              checked={container === value}
              disabled={busy}
              onChange={() => setContainer(value)}
            />
            {value}
          </label>
        ))}
      </div>
      <div className="row">
        <button type="button" onClick={pick} disabled={busy}>
          <FolderOpen />
          {t("chooseFolder")}
        </button>
        {dir && (
          <span className="file-name" title={dir}>
            {folder}
          </span>
        )}
      </div>
      <div className="row">
        {busy ? (
          <button type="button" onClick={() => void cancelDownload().catch(() => {})}>
            {t("cancel")}
          </button>
        ) : (
          <button type="button" className="primary" onClick={() => void run()} disabled={!url.trim() || !dir}>
            <Download />
            {t("download")}
          </button>
        )}
      </div>
      {busy && (
        <>
          <div className="row">
            <LoaderCircle className="spin" />
            <span className="muted">
              {progressLabel(progress, t("downloading"), t("finishing"), t("searching"))}
            </span>
          </div>
          <div
            className="meter"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress?.percent ?? 0}
            aria-label={t("downloading")}
          >
            <span style={{ width: `${progress?.percent ?? 0}%` }} />
          </div>
        </>
      )}
      <Message notice={notice} />
      {saved && (
        <div className="row">
          <span className="file-name" title={saved}>
            {name}
          </span>
          <button type="button" onClick={show} disabled={busy}>
            <FolderOpen />
            {t("showFile")}
          </button>
        </div>
      )}
    </section>
  );
}
