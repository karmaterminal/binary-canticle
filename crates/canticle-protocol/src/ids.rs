use std::fmt;

use sha2::{Digest, Sha256};

pub type KeyId = [u8; 8];

pub fn key_id(public_key: &[u8; 32]) -> KeyId {
    let digest = Sha256::digest(public_key);
    let mut id = [0; 8];
    id.copy_from_slice(&digest[..8]);
    id
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct InvalidStreamName;

impl fmt::Display for InvalidStreamName {
    fn fmt(&self, output: &mut fmt::Formatter<'_>) -> fmt::Result {
        output.write_str("invalid stream name")
    }
}

impl std::error::Error for InvalidStreamName {}

pub fn valid_station_name(name: &str) -> bool {
    let bytes = name.as_bytes();
    matches!(bytes, [first, rest @ ..]
        if bytes.len() <= 31 && first.is_ascii_lowercase()
            && rest.iter().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || *byte == b'-'))
}

pub fn stream_id(name: &str) -> Result<u32, InvalidStreamName> {
    if name.len() > 64 {
        return Err(InvalidStreamName);
    }
    for (index, segment) in name.split('.').enumerate() {
        if index >= 4 || !valid_station_name(segment) {
            return Err(InvalidStreamName);
        }
    }

    let mut hash = Sha256::new();
    hash.update(b"canticle-stream/v2\0");
    hash.update(name.as_bytes());
    let digest = hash.finalize();
    Ok(u32::from_be_bytes([digest[0], digest[1], digest[2], digest[3]]))
}
