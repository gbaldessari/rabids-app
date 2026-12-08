pub(crate) fn tags(lang: &str) -> &'static [&'static str] {
    match lang {
        "en" => &["en-US", "en-GB"],
        "fr" => &["fr-FR", "fr-CA", "fr"],
        "pt" => &["pt-BR", "pt-PT", "pt"],
        "de" => &["de-DE", "de-AT", "de-CH", "de"],
        "it" => &["it-IT", "it"],
        "nl" => &["nl-NL", "nl-BE", "nl"],
        "ar" => &["ar-SA", "ar-EG", "ar"],
        "ru" => &["ru-RU", "ru"],
        "hi" => &["hi-IN", "hi"],
        "tr" => &["tr-TR", "tr"],
        "pl" => &["pl-PL", "pl"],
        // Windows ships no spell checker for these, and their words are not split by spaces.
        "zh" | "ja" | "ko" => &[],
        _ => &["es-ES", "es-MX", "es"],
    }
}

pub(crate) fn suggestions(word: &str, lang: &str) -> Vec<String> {
    if !word_ok(word) {
        return Vec::new();
    }
    #[cfg(windows)]
    {
        let hr = unsafe {
            windows::Win32::System::Com::CoInitializeEx(
                None,
                windows::Win32::System::Com::COINIT_APARTMENTTHREADED,
            )
        };
        let list = windows_suggestions(word, lang).unwrap_or_default();
        if hr.0 == 0 {
            unsafe { windows::Win32::System::Com::CoUninitialize() };
        }
        return list;
    }
    #[cfg(not(windows))]
    {
        let _ = lang;
        Vec::new()
    }
}

fn word_ok(word: &str) -> bool {
    let mut letters = 0;
    for ch in word.chars() {
        if ch.is_alphabetic() {
            letters += 1;
        } else if ch != '\'' && ch != '’' {
            return false;
        }
        if letters > 40 {
            return false;
        }
    }
    letters >= 2
}

#[cfg(windows)]
fn windows_suggestions(word: &str, lang: &str) -> windows::core::Result<Vec<String>> {
    use windows::{
        core::{GUID, PCWSTR, PWSTR},
        Win32::{
            Globalization::{ISpellCheckerFactory, CORRECTIVE_ACTION_GET_SUGGESTIONS, CORRECTIVE_ACTION_REPLACE},
            System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER},
        },
    };

    unsafe {
        let clsid = GUID::from_u128(0x7AB36653_1796_484B_BDFA_E74F1DB7C1DC);
        let factory: ISpellCheckerFactory = CoCreateInstance(&clsid, None, CLSCTX_INPROC_SERVER)?;
        let mut checker = None;
        for tag in tags(lang) {
            let wide = wide(tag);
            if factory.IsSupported(PCWSTR(wide.as_ptr()))?.as_bool() {
                checker = Some(factory.CreateSpellChecker(PCWSTR(wide.as_ptr()))?);
                break;
            }
        }
        let Some(checker) = checker else {
            return Ok(Vec::new());
        };
        let text = wide(word);
        let errors = checker.Check(PCWSTR(text.as_ptr()))?;
        let mut slot = None;
        if errors.Next(&mut slot).is_err() {
            return Ok(Vec::new());
        }
        let Some(error) = slot else {
            return Ok(Vec::new());
        };
        let action = error.CorrectiveAction()?;
        if action == CORRECTIVE_ACTION_REPLACE {
            return Ok(take(error.Replacement()?).into_iter().collect());
        }
        if action != CORRECTIVE_ACTION_GET_SUGGESTIONS {
            return Ok(Vec::new());
        }
        let found = checker.Suggest(PCWSTR(text.as_ptr()))?;
        let mut out = Vec::new();
        while out.len() < 5 {
            let mut buf = [PWSTR::null()];
            let mut count = 0u32;
            let next = found.Next(&mut buf, Some(std::ptr::addr_of_mut!(count)));
            if count == 0 || next.is_err() {
                break;
            }
            if let Some(item) = take(buf[0]) {
                out.push(item);
            }
        }
        Ok(out)
    }
}

#[cfg(windows)]
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
fn take(ptr: windows::core::PWSTR) -> Option<String> {
    use windows::Win32::System::Com::CoTaskMemFree;
    if ptr.is_null() {
        return None;
    }
    let text = unsafe { ptr.to_string() }.ok();
    unsafe { CoTaskMemFree(Some(ptr.0 as *const core::ffi::c_void)) };
    text.filter(|item| !item.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tags_follow_the_app_language() {
        assert_eq!(tags("en")[0], "en-US");
        assert_eq!(tags("es")[0], "es-ES");
    }

    #[test]
    fn rejects_a_word_the_checker_should_not_see() {
        assert!(suggestions("1", "es").is_empty());
        assert!(suggestions("h", "es").is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn installed_checker_fixes_a_typo() {
        let spanish = suggestions("recivir", "es");
        if spanish.is_empty() {
            let english = suggestions("definately", "en");
            if english.is_empty() {
                return;
            }
            assert!(
                english.iter().any(|item| item.eq_ignore_ascii_case("definitely")),
                "{english:?}"
            );
            return;
        }
        assert!(
            spanish.iter().any(|item| item.eq_ignore_ascii_case("recibir")),
            "{spanish:?}"
        );
    }
}
