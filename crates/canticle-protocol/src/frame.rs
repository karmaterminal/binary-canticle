use std::fmt;

use curve25519_dalek::{edwards::CompressedEdwardsY, scalar::Scalar};
use ed25519_dalek::{Signature, VerifyingKey};

use crate::cbor::{self, Key, Value};
use crate::ids::{KeyId, key_id};

pub const MAX_DATAGRAM: usize = 1200;
pub const MAX_FRAME: usize = 1100;
pub(crate) const HEADER_LEN: usize = 12;
pub(crate) const SIGNATURE_LEN: usize = 64;
const DOMAIN: &[u8] = b"binary-canticle/frame/v2\0";
const FUTURE_SKEW_MS: i128 = 5_000;
const MAX_CLASS_TTL_MS: i128 = 86_400_000;
const U32_MAX: u64 = u32::MAX as u64;
const U16_MAX: u64 = u16::MAX as u64;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Reason {
    Oversize,
    Short,
    BadMagic,
    BadVersion,
    UnsupportedKind,
    UnknownKey,
    InvalidPublicKey,
    BadCbor,
    NonDeterministic,
    CritUnknown,
    MissingField,
    BadField,
    NotYetValid,
    Expired,
    BadSignature,
}

impl Reason {
    pub const fn code(self) -> &'static str {
        match self {
            Self::Oversize => "oversize",
            Self::Short => "short",
            Self::BadMagic => "bad-magic",
            Self::BadVersion => "bad-version",
            Self::UnsupportedKind => "unsupported-kind",
            Self::UnknownKey => "unknown-key",
            Self::InvalidPublicKey => "invalid-public-key",
            Self::BadCbor => "bad-cbor",
            Self::NonDeterministic => "non-deterministic",
            Self::CritUnknown => "crit-unknown",
            Self::MissingField => "missing-field",
            Self::BadField => "bad-field",
            Self::NotYetValid => "not-yet-valid",
            Self::Expired => "expired",
            Self::BadSignature => "bad-signature",
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Reject {
    pub reason: Reason,
    pub detail: &'static str,
}

impl From<Reason> for Reject {
    fn from(reason: Reason) -> Self {
        Self { reason, detail: "" }
    }
}

impl From<cbor::Error> for Reject {
    fn from(error: cbor::Error) -> Self {
        use cbor::Error::{DuplicateKey, IndefiniteLength, MapKeyOrder, NonShortest};
        let reason = match error {
            DuplicateKey | IndefiniteLength | MapKeyOrder | NonShortest => Reason::NonDeterministic,
            _ => Reason::BadCbor,
        };
        Self {
            reason,
            detail: error.code(),
        }
    }
}

impl fmt::Display for Reject {
    fn fmt(&self, output: &mut fmt::Formatter<'_>) -> fmt::Result {
        output.write_str(self.reason.code())?;
        if !self.detail.is_empty() {
            write!(output, ": {}", self.detail)?;
        }
        Ok(())
    }
}

impl std::error::Error for Reject {}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u8)]
pub enum Kind {
    Item = 1,
    Beacon = 2,
    Pluck = 3,
}

impl Kind {
    pub const fn name(self) -> &'static str {
        match self {
            Self::Item => "item",
            Self::Beacon => "beacon",
            Self::Pluck => "pluck",
        }
    }

    fn understands(self, key: u64) -> bool {
        match self {
            Self::Item => key <= 18,
            Self::Beacon => key <= 11,
            Self::Pluck => matches!(key, 0..=5 | 13 | 20 | 21),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SignedWindow {
    pub issued_at_ms: u64,
    pub expires_at_ms: u64,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct TimeCheck {
    pub now_ms: u64,
    pub clock_offset_ms: i64,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum FrameMetadata {
    Item {
        epoch: u32,
        stream_id: u32,
        seq: u64,
        class: u16,
        window: SignedWindow,
    },
    Beacon {
        epoch: u32,
        bseq: u64,
        wallclock_ms: u64,
    },
    Pluck {
        epoch: u32,
        stream_id: u32,
        seq: u64,
        target_seq: u64,
        window: SignedWindow,
    },
}

impl FrameMetadata {
    pub const fn kind(self) -> Kind {
        match self {
            Self::Item { .. } => Kind::Item,
            Self::Beacon { .. } => Kind::Beacon,
            Self::Pluck { .. } => Kind::Pluck,
        }
    }

    fn check_time(self, check: TimeCheck) -> Result<(), Reject> {
        let (window, max_ttl_ms) = match self {
            Self::Item { class, window, .. } => {
                let ttl = match class {
                    1 => 300_000,
                    3 => 900_000,
                    2 | 4 | 6..=9 => 3_600_000,
                    _ => MAX_CLASS_TTL_MS,
                };
                (window, ttl)
            }
            Self::Pluck { window, .. } => (window, MAX_CLASS_TTL_MS),
            Self::Beacon { .. } => return Ok(()),
        };
        let now_at_station = i128::from(check.now_ms) - i128::from(check.clock_offset_ms);
        let issued = i128::from(window.issued_at_ms);
        let expiry = i128::from(window.expires_at_ms).min(issued + max_ttl_ms);
        if issued > now_at_station + FUTURE_SKEW_MS {
            return Err(Reason::NotYetValid.into());
        }
        if expiry <= now_at_station {
            return Err(Reason::Expired.into());
        }
        Ok(())
    }
}

pub struct VerifierKey {
    key: VerifyingKey,
    id: KeyId,
}

impl VerifierKey {
    pub fn from_bytes(bytes: &[u8; 32]) -> Result<Self, Reject> {
        let point = CompressedEdwardsY(*bytes)
            .decompress()
            .ok_or(Reason::InvalidPublicKey)?;
        if point.compress().to_bytes() != *bytes || point.is_small_order() {
            return Err(Reason::InvalidPublicKey.into());
        }
        let key = VerifyingKey::from_bytes(bytes).map_err(|_| Reason::InvalidPublicKey)?;
        Ok(Self {
            key,
            id: key_id(bytes),
        })
    }

    pub const fn key_id(&self) -> KeyId {
        self.id
    }
}

pub struct VerifiedFrame<'a> {
    raw: &'a [u8],
    key_id: KeyId,
    metadata: FrameMetadata,
    fields: Fields<'a>,
}

impl fmt::Debug for VerifiedFrame<'_> {
    fn fmt(&self, output: &mut fmt::Formatter<'_>) -> fmt::Result {
        output
            .debug_struct("VerifiedFrame")
            .field("key_id", &self.key_id)
            .field("metadata", &self.metadata)
            .finish_non_exhaustive()
    }
}

impl<'a> VerifiedFrame<'a> {
    pub const fn raw(&self) -> &'a [u8] {
        self.raw
    }

    pub const fn key_id(&self) -> KeyId {
        self.key_id
    }

    pub const fn metadata(&self) -> FrameMetadata {
        self.metadata
    }

    pub fn core_field(&self, key: u64) -> Option<&Value<'a>> {
        if self.metadata.kind().understands(key) {
            self.fields.get(key)
        } else {
            None
        }
    }

    pub fn inline_body(&self) -> Option<&'a [u8]> {
        if self.metadata.kind() != Kind::Item {
            return None;
        }
        match self.fields.get(8) {
            Some(Value::Bytes(bytes)) => Some(*bytes),
            _ => None,
        }
    }
}

pub fn verify_frame<'a>(
    bytes: &'a [u8],
    key: &VerifierKey,
    time: Option<TimeCheck>,
) -> Result<VerifiedFrame<'a>, Reject> {
    if bytes.len() > MAX_DATAGRAM {
        return Err(Reason::Oversize.into());
    }
    if bytes.len() < HEADER_LEN + 1 + SIGNATURE_LEN {
        return Err(Reason::Short.into());
    }
    if &bytes[..2] != b"BC" {
        return Err(Reason::BadMagic.into());
    }
    if bytes[2] != 2 {
        return Err(Reason::BadVersion.into());
    }
    let kind = match bytes[3] {
        1 => Kind::Item,
        2 => Kind::Beacon,
        3 => Kind::Pluck,
        _ => return Err(Reason::UnsupportedKind.into()),
    };
    if bytes.len() > MAX_FRAME {
        return Err(Reason::Oversize.into());
    }
    if bytes[4..HEADER_LEN] != key.id {
        return Err(Reason::UnknownKey.into());
    }

    let (unsigned, signature) = bytes.split_at(bytes.len() - SIGNATURE_LEN);
    let fields = Fields::decode(&unsigned[HEADER_LEN..])?;
    fields.check_crit(kind)?;
    let metadata = match kind {
        Kind::Item => fields.item()?,
        Kind::Beacon => fields.beacon()?,
        Kind::Pluck => fields.pluck()?,
    };
    if let Some(check) = time {
        metadata.check_time(check)?;
    }

    let scalar = signature[32..]
        .try_into()
        .map_err(|_| Reason::BadSignature)?;
    if !bool::from(Scalar::from_canonical_bytes(scalar).is_some()) {
        return Err(Reject {
            reason: Reason::BadSignature,
            detail: "non-canonical S",
        });
    }
    let signature = Signature::from_slice(signature).map_err(|_| Reason::BadSignature)?;
    let mut message = [0; DOMAIN.len() + MAX_FRAME - SIGNATURE_LEN];
    message[..DOMAIN.len()].copy_from_slice(DOMAIN);
    let signed = &mut message[..DOMAIN.len() + unsigned.len()];
    signed[DOMAIN.len()..].copy_from_slice(unsigned);
    key.key
        .verify_strict(signed, &signature)
        .map_err(|_| Reason::BadSignature)?;

    Ok(VerifiedFrame {
        raw: bytes,
        key_id: key.id,
        metadata,
        fields,
    })
}

struct Fields<'a>(Vec<(Key<'a>, Value<'a>)>);

fn bad_field(detail: &'static str) -> Reject {
    Reject {
        reason: Reason::BadField,
        detail,
    }
}

fn missing_field(detail: &'static str) -> Reject {
    Reject {
        reason: Reason::MissingField,
        detail,
    }
}

fn unsigned(value: &Value<'_>, maximum: u64, name: &'static str) -> Result<u64, Reject> {
    match value {
        Value::Unsigned(value) if *value <= maximum => Ok(*value),
        _ => Err(bad_field(name)),
    }
}

fn text(
    value: &Value<'_>,
    minimum: usize,
    maximum: usize,
    name: &'static str,
) -> Result<(), Reject> {
    match value {
        Value::Text(value) if (minimum..=maximum).contains(&value.len()) => Ok(()),
        _ => Err(bad_field(name)),
    }
}

fn tuple(value: &Value<'_>, name: &'static str) -> Result<(), Reject> {
    let Value::Array(values) = value else {
        return Err(bad_field(name));
    };
    let [Value::Bytes(id), epoch, stream, seq] = values.as_slice() else {
        return Err(bad_field(name));
    };
    if id.len() != 8 {
        return Err(bad_field(name));
    }
    unsigned(epoch, U32_MAX, name)?;
    unsigned(stream, U32_MAX, name)?;
    unsigned(seq, u64::MAX, name)?;
    Ok(())
}

impl<'a> Fields<'a> {
    fn decode(raw: &'a [u8]) -> Result<Self, Reject> {
        match cbor::decode(raw)? {
            Value::Map(entries) if entries.iter().all(|(key, _)| !matches!(key, Key::Text(_))) => {
                Ok(Self(entries))
            }
            _ => Err(Reject {
                reason: Reason::BadCbor,
                detail: "top level must be an integer-keyed map",
            }),
        }
    }

    fn get(&self, code: u64) -> Option<&Value<'a>> {
        self.0
            .iter()
            .find_map(|(key, value)| (*key == Key::Unsigned(code)).then_some(value))
    }

    fn check_crit(&self, kind: Kind) -> Result<(), Reject> {
        let Some(value) = self.get(0) else {
            return Ok(());
        };
        let Value::Array(keys) = value else {
            return Err(bad_field("crit"));
        };
        if !keys.iter().all(|key| matches!(key, Value::Unsigned(_) | Value::Negative(_))) {
            return Err(bad_field("crit"));
        }
        if keys.iter().any(|key| !matches!(key, Value::Unsigned(code) if kind.understands(*code))) {
            return Err(Reason::CritUnknown.into());
        }
        Ok(())
    }

    fn require(&self, codes: &[u64], name: &'static str) -> Result<(), Reject> {
        if codes.iter().all(|&code| self.get(code).is_some()) {
            Ok(())
        } else {
            Err(missing_field(name))
        }
    }

    fn uint(&self, code: u64, maximum: u64, name: &'static str) -> Result<u64, Reject> {
        unsigned(
            self.get(code).ok_or_else(|| missing_field(name))?,
            maximum,
            name,
        )
    }

    fn window(&self) -> Result<SignedWindow, Reject> {
        Ok(SignedWindow {
            issued_at_ms: self.uint(4, u64::MAX, "issued_at")?,
            expires_at_ms: self.uint(5, u64::MAX, "expires_at")?,
        })
    }

    fn item(&self) -> Result<FrameMetadata, Reject> {
        self.require(&[1, 2, 3, 4, 5, 6, 7, 11, 13], "ITEM")?;
        let body = self.get(8);
        let body_ref = self.get(9);
        if body.is_none() && body_ref.is_none() {
            return Err(missing_field("ITEM needs body or body_ref"));
        }
        match self.get(7) {
            Some(value @ Value::Text(_)) => text(value, 1, 64, "ctype")?,
            _ => {
                self.uint(7, U16_MAX, "ctype")?;
            }
        }
        if body.is_some_and(|value| !matches!(value, Value::Bytes(_))) {
            return Err(bad_field("body"));
        }
        if let Some(value) = body_ref {
            let Value::Array(values) = value else {
                return Err(bad_field("body_ref"));
            };
            let [url, Value::Bytes(digest), size] = values.as_slice() else {
                return Err(bad_field("body_ref"));
            };
            if digest.len() != 32 {
                return Err(bad_field("body_ref"));
            }
            text(url, 1, 200, "body_ref.url")?;
            unsigned(size, u64::MAX, "body_ref.size")?;
        }
        let class = self.uint(6, U16_MAX, "class")? as u16;
        if let Some(state_key) = self.get(10) {
            text(state_key, 1, 32, "state_key")?;
        } else if matches!(class, 3 | 6..=9) {
            return Err(missing_field("state_key required for keyed classes"));
        }
        if let Some(value) = self.get(12) {
            let Value::Array(lineage) = value else {
                return Err(bad_field("derived_from"));
            };
            if lineage.len() > 4 {
                return Err(bad_field("derived_from"));
            }
            for parent in lineage {
                tuple(parent, "derived_from")?;
            }
            self.require(&[17], "root required with derived_from")?;
        }
        if let Some(flags) = self.get(15) {
            unsigned(flags, 15, "flags")?;
        }
        let epoch = self.uint(1, U32_MAX, "epoch")? as u32;
        let stream_id = self.uint(2, U32_MAX, "stream")? as u32;
        let seq = self.uint(3, u64::MAX, "seq")?;
        let window = self.window()?;
        self.uint(11, 15, "hop")?;
        self.uint(13, 3, "scope")?;
        if let Some(intensity) = self.get(14) {
            unsigned(intensity, 255, "intensity")?;
        }
        if let Some(purpose) = self.get(16) {
            text(purpose, 0, 128, "purpose")?;
        }
        if let Some(root) = self.get(17) {
            tuple(root, "root")?;
        }
        if let Some(lens) = self.get(18) {
            unsigned(lens, U16_MAX, "lens")?;
        }
        if window.expires_at_ms <= window.issued_at_ms {
            return Err(bad_field("expires_at must be after issued_at"));
        }
        Ok(FrameMetadata::Item {
            epoch,
            stream_id,
            seq,
            class,
            window,
        })
    }

    fn pluck(&self) -> Result<FrameMetadata, Reject> {
        self.require(&[1, 2, 3, 4, 5, 13, 20], "PLUCK")?;
        let epoch = self.uint(1, U32_MAX, "epoch")? as u32;
        let stream_id = self.uint(2, U32_MAX, "stream")? as u32;
        let seq = self.uint(3, u64::MAX, "seq")?;
        let window = self.window()?;
        self.uint(13, 3, "scope")?;
        let target_seq = self.uint(20, u64::MAX, "target_seq")?;
        if let Some(reason) = self.get(21) {
            unsigned(reason, 2, "reason")?;
        }
        if window.expires_at_ms <= window.issued_at_ms || target_seq >= seq {
            return Err(bad_field("pluck times or target"));
        }
        Ok(FrameMetadata::Pluck {
            epoch,
            stream_id,
            seq,
            target_seq,
            window,
        })
    }

    fn beacon(&self) -> Result<FrameMetadata, Reject> {
        self.require(&[1, 2, 3, 4, 5, 6, 8], "BEACON")?;
        let Some(Value::Array(streams)) = self.get(6) else {
            return Err(bad_field("streams"));
        };
        for stream in streams {
            let Value::Array(values) = stream else {
                return Err(bad_field("stream-entry"));
            };
            if !matches!(values.len(), 9 | 10) {
                return Err(bad_field("stream-entry"));
            }
            const FIELDS: [(&str, u64); 10] = [
                ("stream-entry.stream_id", U32_MAX),
                ("stream-entry.head_seq", u64::MAX),
                ("stream-entry.trail_seq", u64::MAX),
                ("stream-entry.live", U32_MAX),
                ("stream-entry.loop_ms", U32_MAX),
                ("stream-entry.loop_max_ms", U32_MAX),
                ("stream-entry.default_ttl_s", U32_MAX),
                ("stream-entry.max_ttl_s", U32_MAX),
                ("stream-entry.b_stream", U32_MAX),
                ("stream-entry.lens", U32_MAX),
            ];
            let mut numbers = [0; FIELDS.len()];
            for (index, (value, (name, maximum))) in values.iter().zip(FIELDS).enumerate() {
                numbers[index] = unsigned(value, maximum, name)?;
            }
            if numbers[2] > numbers[1].saturating_add(1) {
                return Err(bad_field("stream-entry.trail_seq exceeds head_seq + 1"));
            }
        }
        if let Some(value) = self.get(7) {
            let Value::Array(page) = value else {
                return Err(bad_field("page"));
            };
            let [index, count] = page.as_slice() else {
                return Err(bad_field("page"));
            };
            if unsigned(index, u64::MAX, "page")? >= unsigned(count, 8, "page")? {
                return Err(bad_field("page index"));
            }
        }
        if self
            .get(9)
            .is_some_and(|value| !matches!(value, Value::Bytes(bytes) if bytes.len() == 8))
        {
            return Err(bad_field("catalog_digest"));
        }
        for (code, name) in [(10, "capsid"), (11, "relay")] {
            if self.get(code).is_some_and(|value| !matches!(value, Value::Map(_))) {
                return Err(bad_field(name));
            }
        }
        let epoch = self.uint(1, U32_MAX, "epoch")? as u32;
        let bseq = self.uint(2, u64::MAX, "bseq")?;
        let wallclock_ms = self.uint(3, u64::MAX, "wallclock")?;
        self.uint(4, U32_MAX, "next_beacon_ms")?;
        text(
            self.get(5).ok_or_else(|| missing_field("profile"))?,
            1,
            32,
            "profile",
        )?;
        self.uint(8, U32_MAX, "b_station")?;
        Ok(FrameMetadata::Beacon {
            epoch,
            bseq,
            wallclock_ms,
        })
    }
}
