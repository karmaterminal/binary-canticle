use std::io::Write;
use std::process::{Command, Output, Stdio};

use canticle_score::{MAX_INPUT_BYTES, MAX_MARKS, MAX_TEXT_BYTES, VERSION};
use serde_json::json;

const SPECIMEN_PATH: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../canticle-score/examples/leave-room.json"
);
const SPECIMEN: &[u8] = include_bytes!("../../canticle-score/examples/leave-room.json");
const PLAIN: &[u8] = include_bytes!("../../canticle-score/examples/leave-room.plain.txt");
const MARKED: &[u8] = include_bytes!("../../canticle-score/examples/leave-room.marked.txt");

fn cli() -> Command {
    Command::new(env!("CARGO_BIN_EXE_canticle"))
}

fn render_stdin(mode: &str, bytes: &[u8]) -> Output {
    let mut child = cli()
        .args(["score", "render", "--mode", mode, "--input", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(bytes).unwrap();
    child.wait_with_output().unwrap()
}

#[test]
fn explicit_modes_render_stdin_and_a_named_file() {
    let plain = render_stdin("plain", SPECIMEN);
    assert!(plain.status.success());
    assert!(plain.stderr.is_empty());
    assert_eq!(plain.stdout.as_slice(), PLAIN);

    let marked = cli()
        .args(["score", "render", "--input", SPECIMEN_PATH, "--mode", "marked"])
        .stdin(Stdio::null())
        .output()
        .unwrap();
    assert!(marked.status.success());
    assert!(marked.stderr.is_empty());
    assert_eq!(marked.stdout.as_slice(), MARKED);

    let missing_mode = cli()
        .args(["score", "render", "--input", "-"])
        .stdin(Stdio::null())
        .output()
        .unwrap();
    assert_eq!(missing_mode.status.code(), Some(2));
    assert!(missing_mode.stdout.is_empty());
    assert!(String::from_utf8(missing_mode.stderr).unwrap().starts_with("--mode is required\n"));
}

#[test]
fn invalid_or_expanding_scores_do_not_print_partial_output() {
    let mut oversized = br#"["canticle-score/0", []]"#.to_vec();
    oversized.resize(MAX_INPUT_BYTES + 1, b' ');
    let text = "x".repeat(MAX_TEXT_BYTES);
    let marks = vec![json!(["mark", ["bytes", 0, MAX_TEXT_BYTES], null, null, null, []]); MAX_MARKS];
    let expanding = serde_json::to_vec(&json!([VERSION, [["motif", text, marks]]])).unwrap();
    for (bytes, diagnostic) in [
        (oversized.as_slice(), "score-input-limit"),
        (br#"["canticle-score/1", []]"#.as_slice(), "score-unsupported-version"),
        (br#"{"v":"canticle-score/0","v":"canticle-score/1"}"#.as_slice(), "score-object-not-allowed"),
        (expanding.as_slice(), "score-output-limit"),
    ] {
        let output = render_stdin("marked", bytes);
        assert_eq!(output.status.code(), Some(1));
        assert!(output.stdout.is_empty());
        assert_eq!(String::from_utf8(output.stderr).unwrap(), format!("{diagnostic}\n"));
    }
}

#[test]
fn subprocess_display_does_not_emit_score_supplied_terminal_controls() {
    let score = serde_json::to_vec(&json!([VERSION, [
        ["line", "a\u{1b}[2J\n@fake", [["\u{9b}31m⟜", ["event"], null, null, null, []]]]
    ]])).unwrap();
    let output = render_stdin("marked", &score);
    assert!(output.status.success());
    assert!(output.stderr.is_empty());
    assert_eq!(
        String::from_utf8(output.stdout).unwrap(),
        concat!("@line\n", r#"  text "a\u{1b}[2J\u{a}@fake""#, "\n", r#"  mark "\u{9b}31m⟜" event"#, "\n")
    );
}
