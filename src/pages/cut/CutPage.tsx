import { useEffect, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { FolderOpen, LoaderCircle, Maximize, Minimize, Pause, Play, Scissors, Upload, Volume2, VolumeX } from "lucide-react";
import { commandError, Notice } from "../../commons/command";
import { Message } from "../../commons/components/Message";
import { Timeline } from "../../commons/components/Timeline";
import { useFileDrop } from "../../commons/hooks/useFileDrop";
import { useI18n } from "../../commons/i18n";
import { showInFolder } from "../../services/files/files.service";
import { AUDIO_OUT, markSeconds, MEDIA_EXT, sameFormat, stamp, VIDEO_FORMATS } from "../../services/media/formats";
import { cutMedia, mediaDuration, pickMedia } from "../../services/media/media.service";
import "./cut.css";

export function CutPage() {
  const { t } = useI18n();
  const [file, setFile] = useState("");
  const [start, setStart] = useState(stamp(0));
  const [end, setEnd] = useState("");
  const [duration, setDuration] = useState(0);
  const [now, setNow] = useState(0);
  const [previewError, setPreviewError] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(1);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [saved, setSaved] = useState("");
  const [container, setContainer] = useState("mp4");
  const media = useRef<HTMLMediaElement | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const zone = useRef<HTMLElement>(null);
  const load = useRef(0);
  const name = file.split(/[/\\]/).pop() ?? file;
  const savedName = saved.split(/[/\\]/).pop() ?? saved;
  const startSec = markSeconds(start);
  const endSec = markSeconds(end);
  const from = startSec == null ? 0 : Math.min(duration || startSec, Math.max(0, startSec));
  const to = endSec == null ? duration : Math.min(duration || endSec, Math.max(from, endSec));
  const canCut = startSec != null && endSec != null && to - from >= 0.049;
  const video = /\.(mp4|mkv|mov|avi|m4v|webm)$/i.test(file);
  let src = "";
  if (file) {
    try {
      src = convertFileSrc(file);
    } catch {
      src = "";
    }
  }

  function place(seconds: number) {
    const el = media.current;
    if (!el) return;
    el.currentTime = seconds;
    setNow(seconds);
  }

  function attach(node: HTMLMediaElement | null) {
    media.current = node;
    if (node) node.volume = volume;
  }

  function onPlay() {
    const el = media.current;
    if (el && (el.currentTime < from || el.currentTime >= to)) el.currentTime = from;
    setPlaying(true);
  }

  function onTime() {
    const el = media.current;
    if (!el) return;
    if (to > from && el.currentTime >= to) {
      el.pause();
      el.currentTime = to;
    }
    setNow(el.currentTime);
  }

  async function toggle() {
    const el = media.current;
    if (!el) return;
    if (el.paused) await el.play().catch(() => {});
    else el.pause();
  }

  function changeVolume(value: number) {
    setVolume(value);
    const el = media.current;
    if (!el) return;
    el.volume = value;
    el.muted = value === 0;
  }

  async function toggleFullscreen() {
    const el = stage.current;
    if (!el) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await el.requestFullscreen();
  }

  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const playLabel = playing ? t("pause") : t("play");
  const readout = `${stamp(now)} / ${stamp(duration)}`;

  async function take(path: string) {
    const ticket = ++load.current;
    setFile(path);
    setContainer(sameFormat(path));
    setSaved("");
    setStart(stamp(0));
    setEnd("");
    setDuration(0);
    setNow(0);
    setPlaying(false);
    setPreviewError(false);
    setNotice(null);
    try {
      const seconds = await mediaDuration(path);
      if (load.current !== ticket) return;
      setDuration(seconds);
      setEnd(stamp(seconds));
    } catch (err) {
      if (load.current !== ticket) return;
      setDuration(0);
      setEnd("");
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  const hot = useFileDrop(zone, MEDIA_EXT, (path) => void take(path), () => setNotice({ text: t("wrongFile"), error: true }), !busy);

  async function pick() {
    try {
      const path = await pickMedia();
      if (!path) return;
      await take(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function run() {
    if (!canCut) return;
    setBusy(true);
    setNotice(null);
    setSaved("");
    try {
      const path = await cutMedia(file, stamp(from), stamp(to), container);
      setSaved(path);
      setNotice({ text: t("clipSaved") });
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
    <section ref={zone} className={hot ? "panel drop-hot" : "panel"} aria-label={t("cutTool")}>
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
      {duration > 0 && <p className="muted">{t("mediaLength", { time: stamp(duration) })}</p>}
      {previewError && <p className="muted">{t("noPreview")}</p>}
      {src && !previewError && video && (
        <div className="terminal" ref={stage}>
          <video
            className="preview"
            src={src}
            preload="metadata"
            ref={attach}
            onError={() => setPreviewError(true)}
            onPlay={onPlay}
            onPause={() => setPlaying(false)}
            onTimeUpdate={onTime}
          />
          <div className="terminal-bar">
            <button type="button" className="transport" aria-label={playLabel} title={playLabel} onClick={() => void toggle()} disabled={busy}>
              {playing ? <Pause /> : <Play />}
            </button>
            <button
              type="button"
              className="transport"
              aria-label={full ? t("leaveFullscreen") : t("fullscreen")}
              title={full ? t("leaveFullscreen") : t("fullscreen")}
              onClick={() => void toggleFullscreen()}
            >
              {full ? <Minimize /> : <Maximize />}
            </button>
            <label className="volume">
              <button
                type="button"
                className="transport"
                aria-label={t("volume")}
                title={t("volume")}
                onClick={() => changeVolume(volume === 0 ? 1 : 0)}
              >
                {volume === 0 ? <VolumeX /> : <Volume2 />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                aria-label={t("volume")}
                onChange={(e) => changeVolume(Number(e.target.value))}
              />
            </label>
            <span className="readout">{readout}</span>
          </div>
          {duration > 0 && (
            <Timeline
              duration={duration}
              start={from}
              end={Math.max(from, to)}
              now={now}
              disabled={busy}
              label={t("timeline")}
              onStart={(seconds) => setStart(stamp(seconds))}
              onEnd={(seconds) => setEnd(stamp(seconds))}
              onSeek={place}
            />
          )}
        </div>
      )}
      {src && !previewError && !video && duration > 0 && (
        <div className="deck">
          <button type="button" className="transport" aria-label={playLabel} title={playLabel} onClick={() => void toggle()} disabled={busy}>
            {playing ? <Pause /> : <Play />}
          </button>
          <div className="deck-track">
            <span className="readout">{readout}</span>
            <Timeline
              duration={duration}
              start={from}
              end={Math.max(from, to)}
              now={now}
              disabled={busy}
              label={t("timeline")}
              onStart={(seconds) => setStart(stamp(seconds))}
              onEnd={(seconds) => setEnd(stamp(seconds))}
              onSeek={place}
            />
          </div>
          <audio
            src={src}
            preload="metadata"
            ref={attach}
            onError={() => setPreviewError(true)}
            onPlay={onPlay}
            onPause={() => setPlaying(false)}
            onTimeUpdate={onTime}
          />
        </div>
      )}
      {duration > 0 && (!src || previewError) && (
        <Timeline
          duration={duration}
          start={from}
          end={Math.max(from, to)}
          now={now}
          disabled={busy}
          label={t("timeline")}
          onStart={(seconds) => setStart(stamp(seconds))}
          onEnd={(seconds) => setEnd(stamp(seconds))}
          onSeek={place}
        />
      )}
      <div className="row">
        <label className="mark">
          <span>{t("cutFrom")}</span>
          <div className="field">
            <input
              aria-label={t("cutFrom")}
              placeholder="0:00.00"
              value={start}
              disabled={busy}
              spellCheck={false}
              onChange={(e) => setStart(e.target.value)}
            />
          </div>
        </label>
        <label className="mark">
          <span>{t("cutTo")}</span>
          <div className="field">
            <input
              aria-label={t("cutTo")}
              placeholder="0:00.00"
              value={end}
              disabled={busy}
              spellCheck={false}
              onChange={(e) => setEnd(e.target.value)}
            />
          </div>
        </label>
      </div>
      {file && (
        <div className="segmented" role="radiogroup" aria-label={t("format")}>
          {(video ? VIDEO_FORMATS : AUDIO_OUT).map((value) => (
            <label key={value} className="segment">
              <input
                type="radio"
                name="cut-format"
                checked={container === value}
                disabled={busy}
                onChange={() => setContainer(value)}
              />
              {value}
            </label>
          ))}
        </div>
      )}
      <div className="row">
        <button type="button" className="primary" onClick={() => void run()} disabled={busy || !file || !canCut}>
          {busy ? <LoaderCircle className="spin" /> : <Scissors />}
          {busy ? t("cutting") : t("cutTool")}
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
