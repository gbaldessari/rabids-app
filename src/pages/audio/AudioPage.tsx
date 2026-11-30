import { useRef, useState } from "react";
import { AudioLines, Copy, LoaderCircle, Upload } from "lucide-react";
import { commandError, Notice, toast } from "../../commons/command";
import { Message } from "../../commons/components/Message";
import { useFileDrop } from "../../commons/hooks/useFileDrop";
import { useI18n } from "../../commons/i18n";
import { AUDIO_EXT, AudioLang, pickAudio, Transcript, transcribeAudio } from "../../services/audio/audio.service";
import "./audio.css";

function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds - minutes * 60).toFixed(2).padStart(5, "0");
  return `${minutes}:${rest}`;
}

export function AudioPage() {
  const { t } = useI18n();
  const [file, setFile] = useState("");
  const [lang, setLang] = useState<AudioLang>("auto");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const name = file.split(/[/\\]/).pop() ?? file;
  const lines =
    transcript?.segments.map((segment) => `${clock(segment.start)}–${clock(segment.end)} ${segment.text}`).join("\n") ?? "";
  const zone = useRef<HTMLElement>(null);

  function take(path: string) {
    setFile(path);
    setTranscript(null);
    setNotice(null);
  }

  const hot = useFileDrop(zone, AUDIO_EXT, take, () => setNotice({ text: t("wrongFile"), error: true }), !busy);

  async function pick() {
    try {
      const path = await pickAudio();
      if (!path) return;
      take(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function run() {
    setBusy(true);
    setNotice(null);
    try {
      setTranscript(await transcribeAudio(file, lang));
    } catch (err) {
      setTranscript(null);
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
    setBusy(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(lines);
      toast(t("transcriptCopied"));
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  return (
    <section ref={zone} className={hot ? "panel drop-hot" : "panel"} aria-label={t("audioTool")}>
      <div className="row">
        <button type="button" onClick={pick} disabled={busy}>
          <Upload />
          {t("chooseAudio")}
        </button>
        {file && (
          <span className="file-name" title={file}>
            {name}
          </span>
        )}
      </div>
      <div className="segmented" role="radiogroup" aria-label={t("language")}>
        {(["auto", "es", "en"] as const).map((value) => (
          <label key={value} className="segment">
            <input type="radio" name="audio-lang" checked={lang === value} disabled={busy} onChange={() => setLang(value)} />
            {value === "auto" ? t("autoLang") : value === "es" ? "Español" : "English"}
          </label>
        ))}
      </div>
      <div className="row">
        <button type="button" className="primary" onClick={run} disabled={busy || !file}>
          {busy ? <LoaderCircle className="spin" /> : <AudioLines />}
          {busy ? t("transcribing") : t("transcribe")}
        </button>
        {lines && (
          <button type="button" onClick={copy} disabled={busy}>
            <Copy />
            {t("copyTranscript")}
          </button>
        )}
      </div>
      <Message notice={notice} />
      {transcript && (
        <>
          <p className="muted">
            {transcript.language} · {transcript.probability}% · {clock(transcript.duration)}
          </p>
          {transcript.segments.length === 0 ? (
            <p className="muted">{t("noSpeech")}</p>
          ) : (
            <ol className="transcript">
              {transcript.segments.map((segment, index) => (
                <li key={index}>
                  <time>
                    {clock(segment.start)}–{clock(segment.end)}
                  </time>
                  <span>{segment.text}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
