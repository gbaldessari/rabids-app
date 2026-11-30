use std::{
    path::Path,
    process::{Command, Stdio},
};

use crate::download::ffmpeg_ok;
use crate::{i18n, no_window, tail_text};

pub(super) fn run_ffmpeg(
    input: &Path,
    output: &Path,
    start: f64,
    duration: f64,
    copy: bool,
) -> Result<Result<(), String>, String> {
    let start = format!("{start:.3}");
    let duration = format!("{duration:.3}");
    let mut cmd = Command::new("ffmpeg");
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-ss",
        &start,
        "-i",
    ]);
    cmd.arg(input);
    cmd.args(["-t", &duration]);
    if copy {
        cmd.args(["-c", "copy"]);
    }
    cmd.args(["-avoid_negative_ts", "make_zero"]);
    cmd.arg(output);
    cmd.stdin(Stdio::null());
    no_window(&mut cmd);
    let output = cmd
        .spawn()
        .and_then(|child| child.wait_with_output())
        .map_err(|_| missing_ffmpeg())?;
    if output.status.success() {
        Ok(Ok(()))
    } else {
        Ok(Err(tail_text(
            &String::from_utf8_lossy(&output.stderr),
            &String::from_utf8_lossy(&output.stdout),
            i18n::tr("No se pudo cortar el archivo", "Could not cut the file"),
        )))
    }
}

pub(super) fn missing_ffmpeg() -> String {
    i18n::tr("No se encontró ffmpeg.", "ffmpeg was not found.")
}

pub(super) fn probe_duration(file: &Path) -> Result<f64, String> {
    if !ffmpeg_ok() {
        return Err(missing_ffmpeg());
    }
    let mut cmd = Command::new("ffprobe");
    cmd.args([
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "csv=p=0",
    ]);
    cmd.arg(file);
    cmd.stdin(Stdio::null());
    no_window(&mut cmd);
    let output = cmd
        .output()
        .map_err(|_| i18n::tr("No se encontró ffprobe.", "ffprobe was not found."))?;
    if !output.status.success() {
        return Err(tail_text(
            &String::from_utf8_lossy(&output.stderr),
            &String::from_utf8_lossy(&output.stdout),
            i18n::tr("No se pudo leer la duración", "Could not read the duration"),
        ));
    }
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines()
        .find_map(|line| line.trim().parse::<f64>().ok())
        .filter(|value| value.is_finite() && *value > 0.0)
        .ok_or_else(|| i18n::tr("No se pudo leer la duración", "Could not read the duration"))
}
