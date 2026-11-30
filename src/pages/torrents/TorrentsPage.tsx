import { useEffect, useRef, useState } from "react";
import { FolderOpen, Pause, Play, Plus } from "lucide-react";
import { commandError, Notice } from "../../commons/command";
import { Message } from "../../commons/components/Message";
import { useFileDrop } from "../../commons/hooks/useFileDrop";
import { useI18n } from "../../commons/i18n";
import { defaultDownloadDir, pickFolder, showInFolder } from "../../services/files/files.service";
import { pickTorrent, TORRENT_DIR, TORRENT_EXT, torrentAct, torrentAdd, TorrentRow, torrentList } from "../../services/torrents/torrents.service";
import "./torrents.css";

function torrentStatus(row: TorrentRow, t: (key: "torrentPaused" | "torrentDone" | "torrentFailed" | "searching") => string) {
  if (row.state === "paused") return t("torrentPaused");
  if (row.state === "done") return t("torrentDone");
  if (row.state === "error") return row.error || t("torrentFailed");
  if (row.state === "search") return t("searching");
  return [row.percent + "%", row.speed, row.eta, row.total].filter(Boolean).join(" · ");
}

export function TorrentsPage() {
  const { t } = useI18n();
  const [input, setInput] = useState("");
  const [dir, setDir] = useState(() => localStorage.getItem(TORRENT_DIR) ?? "");
  const [rows, setRows] = useState<TorrentRow[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const zone = useRef<HTMLElement>(null);
  const folder = dir.split(/[/\\]/).pop() ?? dir;

  useEffect(() => {
    if (localStorage.getItem(TORRENT_DIR)) return;
    defaultDownloadDir()
      .then((path) => {
        setDir((current) => {
          if (current) return current;
          localStorage.setItem(TORRENT_DIR, path);
          return path;
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let dead = false;
    const tick = () => {
      torrentList()
        .then((next) => {
          if (!dead) setRows(next);
        })
        .catch((err) => {
          if (!dead) setNotice({ text: commandError(err, t("desktopOnly")), error: true });
        })
        .finally(() => {
          if (!dead) setReady(true);
        });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => {
      dead = true;
      window.clearInterval(id);
    };
  }, [t]);

  async function pickDir() {
    try {
      const path = await pickFolder(dir);
      if (!path) return;
      localStorage.setItem(TORRENT_DIR, path);
      setDir(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function add(source: string, clear: boolean) {
    const value = source.trim();
    if (!value) return;
    if (!dir) {
      setNotice({ text: t("chooseFolder"), error: true });
      return;
    }
    try {
      await torrentAdd(value, dir);
      if (clear) setInput("");
      setNotice(null);
      setRows(await torrentList());
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function act(command: "torrent_pause" | "torrent_resume" | "torrent_remove", id: number) {
    try {
      await torrentAct(command, id);
      setNotice(null);
      setRows(await torrentList());
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  async function show(path: string) {
    try {
      await showInFolder(path);
    } catch (err) {
      setNotice({ text: commandError(err, t("desktopOnly")), error: true });
    }
  }

  const hot = useFileDrop(
    zone,
    TORRENT_EXT,
    (path) => void add(path, false),
    () => setNotice({ text: t("wrongFile"), error: true }),
    true,
  );

  return (
    <section ref={zone} className={hot ? "panel drop-hot" : "panel"} aria-label={t("torrentTool")}>
      <div className="field">
        <input
          aria-label={t("mediaUrl")}
          placeholder="magnet:?xt=urn:btih:…"
          value={input}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void add(input, true);
          }}
        />
      </div>
      <div className="row">
        <button type="button" onClick={() => void add(input, true)} disabled={!input.trim() || !dir}>
          <Plus />
          {t("torrentAdd")}
        </button>
        <button
          type="button"
          onClick={() => {
            void pickTorrent().then(
              (path) => {
                if (path) void add(path, false);
              },
              (err) => setNotice({ text: commandError(err, t("desktopOnly")), error: true }),
            );
          }}
        >
          <FolderOpen />
          {t("chooseTorrent")}
        </button>
      </div>
      <div className="row">
        <button type="button" onClick={() => void pickDir()}>
          <FolderOpen />
          {t("chooseFolder")}
        </button>
        {dir && (
          <span className="file-name" title={dir}>
            {folder}
          </span>
        )}
      </div>
      {ready &&
        (rows.length === 0 ? (
          <p className="muted">{t("torrentEmpty")}</p>
        ) : (
          <div className="torrent-list">
          {rows.map((row) => {
            const label = row.name || row.path.split(/[/\\]/).pop() || String(row.id);
            return (
              <div className="torrent-item" key={row.id}>
                <span className="file-name" title={row.path}>
                  {label}
                </span>
                <span className="muted">{torrentStatus(row, t)}</span>
                <div
                  className="meter"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={row.percent}
                  aria-label={label}
                >
                  <span style={{ width: `${row.percent}%` }} />
                </div>
                <div className="row">
                  {row.state === "paused" ? (
                    <button type="button" onClick={() => void act("torrent_resume", row.id)}>
                      <Play />
                      {t("torrentResume")}
                    </button>
                  ) : row.state !== "done" && row.state !== "error" ? (
                    <button type="button" onClick={() => void act("torrent_pause", row.id)}>
                      <Pause />
                      {t("torrentPause")}
                    </button>
                  ) : null}
                  <button type="button" onClick={() => void act("torrent_remove", row.id)}>
                    {t("torrentRemove")}
                  </button>
                  {row.path && (
                    <button type="button" onClick={() => void show(row.path)}>
                      <FolderOpen />
                      {t("showFile")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        ))}
      <Message notice={notice} />
    </section>
  );
}
