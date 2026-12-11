use std::io::Write;
use std::process::{Command, Output, Stdio};

use canticle_protocol::cbor::{self, Key, Value as Cbor};
use canticle_protocol::{Kind, key_id};
use ed25519_dalek::{Signer, SigningKey};
use serde_json::Value;

const VECTORS: &str =
    include_str!("../../../prototype/canticle-station/vectors/frame-v2-candidates.json");

fn sample(name: &str) -> (String, Vec<u8>) {
    let fixture: Value = serde_json::from_str(VECTORS).unwrap();
    let public = fixture["keys"]["test1"]["public"].as_str().unwrap().to_owned();
    let case = fixture["parse"].as_array().unwrap().iter().find(|case| case["name"] == name).unwrap();
    let datagram = hex::decode(case["datagram_hex"].as_str().unwrap()).unwrap();
    (public, datagram)
}

fn cli() -> Command {
    Command::new(env!("CARGO_BIN_EXE_canticle"))
}

fn verify_stdin(public: &str, bytes: &[u8], show_body: bool) -> Output {
    let mut command = cli();
    command.args(["frame", "verify", "--public-key", public, "--input", "-"]);
    if show_body {
        command.arg("--show-body");
    }
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(bytes).unwrap();
    child.wait_with_output().unwrap()
}

#[test]
fn prints_verified_metadata_without_claiming_trust_freshness_or_admission() {
    let (public, datagram) = sample("rfc-vector-1-item");
    let output = verify_stdin(&public, &datagram, false);
    assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    assert!(output.stderr.is_empty());
    assert_eq!(output.stdout.as_slice(), concat!(
        r#"{"signature_verified":true,"trust":"not_assessed","freshness":"not_assessed","admission":"not_assessed","kind":"item","key_id":"21fe31dfa154a261","#,
        r#""epoch":1,"stream_id":1,"seq":"1","class":1,"issued_at_ms":"1790000000000","expires_at_ms":"1790000060000"}"#,
        "\n",
    ).as_bytes());
    let value: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(value["signature_verified"].as_bool(), Some(true));
    for gate in ["trust", "freshness", "admission"] {
        assert_eq!(value[gate], "not_assessed");
    }
    assert_eq!(value["kind"], "item");
    assert_eq!(value["key_id"], "21fe31dfa154a261");
    assert_eq!(value["seq"].as_str(), Some("1"));
    assert!(!value.as_object().unwrap().contains_key("body_hex"));
    let output = verify_stdin(&public, &datagram, true);
    assert!(output.status.success());
    let value: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(
        value["body_hex"].as_str(),
        Some(hex::encode(b"hello, station").as_str())
    );
}

#[test]
fn show_body_does_not_turn_a_beacon_into_an_item() {
    let (public, datagram) = sample("valid-beacon");
    let output = verify_stdin(&public, &datagram, true);
    assert!(output.status.success());
    let value: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(value["kind"], "beacon");
    assert_eq!(value["bseq"].as_str(), Some("1"));
    assert_eq!(value.as_object().unwrap().get("body_hex"), Some(&Value::Null));
}

fn sign_fixture(signer: &SigningKey, kind: Kind, fields: &[(u64, Cbor<'_>)]) -> Vec<u8> {
    let entries = fields
        .iter()
        .map(|(code, value)| (Key::Unsigned(*code), value.clone()))
        .collect();
    let mut datagram = vec![b'B', b'C', 2, kind as u8];
    datagram.extend_from_slice(&key_id(signer.verifying_key().as_bytes()));
    datagram.extend_from_slice(&cbor::encode(&Cbor::Map(entries)).unwrap());
    let mut message = b"binary-canticle/frame/v2\0".to_vec();
    message.extend_from_slice(&datagram);
    datagram.extend_from_slice(&signer.sign(&message).to_bytes());
    datagram
}

#[test]
fn signed_wire_u64_values_survive_json_without_narrowing() {
    use Cbor::{Array, Bytes, Text, Unsigned};

    let fixture: Value = serde_json::from_str(VECTORS).unwrap();
    let mut seed = [0; 32];
    hex::decode_to_slice(fixture["keys"]["test1"]["secret"].as_str().unwrap(), &mut seed).unwrap();
    let signer = SigningKey::from_bytes(&seed);
    let public = hex::encode(signer.verifying_key().as_bytes());
    const ABOVE_SAFE_INTEGER: u64 = 9_007_199_254_740_993;
    const ABOVE_SAFE_STRING: &str = "9007199254740993";
    const MAX_STRING: &str = "18446744073709551615";
    let identity = [
        (1, Unsigned(u64::from(u32::MAX))),
        (2, Unsigned(u64::from(u32::MAX) - 1)),
        (3, Unsigned(u64::MAX)),
        (4, Unsigned(ABOVE_SAFE_INTEGER)),
        (5, Unsigned(u64::MAX)),
        (13, Unsigned(1)),
    ];
    let mut item = identity.to_vec();
    item.extend([
        (6, Unsigned(u64::from(u16::MAX))),
        (7, Unsigned(1)),
        (8, Bytes(b"private synthetic body")),
        (11, Unsigned(0)),
    ]);
    let mut pluck = identity.to_vec();
    pluck.push((20, Unsigned(ABOVE_SAFE_INTEGER)));
    let beacon = [
        (1, Unsigned(u64::from(u32::MAX))),
        (2, Unsigned(ABOVE_SAFE_INTEGER)),
        (3, Unsigned(u64::MAX)),
        (4, Unsigned(1000)),
        (5, Text("p")),
        (6, Array(vec![])),
        (8, Unsigned(16_000)),
    ];
    for (kind, fields) in [
        (Kind::Item, item.as_slice()),
        (Kind::Pluck, pluck.as_slice()),
        (Kind::Beacon, beacon.as_slice()),
    ] {
        let datagram = sign_fixture(&signer, kind, fields);
        let output = verify_stdin(&public, &datagram, false);
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
        let value: Value = serde_json::from_slice(&output.stdout).unwrap();
        assert_eq!(value["signature_verified"].as_bool(), Some(true));
        for gate in ["trust", "freshness", "admission"] {
            assert_eq!(value[gate].as_str(), Some("not_assessed"));
        }
        assert_eq!(value["kind"].as_str(), Some(kind.name()));
        assert_eq!(value["epoch"].as_u64(), Some(u64::from(u32::MAX)));
        assert!(!value.as_object().unwrap().contains_key("body_hex"));
        match kind {
            Kind::Item | Kind::Pluck => {
                assert_eq!(value["stream_id"].as_u64(), Some(u64::from(u32::MAX) - 1));
                assert_eq!(value["seq"].as_str(), Some(MAX_STRING));
                assert_eq!(value["issued_at_ms"].as_str(), Some(ABOVE_SAFE_STRING));
                assert_eq!(value["expires_at_ms"].as_str(), Some(MAX_STRING));
                if kind == Kind::Item {
                    assert_eq!(value["class"].as_u64(), Some(u64::from(u16::MAX)));
                } else {
                    assert_eq!(value["target_seq"].as_str(), Some(ABOVE_SAFE_STRING));
                }
            }
            Kind::Beacon => {
                assert_eq!(value["bseq"].as_str(), Some(ABOVE_SAFE_STRING));
                assert_eq!(value["wallclock_ms"].as_str(), Some(MAX_STRING));
            }
        }
    }
}

#[cfg(unix)]
mod regular_file {
    use std::fs::{self, DirBuilder, OpenOptions};
    use std::io::{ErrorKind, Write};
    use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
    use std::path::{Path, PathBuf};
    use std::process::{Output, Stdio};
    use std::sync::atomic::{AtomicUsize, Ordering};

    use canticle_protocol::MAX_DATAGRAM;
    use serde_json::Value;

    use super::{cli, sample};

    struct PrivateFixtures(PathBuf);

    impl PrivateFixtures {
        fn new() -> Self {
            static NEXT_ID: AtomicUsize = AtomicUsize::new(0);
            let temp_dir = std::env::temp_dir();
            loop {
                let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
                let path = temp_dir.join(format!("canticle-offline-{}-{id}", std::process::id()));
                match DirBuilder::new().mode(0o700).create(&path) {
                    Ok(()) => return Self(path),
                    Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
                    Err(error) => panic!("cannot create private fixtures: {error}"),
                }
            }
        }

        fn write(&self, name: &str, bytes: &[u8]) -> PathBuf {
            let path = self.0.join(name);
            OpenOptions::new()
                .write(true)
                .create_new(true)
                .mode(0o600)
                .open(&path)
                .unwrap()
                .write_all(bytes)
                .unwrap();
            path
        }
    }

    impl Drop for PrivateFixtures {
        fn drop(&mut self) {
            fs::remove_dir_all(&self.0).unwrap_or_else(|error| {
                if !std::thread::panicking() {
                    panic!("cannot remove private fixtures: {error}");
                }
            });
        }
    }

    fn verify_file(public: &str, path: &Path) -> Output {
        cli()
            .args(["frame", "verify", "--public-key", public, "--input"])
            .arg(path)
            .stdin(Stdio::null())
            .output()
            .unwrap()
    }

    #[test]
    fn regular_file_verifies_or_rejects_without_printing_body() {
        let fixtures = PrivateFixtures::new();
        let (public, datagram) = sample("rfc-vector-1-item");
        let valid = fixtures.write("valid", &datagram);
        let output = verify_file(&public, &valid);
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
        assert!(output.stderr.is_empty());
        let value: Value = serde_json::from_slice(&output.stdout).unwrap();
        assert_eq!(value["signature_verified"].as_bool(), Some(true));
        assert_eq!(value["seq"].as_str(), Some("1"));
        assert!(!value.as_object().unwrap().contains_key("body_hex"));

        let mut oversize = datagram.clone();
        oversize.resize(MAX_DATAGRAM + 1, 0);
        let mut tampered = datagram;
        let signature_start = tampered.len() - 64;
        tampered[signature_start] ^= 1;
        for (name, bytes, reason) in [
            ("oversize", oversize, "oversize"),
            ("bad-signature", tampered, "bad-signature"),
        ] {
            let path = fixtures.write(name, &bytes);
            let output = verify_file(&public, &path);
            assert_eq!(output.status.code(), Some(1), "{name}");
            assert!(output.stdout.is_empty(), "{name}");
            assert_eq!(String::from_utf8(output.stderr).unwrap().trim(), reason);
        }
    }
}

#[test]
fn rejection_never_emits_success_or_body() {
    for (name, reason) in [("tampered", "bad-signature"), ("datagram-1201-bytes", "oversize")] {
        let (public, datagram) = sample(name);
        let output = verify_stdin(&public, &datagram, true);
        assert_eq!(output.status.code(), Some(1));
        assert!(output.stdout.is_empty());
        assert_eq!(String::from_utf8(output.stderr).unwrap().trim(), reason);
    }
}

#[test]
fn help_and_usage_exit_without_opening_input() {
    let help = cli().args(["frame", "verify", "--help"]).output().unwrap();
    assert!(help.status.success());
    assert!(String::from_utf8_lossy(&help.stdout).contains("No fleet trust"));
    let bad = cli()
        .args(["frame", "verify", "--input", "-", "--public-key", "bad"])
        .stdin(Stdio::null())
        .output()
        .unwrap();
    assert_eq!(bad.status.code(), Some(2));
    assert!(bad.stdout.is_empty());
    assert!(String::from_utf8_lossy(&bad.stderr).contains("64 hex digits"));
}
