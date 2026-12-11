#![forbid(unsafe_code)]

mod score_cli;

use std::ffi::OsString;
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use canticle_protocol::{
    FrameMetadata, MAX_DATAGRAM, Reject, VerifiedFrame, VerifierKey, verify_frame,
};

const USAGE: &str =
    "Usage: canticle frame verify --public-key HEX --input PATH|- [--show-body]";
const HELP: &str = "Verifies one binary frame v2 against a caller-supplied Ed25519 public key.
Use '-' to read stdin. --show-body includes inline ITEM bytes as hex.
No fleet trust, freshness or receive admission is assessed.";

struct VerifyArgs {
    public_key: [u8; 32],
    input: PathBuf,
    show_body: bool,
}

fn parse_args(mut args: impl Iterator<Item = OsString>) -> Result<Option<VerifyArgs>, &'static str> {
    let first = args.next();
    if matches!(first.as_deref().and_then(|arg| arg.to_str()), Some("-h" | "--help"))
        && args.next().is_none()
    {
        return Ok(None);
    }
    if first.as_deref().and_then(|arg| arg.to_str()) != Some("frame")
        || args.next().as_deref().and_then(|arg| arg.to_str()) != Some("verify")
    {
        return Err("expected 'frame verify'");
    }
    let mut public_key = None;
    let mut input = None;
    let mut show_body = false;
    while let Some(arg) = args.next() {
        match arg.to_str() {
            Some("-h" | "--help")
                if public_key.is_none() && input.is_none() && !show_body && args.next().is_none() =>
            {
                return Ok(None);
            }
            Some("--public-key") if public_key.is_none() => {
                let arg = args.next().ok_or("--public-key needs a value")?;
                let mut bytes = [0; 32];
                hex::decode_to_slice(arg.as_encoded_bytes(), &mut bytes)
                    .map_err(|_| "--public-key must be 64 hex digits")?;
                public_key = Some(bytes);
            }
            Some("--input") if input.is_none() => {
                input = Some(PathBuf::from(args.next().ok_or("--input needs a path or '-'")?));
            }
            Some("--show-body") if !show_body => show_body = true,
            _ => return Err("unexpected or duplicate argument"),
        }
    }
    Ok(Some(VerifyArgs {
        public_key: public_key.ok_or("--public-key is required")?,
        input: input.ok_or("--input is required")?,
        show_body,
    }))
}

struct Input<const CAPACITY: usize> {
    bytes: [u8; CAPACITY],
    length: usize,
}

impl<const CAPACITY: usize> Input<CAPACITY> {
    fn as_slice(&self) -> &[u8] {
        &self.bytes[..self.length]
    }
}

fn bounded_read<const CAPACITY: usize>(mut source: impl Read) -> io::Result<Input<CAPACITY>> {
    let mut input = Input {
        bytes: [0; CAPACITY],
        length: 0,
    };
    while input.length < input.bytes.len() {
        match source.read(&mut input.bytes[input.length..]) {
            Ok(0) => break,
            Ok(count) => input.length += count,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(error),
        }
    }
    Ok(input)
}

fn read_input<const CAPACITY: usize>(path: &Path) -> io::Result<Input<CAPACITY>> {
    if path == Path::new("-") {
        return bounded_read(io::stdin().lock());
    }
    let not_file = || {
        io::Error::new(
            io::ErrorKind::InvalidInput,
            "--input must be a regular file or '-'",
        )
    };
    if !fs::metadata(path)?.is_file() {
        return Err(not_file());
    }
    let input = File::open(path)?;
    if !input.metadata()?.is_file() {
        return Err(not_file());
    }
    bounded_read(input)
}

fn report(mut output: impl Write, frame: &VerifiedFrame<'_>, show_body: bool) -> io::Result<()> {
    let metadata = frame.metadata();
    write!(
        output,
        "{{\"signature_verified\":true,\"trust\":\"not_assessed\",\"freshness\":\"not_assessed\",\"admission\":\"not_assessed\",\"kind\":\"{}\",\"key_id\":\"{}\"",
        metadata.kind().name(),
        hex::encode(frame.key_id()),
    )?;
    match metadata {
        FrameMetadata::Item { epoch, stream_id, seq, class, window } => write!(
            output,
            ",\"epoch\":{epoch},\"stream_id\":{stream_id},\"seq\":\"{seq}\",\"class\":{class},\"issued_at_ms\":\"{}\",\"expires_at_ms\":\"{}\"",
            window.issued_at_ms, window.expires_at_ms
        )?,
        FrameMetadata::Beacon { epoch, bseq, wallclock_ms } => write!(
            output,
            ",\"epoch\":{epoch},\"bseq\":\"{bseq}\",\"wallclock_ms\":\"{wallclock_ms}\""
        )?,
        FrameMetadata::Pluck { epoch, stream_id, seq, target_seq, window } => write!(
            output,
            ",\"epoch\":{epoch},\"stream_id\":{stream_id},\"seq\":\"{seq}\",\"target_seq\":\"{target_seq}\",\"issued_at_ms\":\"{}\",\"expires_at_ms\":\"{}\"",
            window.issued_at_ms, window.expires_at_ms
        )?,
    }
    if show_body {
        match frame.inline_body() {
            Some(bytes) => write!(output, ",\"body_hex\":\"{}\"", hex::encode(bytes))?,
            None => write!(output, ",\"body_hex\":null")?,
        }
    }
    writeln!(output, "}}")
}

#[derive(Debug)]
enum Failure {
    Input(io::Error),
    Output(io::Error),
    Rejected(Reject),
}

fn run(args: VerifyArgs) -> Result<(), Failure> {
    let key = VerifierKey::from_bytes(&args.public_key).map_err(Failure::Rejected)?;
    let bytes = read_input::<{ MAX_DATAGRAM + 1 }>(&args.input).map_err(Failure::Input)?;
    let verified = verify_frame(bytes.as_slice(), &key, None).map_err(Failure::Rejected)?;
    let mut stdout = io::stdout().lock();
    report(&mut stdout, &verified, args.show_body).map_err(Failure::Output)?;
    stdout.flush().map_err(Failure::Output)
}

fn main() -> ExitCode {
    let mut args = std::env::args_os().skip(1).peekable();
    if args.peek().is_some_and(|arg| arg.to_str() == Some("score")) {
        args.next();
        return score_cli::main(args);
    }
    match parse_args(args) {
        Ok(None) => {
            println!("{USAGE}\n\n{HELP}");
            ExitCode::SUCCESS
        }
        Ok(Some(args)) => match run(args) {
            Ok(()) => ExitCode::SUCCESS,
            Err(failure) => {
                match failure {
                    Failure::Input(error) => eprintln!("input: {error}"),
                    Failure::Output(error) => eprintln!("output: {error}"),
                    Failure::Rejected(reject) => eprintln!("{reject}"),
                }
                ExitCode::FAILURE
            }
        },
        Err(error) => {
            eprintln!("{error}\n{USAGE}");
            ExitCode::from(2)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounded_read_returns_one_sentinel_byte_and_leaves_the_rest() {
        let mut input = &[0; MAX_DATAGRAM + 9][..];
        let bytes = bounded_read::<{ MAX_DATAGRAM + 1 }>(&mut input).unwrap();
        assert_eq!(bytes.as_slice().len(), MAX_DATAGRAM + 1);
        assert_eq!(input.len(), 8);
    }
}
