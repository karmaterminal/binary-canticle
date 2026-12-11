use std::ffi::OsString;
use std::io::{self, Write};
use std::path::PathBuf;
use std::process::ExitCode;

use canticle_score::{MAX_INPUT_BYTES, Mode, Score};

use super::read_input;

const USAGE: &str = "Usage: canticle score render --mode plain|marked --input PATH|-";
const HELP: &str = "Renders a local canticle-score/0 document as text without transport or playback.
Use '-' to read stdin. Plain hides marks; marked shows names and scopes in authored order.";

struct Args {
    mode: Mode,
    input: PathBuf,
}

fn parse_args(mut args: impl Iterator<Item = OsString>) -> Result<Option<Args>, &'static str> {
    let first = args.next();
    match first.as_deref().and_then(|arg| arg.to_str()) {
        Some("-h" | "--help") if args.next().is_none() => return Ok(None),
        Some("render") => {}
        _ => return Err("expected 'score render'"),
    }
    let mut mode = None;
    let mut input = None;
    while let Some(arg) = args.next() {
        match arg.to_str() {
            Some("-h" | "--help") if mode.is_none() && input.is_none() && args.next().is_none() => {
                return Ok(None);
            }
            Some("--mode") if mode.is_none() => {
                let flag = args.next();
                mode = Some(match flag.as_deref().and_then(|value| value.to_str()) {
                    Some("plain") => Mode::Plain,
                    Some("marked") => Mode::Marked,
                    _ => return Err("--mode must be 'plain' or 'marked'"),
                });
            }
            Some("--input") if input.is_none() => {
                input = Some(PathBuf::from(args.next().ok_or("--input needs a path or '-'")?));
            }
            _ => return Err("unexpected or duplicate argument"),
        }
    }
    Ok(Some(Args {
        mode: mode.ok_or("--mode is required")?,
        input: input.ok_or("--input is required")?,
    }))
}

fn run(args: Args) -> Result<(), String> {
    let input = read_input::<{ MAX_INPUT_BYTES + 1 }>(&args.input)
        .map_err(|error| format!("input: {error}"))?;
    let score = Score::parse(input.as_slice()).map_err(|error| error.to_string())?;
    let rendered = score.render(args.mode).map_err(|error| error.to_string())?;
    let mut stdout = io::stdout().lock();
    stdout.write_all(rendered.as_bytes()).and_then(|()| stdout.flush())
        .map_err(|error| format!("output: {error}"))
}

pub(super) fn main(args: impl Iterator<Item = OsString>) -> ExitCode {
    match parse_args(args) {
        Ok(None) => {
            println!("{USAGE}\n\n{HELP}");
            ExitCode::SUCCESS
        }
        Ok(Some(args)) => match run(args) {
            Ok(()) => ExitCode::SUCCESS,
            Err(error) => {
                eprintln!("{error}");
                ExitCode::FAILURE
            }
        },
        Err(error) => {
            eprintln!("{error}\n{USAGE}");
            ExitCode::from(2)
        }
    }
}
