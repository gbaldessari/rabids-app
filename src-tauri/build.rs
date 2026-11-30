fn main() {
    // The taskbar reads this file from the exe. tauri-build only recompiles it
    // when tauri.conf.json changes, unless the codegen feature is enabled.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    tauri_build::build()
}
