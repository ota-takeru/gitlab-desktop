//! Repository files that are not UTF-8 are read in the legacy encoding they most likely use.

use std::borrow::Cow;
use std::sync::RwLock;

use chardetng::{EncodingDetector, Iso2022JpDetection, Utf8Detection};
use encoding_rs::Encoding;

/// What legacy text here tends to be: a CJK encoding tried first, or a country
/// domain that steers detection between single-byte encodings.
#[derive(Clone, Copy, Debug, PartialEq)]
enum LegacyHint {
    Encoding(&'static Encoding),
    Tld(&'static [u8]),
}

/// The hint for a Windows ANSI code page. Single-byte code pages decode any
/// bytes, so they only steer detection instead of being tried first.
fn legacy_hint(code_page: u32) -> Option<LegacyHint> {
    Some(match code_page {
        932 => LegacyHint::Encoding(encoding_rs::SHIFT_JIS),
        936 => LegacyHint::Encoding(encoding_rs::GBK),
        949 => LegacyHint::Encoding(encoding_rs::EUC_KR),
        950 => LegacyHint::Encoding(encoding_rs::BIG5),
        874 => LegacyHint::Tld(b"th"),
        1250 => LegacyHint::Tld(b"cz"),
        1251 => LegacyHint::Tld(b"ru"),
        1253 => LegacyHint::Tld(b"gr"),
        1254 => LegacyHint::Tld(b"tr"),
        1255 => LegacyHint::Tld(b"il"),
        1256 => LegacyHint::Tld(b"ae"),
        1257 => LegacyHint::Tld(b"lt"),
        1258 => LegacyHint::Tld(b"vn"),
        _ => return None,
    })
}

/// The hint for the interface language, for a system whose code page gives none
/// (a Japanese interface on English Windows still reads Shift_JIS first).
fn language_hint(language: &str) -> Option<LegacyHint> {
    Some(match language {
        "ja" => LegacyHint::Encoding(encoding_rs::SHIFT_JIS),
        "zh-Hans" => LegacyHint::Encoding(encoding_rs::GBK),
        "zh-Hant" => LegacyHint::Encoding(encoding_rs::BIG5),
        "ko" => LegacyHint::Encoding(encoding_rs::EUC_KR),
        "ru" => LegacyHint::Tld(b"ru"),
        _ => return None,
    })
}

static LANGUAGE_HINT: RwLock<Option<LegacyHint>> = RwLock::new(None);

/// Records the interface language the frontend shows.
pub fn set_language(language: &str) {
    *LANGUAGE_HINT
        .write()
        .unwrap_or_else(|error| error.into_inner()) = language_hint(language);
}

/// A CJK encoding wins over a domain: the system's, else the language's.
fn choose_hint(system: Option<LegacyHint>, language: Option<LegacyHint>) -> Option<LegacyHint> {
    match (system, language) {
        (Some(LegacyHint::Encoding(_)), _) | (_, None) => system,
        (_, Some(LegacyHint::Encoding(_))) | (None, _) => language,
        _ => system,
    }
}

fn current_hint() -> Option<LegacyHint> {
    let language = *LANGUAGE_HINT
        .read()
        .unwrap_or_else(|error| error.into_inner());
    choose_hint(system_code_page().and_then(legacy_hint), language)
}

#[cfg(windows)]
fn system_code_page() -> Option<u32> {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetACP() -> u32;
    }
    // SAFETY: GetACP takes no arguments and only returns the active ANSI code page.
    Some(unsafe { GetACP() })
}

#[cfg(not(windows))]
fn system_code_page() -> Option<u32> {
    None
}

/// The legacy encoding that reads all of `bytes`: the hinted CJK encoding when
/// they are valid in it (Shift_JIS on Japanese Windows), else the encoding they
/// look like. `None` when neither reads them.
fn legacy_encoding(bytes: &[u8], hint: Option<LegacyHint>) -> Option<&'static Encoding> {
    let reads = |encoding: &'static Encoding| {
        encoding
            .decode_without_bom_handling_and_without_replacement(bytes)
            .is_some()
    };
    if let Some(LegacyHint::Encoding(encoding)) = hint {
        if reads(encoding) {
            return Some(encoding);
        }
    }
    let tld = match hint {
        Some(LegacyHint::Tld(tld)) => Some(tld),
        _ => None,
    };
    let mut detector = EncodingDetector::new(Iso2022JpDetection::Deny);
    detector.feed(bytes, true);
    let guess = detector.guess(tld, Utf8Detection::Deny);
    reads(guess).then_some(guess)
}

/// A line that is UTF-8 on its own, inside text that as a whole is not. Two-byte
/// sequences alone prove little beside a CJK encoding, in which they are common
/// characters (half-width katakana in Shift_JIS), so they stay with that encoding.
fn utf8_line<'a>(line: &'a [u8], legacy: &'static Encoding) -> Option<&'a str> {
    let text = std::str::from_utf8(line).ok()?;
    let certain = text.is_ascii()
        || legacy.is_single_byte()
        || text.chars().any(|c| c >= '\u{800}')
        || legacy
            .decode_without_bom_handling_and_without_replacement(line)
            .is_none();
    certain.then_some(text)
}

/// The encoding shared by the lines that are not UTF-8. One damaged line in ten
/// does not take the hinted encoding away from the others.
fn shared_encoding(lines: &[&[u8]], hint: Option<LegacyHint>) -> Option<&'static Encoding> {
    if let Some(LegacyHint::Encoding(encoding)) = hint {
        let read = lines
            .iter()
            .filter(|line| {
                encoding
                    .decode_without_bom_handling_and_without_replacement(line)
                    .is_some()
            })
            .count();
        if read * 10 >= lines.len() * 9 {
            return Some(encoding);
        }
    }
    legacy_encoding(&lines.concat(), hint)
}

/// Text that is not UTF-8 as a whole, read line by line: a file can hold UTF-8
/// lines among those of its own encoding, and the diff of a converted file has
/// its old lines in one and its new lines in the other. `None` when the lines
/// that are not UTF-8 fit no encoding.
fn decode_mixed(bytes: &[u8], hint: Option<LegacyHint>) -> Option<String> {
    let lines = || bytes.split_inclusive(|byte| *byte == b'\n');
    let foreign: Vec<&[u8]> = lines()
        .filter(|line| std::str::from_utf8(line).is_err())
        .collect();
    let encoding = shared_encoding(&foreign, hint)?;
    let mut text = String::with_capacity(bytes.len() + bytes.len() / 2);
    for line in lines() {
        match utf8_line(line, encoding) {
            Some(line) => text.push_str(line),
            None => text.push_str(&encoding.decode_without_bom_handling(line).0),
        }
    }
    Some(text)
}

/// The encoding named by a UTF-16 byte order mark, whose bytes are not valid in
/// UTF-8 or in the legacy CJK encodings.
fn utf16_encoding(bytes: &[u8]) -> Option<&'static Encoding> {
    match bytes {
        // The mark of UTF-32 starts with that of UTF-16.
        [0xff, 0xfe, 0, 0, ..] => None,
        [0xff, 0xfe, ..] => Some(encoding_rs::UTF_16LE),
        [0xfe, 0xff, ..] => Some(encoding_rs::UTF_16BE),
        _ => None,
    }
}

/// Whether `bytes`, the start of a file, begin UTF-16 text with a byte order mark.
pub fn starts_utf16(bytes: &[u8]) -> bool {
    utf16_encoding(bytes).is_some()
}

fn decode_text_with(bytes: &[u8], hint: Option<LegacyHint>) -> Option<String> {
    if let Some(encoding) = utf16_encoding(bytes) {
        return encoding
            .decode_without_bom_handling_and_without_replacement(&bytes[2..])
            .filter(|text| !text.contains('\0'))
            .map(Cow::into_owned);
    }
    if bytes.contains(&0) {
        return None;
    }
    match std::str::from_utf8(bytes) {
        Ok(text) => Some(text.to_owned()),
        Err(_) => decode_mixed(bytes, hint),
    }
}

/// A text file's content; `None` for binary (NUL bytes, as git treats them,
/// unless a byte order mark says UTF-16) or bytes that are text in no encoding.
pub fn decode_text(bytes: &[u8]) -> Option<String> {
    decode_text_with(bytes, current_hint())
}

/// Text that is shown in any case, such as git's diff output: undecodable
/// bytes become replacement characters.
pub fn decode_lossy(bytes: &[u8]) -> String {
    decode_lossy_with(bytes, current_hint())
}

fn decode_lossy_with(bytes: &[u8], hint: Option<LegacyHint>) -> String {
    match std::str::from_utf8(bytes) {
        Ok(text) => text.to_owned(),
        Err(_) => {
            decode_mixed(bytes, hint).unwrap_or_else(|| String::from_utf8_lossy(bytes).into_owned())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn encoded(encoding: &'static Encoding, text: &str) -> Vec<u8> {
        let (bytes, _, unmappable) = encoding.encode(text);
        assert!(!unmappable);
        bytes.into_owned()
    }

    const JAPANESE: &str =
        "-- 顧客の一覧を取得する\nSELECT name FROM customers WHERE status = '有効';\n";
    const SIMPLIFIED: &str =
        "// 读取配置文件并返回结果，如果文件不存在则使用默认值。\nfn main() {}\n";
    const TRADITIONAL: &str =
        "// 讀取設定檔並回傳結果，如果檔案不存在則使用預設值。\nfn main() {}\n";
    const KOREAN: &str =
        "// 설정 파일을 읽고 결과를 반환합니다. 파일이 없으면 기본값을 사용합니다.\n";
    const RUSSIAN: &str =
        "// Читает файл настроек и возвращает результат, иначе значения по умолчанию.\n";
    const GERMAN: &str = "// Liest die Einstellungen und gibt das Ergebnis zurück; sonst gelten Standardwerte für Größe.\n";

    #[test]
    fn utf8_and_binary_are_unchanged() {
        assert_eq!(
            decode_text_with("日本語".as_bytes(), None).as_deref(),
            Some("日本語")
        );
        assert_eq!(
            decode_text_with(&[0x89, b'P', b'N', b'G', 0, 0xff], None),
            None
        );
    }

    #[test]
    fn a_japanese_interface_reads_shift_jis_first_on_other_systems() {
        let hint = choose_hint(legacy_hint(1252), language_hint("ja"));
        assert_eq!(hint, language_hint("ja"));
        let bytes = encoded(encoding_rs::SHIFT_JIS, "SELECT '日本語' -- 表示");
        assert_eq!(
            decode_text_with(&bytes, hint).as_deref(),
            Some("SELECT '日本語' -- 表示")
        );
    }

    #[test]
    fn the_system_encoding_wins_over_the_language() {
        assert_eq!(
            choose_hint(legacy_hint(932), language_hint("zh-Hans")),
            legacy_hint(932)
        );
        assert_eq!(
            choose_hint(legacy_hint(1251), language_hint("en")),
            legacy_hint(1251)
        );
        assert_eq!(choose_hint(None, language_hint("ru")), language_hint("ru"));
        assert_eq!(choose_hint(None, None), None);
    }

    #[test]
    fn japanese_windows_reads_shift_jis_first() {
        let hint = legacy_hint(932);
        let bytes = encoded(encoding_rs::SHIFT_JIS, "SELECT '日本語' -- 表示");
        assert_eq!(
            decode_text_with(&bytes, hint).as_deref(),
            Some("SELECT '日本語' -- 表示")
        );
    }

    #[test]
    fn other_systems_detect_cjk_encodings() {
        for hint in [None, legacy_hint(1252)] {
            for (encoding, text) in [
                (encoding_rs::SHIFT_JIS, JAPANESE),
                (encoding_rs::GBK, SIMPLIFIED),
                (encoding_rs::BIG5, TRADITIONAL),
                (encoding_rs::EUC_KR, KOREAN),
            ] {
                assert_eq!(
                    decode_text_with(&encoded(encoding, text), hint).as_deref(),
                    Some(text),
                    "{}",
                    encoding.name()
                );
            }
        }
    }

    #[test]
    fn chinese_and_korean_windows_read_their_encoding() {
        assert_eq!(
            decode_text_with(&encoded(encoding_rs::GBK, SIMPLIFIED), legacy_hint(936)).as_deref(),
            Some(SIMPLIFIED)
        );
        assert_eq!(
            decode_text_with(&encoded(encoding_rs::BIG5, TRADITIONAL), legacy_hint(950)).as_deref(),
            Some(TRADITIONAL)
        );
        assert_eq!(
            decode_text_with(&encoded(encoding_rs::EUC_KR, KOREAN), legacy_hint(949)).as_deref(),
            Some(KOREAN)
        );
    }

    #[test]
    fn single_byte_encodings_are_detected() {
        assert_eq!(
            decode_text_with(
                &encoded(encoding_rs::WINDOWS_1251, RUSSIAN),
                legacy_hint(1251)
            )
            .as_deref(),
            Some(RUSSIAN)
        );
        assert_eq!(
            decode_text_with(
                &encoded(encoding_rs::WINDOWS_1252, GERMAN),
                legacy_hint(1252)
            )
            .as_deref(),
            Some(GERMAN)
        );
    }

    #[test]
    fn utf8_lines_are_kept_among_legacy_lines() {
        let hint = legacy_hint(932);
        let sjis = |text: &str| encoded(encoding_rs::SHIFT_JIS, text);
        // A file converted to UTF-8: its old lines are in one encoding, its new ones in the other.
        let mut patch = b"@@ -1,2 +1,2 @@\n".to_vec();
        patch.extend(sjis("-顧客の一覧\n"));
        patch.extend("+顧客の一覧\n".as_bytes());
        // Two half-width katakana that are also one two-byte UTF-8 character.
        patch.extend(sjis(" \u{ff8a}\u{ff72}\n"));
        let text = "@@ -1,2 +1,2 @@\n-顧客の一覧\n+顧客の一覧\n \u{ff8a}\u{ff72}\n";
        assert_eq!(decode_text_with(&patch, hint).as_deref(), Some(text));
        assert_eq!(decode_lossy_with(&patch, hint), text);
        // One damaged line is replaced alone.
        let mut damaged = sjis("顧客の一覧\n").repeat(9);
        damaged.extend(b"\xff!\n");
        assert_eq!(
            decode_text_with(&damaged, hint),
            Some(format!("{}\u{fffd}!\n", "顧客の一覧\n".repeat(9)))
        );
        // Beside a single-byte encoding, a two-byte character is UTF-8.
        let mut german = encoded(encoding_rs::WINDOWS_1252, GERMAN);
        german.extend("// Größe\n".as_bytes());
        assert_eq!(
            decode_text_with(&german, legacy_hint(1252)),
            Some(format!("{GERMAN}// Größe\n"))
        );
    }

    #[test]
    fn utf16_is_read_only_with_a_byte_order_mark() {
        let units = |text: &str| text.encode_utf16().collect::<Vec<_>>();
        let text = "SELECT '顧客'\r\n";
        let little: Vec<u8> = units(text).iter().flat_map(|u| u.to_le_bytes()).collect();
        let big: Vec<u8> = units(text).iter().flat_map(|u| u.to_be_bytes()).collect();
        let marked = |mark: [u8; 2], body: &[u8]| [&mark[..], body].concat();
        let read = |bytes: &[u8]| decode_text_with(bytes, legacy_hint(932));
        assert_eq!(read(&marked([0xff, 0xfe], &little)).as_deref(), Some(text));
        assert_eq!(read(&marked([0xfe, 0xff], &big)).as_deref(), Some(text));
        assert_eq!(read(&little), None);
        // UTF-32, half a unit, and binary data behind the same two bytes.
        assert_eq!(read(&[0xff, 0xfe, 0, 0, b'a', 0, 0, 0]), None);
        assert_eq!(read(&[0xff, 0xfe, b'a']), None);
        assert_eq!(read(&[0xff, 0xfe, b'a', 0, 0, 0]), None);
    }

    #[test]
    fn lossy_text_is_always_shown() {
        assert_eq!(decode_lossy(b"plain"), "plain");
        assert!(!decode_lossy(&[0xff, 0xfe, 0x00, 0x81]).is_empty());
    }
}
