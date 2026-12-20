use rtf_parser_tt::RtfDocument;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn parse_rtf_bytes(bytes: &[u8]) -> Result<String, JsValue> {
    let document = RtfDocument::from_bytes(bytes)
        .map_err(|error| JsValue::from_str(&error.to_string()))?;
    serde_json::to_string(&document)
        .map_err(|error| JsValue::from_str(&format!("Unable to serialize RTF structure: {error}")))
}

#[cfg(test)]
mod tests {
    use rtf_parser_tt::RtfDocument;

    #[test]
    fn parses_windows_1251_bytes_without_loss() {
        let bytes: &[u8] = b"{\\rtf1\\ansi\\ansicpg1251 \\cf0 \xCF\xF0\xE8\xE2\xE5\xF2}";
        let document = RtfDocument::from_bytes(bytes).expect("valid Windows-1251 RTF");
        assert_eq!(document.get_text(), "Привет");
    }

    #[test]
    fn preserves_unicode_and_table_cell_boundaries() {
        let source = "{\\rtf1\\ansi Заголовок\\par\\trowd\\cellx1000\\cellx2000\\pard\\intbl Цена\\cell 12500000 руб.\\cell\\row\\trowd\\cellx1000\\cellx2000\\pard\\intbl Площадь\\cell 82 м2\\cell\\row}".as_bytes();
        let document = RtfDocument::from_bytes(source).expect("valid UTF-8 RTF");
        let text = document.get_text();
        assert!(text.contains("Заголовок"));
        assert!(text.contains("Цена\t12500000 руб.\n"));
        assert!(text.contains("Площадь\t82 м2\n"));
    }

    #[test]
    fn rejects_malformed_rtf() {
        assert!(RtfDocument::from_bytes(br"{\rtf1\ansi \'zz}").is_err());
    }

    #[test]
    fn skips_declared_binary_runs() {
        let source = b"{\\rtf1\\ansi before\\bin3 abc after}";
        let document = RtfDocument::from_bytes(source).expect("binary run is bounded and skipped");
        assert!(document.get_text().contains("before"));
        assert!(document.get_text().contains("after"));
        assert!(!document.get_text().contains("abc"));
    }
}
