use std::sync::atomic::{AtomicBool, Ordering};

static ENGLISH: AtomicBool = AtomicBool::new(false);

pub fn set_english(english: bool) {
    ENGLISH.store(english, Ordering::Relaxed);
}

pub fn tr(es: &'static str, en: &'static str) -> String {
    if ENGLISH.load(Ordering::Relaxed) {
        en
    } else {
        es
    }
    .to_string()
}
